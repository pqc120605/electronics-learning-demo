import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

const { targets } = JSON.parse(readFileSync('docs/software/adafruit-source-test-pad-surfaces-r39-proposal.json'))
const sourceGeometry = id => JSON.parse(readFileSync('public/models/' + id + '.r39-pad-geometry.json'))
const faceToggle = 'Mặt dưới pad Adafruit R39'
const selector = '[data-adafruit-test-pad-r39]'
const marker = (page, id) => page.locator(selector + '[data-adafruit-test-pad-r39="' + id + '"]')
const mode = (page, kind) => page.getByRole('button', { name: 'Lắp mạch ' + kind, exact: true })

async function open(page, id) {
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  await page.route('**/api/local-tools/**', route => route.fulfill({ status: 404 }))
  await page.goto('/build/freestyle?board=' + id)
  await expect(page.locator('[data-board-art]')).toHaveAttribute('data-board-art', id, { timeout: 30000 })
}

async function svgPoint(element) {
  return element.evaluate(path => {
    const box = path.getBBox()
    for (const [u, v] of [[0.5, 0.5], [0.7, 0.5], [0.25, 0.5], [0.5, 0.25]]) {
      const point = new DOMPoint(box.x + box.width * u, box.y + box.height * v)
      if (path.isPointInFill(point)) {
        const screen = point.matrixTransform(path.getScreenCTM())
        return { x: screen.x, y: screen.y }
      }
    }
    throw Error('Copper has no reachable point')
  })
}

for (const target of targets) {
  test('R39 paints and selects the exact copper on ' + target.boardId, async ({ page }) => {
    let moduleUrl
    page.on('request', request => {
      const url = new URL(request.url())
      if (url.pathname === '/src/components/builder/AssemblyScene.ts') moduleUrl = url.href
    })
    await open(page, target.boardId)
    const face = page.getByRole('button', { name: faceToggle })
    await expect(face).toHaveAttribute('aria-pressed', 'false')
    for (const side of ['front', 'back']) {
      if (side === 'back') await face.click()
      const pins = target.contacts.filter(pin => pin.side === side)
      await expect(page.locator(selector)).toHaveCount(pins.length)
      for (const pad of pins) {
        const visible = marker(page, pad.contactId)
        await visible.scrollIntoViewIfNeeded()
        const point = await svgPoint(visible)
        await page.mouse.move(point.x, point.y)
        const detail = page.locator('[data-board-pin-info="' + pad.contactId + '"]')
        await expect(detail).toContainText(pad.label)
        await expect(detail).toContainText(pad.literalSourceNet)
        const geometry = sourceGeometry(target.boardId).pads[pad.contactId]
        for (const bore of pad.copper.boreMask ?? []) {
          const minX = Math.min(...geometry.pointsMm.map(point => point[0]))
          const maxX = Math.max(...geometry.pointsMm.map(point => point[0]))
          const minZ = Math.min(...geometry.pointsMm.map(point => point[1]))
          const maxZ = Math.max(...geometry.pointsMm.map(point => point[1]))
          const [x, z] = bore.centreXzMm
          const drillFilled = await visible.evaluate((path, [u, v]) => {
            const box = path.getBBox()
            return path.isPointInFill(new DOMPoint(box.x + u * box.width, box.y + v * box.height))
          }, [(x - minX) / (maxX - minX), (z - minZ) / (maxZ - minZ)])
          expect(drillFilled).toBe(false)
        }
        await visible.focus()
        await expect(detail).toBeVisible()
      }
    }
    await mode(page, '3D').click()
    const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    const canvas = scene.locator('canvas')
    await expect(canvas).toBeVisible()
    await expect.poll(() => moduleUrl).toBeTruthy()
    await page.evaluate(async url => {
      const { AssemblyScene } = await import(url)
      const update = AssemblyScene.prototype.update
      AssemblyScene.prototype.update = function (...args) {
        window.__r39Scene = this
        return update.apply(this, args)
      }
    }, moduleUrl)
    await mode(page, '2D').click()
    await mode(page, '3D').click()
    await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo')
    for (const side of new Set(target.contacts.map(pad => pad.side))) {
      await scene.getByRole('button', { name: side === 'front' ? 'Nhìn từ trên' : 'Nhìn từ dưới', exact: true }).click()
      await canvas.scrollIntoViewIfNeeded()
      await expect.poll(() => page.evaluate(back => window.__r39Scene?.isUnderneath() === back, side === 'back')).toBe(true)
      for (const [index, pad] of target.contacts.filter(pad => pad.side === side).entries()) {
        const key = 'board:' + pad.contactId
        const result = await page.evaluate(({ key, checkRender }) => {
          const renderer = window.__r39Scene
          const { canvas, gl, plan } = renderer
          const bounds = canvas.getBoundingClientRect()
          const screen = renderer.project(plan.pinPoints[key].map(value => value / 1000))
          const point = { x: bounds.left + screen.x, y: bounds.top + screen.y }
          if (!checkRender) return { point }
          const x = Math.floor(screen.x * canvas.width / bounds.width)
          const y = canvas.height - 1 - Math.floor(screen.y * canvas.height / bounds.height)
          const sample = () => {
            renderer.render()
            const rgba = new Uint8Array(4)
            gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba)
            return Array.from(rgba)
          }
          const copper = sample()
          try {
            renderer.plan = { ...plan, arduinoTestPadsR38: undefined }
            const pcb = sample()
            return { point, copper, pcb, difference: copper.slice(0, 3).reduce((sum, value, axis) => sum + Math.abs(value - pcb[axis]), 0) }
          } finally {
            renderer.plan = plan
            renderer.render()
          }
        }, { key, checkRender: index === 0 })
        if (index === 0) expect(result.difference, JSON.stringify(result)).toBeGreaterThan(4)
        await page.mouse.click(result.point.x, result.point.y)
        await expect(scene.locator('button[data-pin-key="' + key + '"]')).toHaveAttribute('aria-pressed', 'true')
      }
    }
  })
}

test.describe('R39 saved workspaces', () => {
  test.use({ hasTouch: true, viewport: { width: 375, height: 812 } })
  const qt = 'adafruit-qtpy-esp32-c3-5405'
  test('touch creates a stable passive wire and restores it after reload', async ({ page }) => {
    await open(page, qt)
    await page.getByRole('button', { name: faceToggle }).tap()
    const first = 'aux-r39-vbat', second = 'aux-r39-gnd'
    for (const id of [first, second]) {
      const copper = marker(page, id)
      await copper.scrollIntoViewIfNeeded()
      const point = await svgPoint(copper)
      await page.touchscreen.tap(point.x, point.y)
    }
    const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1') ?? 'null'))
    await expect.poll(async () => (await read())?.doc.wires[0]?.from.pinId).toBe(first)
    const original = await read()
    expect(original.doc.wires[0].to.pinId).toBe(second)
    await expect(page.getByText(/Adafruit R39: tiếp điểm chỉ nối dây thụ động/).first()).toBeVisible()
    await page.reload()
    await page.getByRole('button', { name: 'Mở bản nháp đã lưu' }).tap()
    expect((await read()).doc.wires).toEqual(original.doc.wires)
    await expect(page.getByText(/Adafruit R39: tiếp điểm chỉ nối dây thụ động/).first()).toBeVisible()
  })

  test('approval of a copy archives the exact historical bytes', async ({ page }) => {
    await open(page, qt)
    const raw = await page.evaluate(async id => {
      const { blankFreestyleWorkspace, workspaceWithFreestyleBoard } = await import('/src/lib/freestyle/freestyleCircuit.ts')
      const old = JSON.stringify(workspaceWithFreestyleBoard(blankFreestyleWorkspace(), id))
      localStorage.setItem('machmo-freestyle-v1', old)
      return old
    }, qt)
    await page.reload()
    await page.getByRole('button', { name: 'Mở bản nháp đã lưu' }).tap()
    // On a phone the board pocket opens first, then its contact section.
    await page.getByRole('tab', { name: 'Chọn board' }).tap()
    await page.getByText('Chi tiết tiếp điểm board', { exact: true }).tap()
    await page.getByRole('button', { name: 'Xem trước bản sao với pad R39' }).tap()
    expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
    await page.getByRole('button', { name: 'Lưu bản sao R39' }).tap()
    await page.locator('.freestyle-bench').getByRole('button', { name: 'Mạch', exact: true }).tap()
    await expect(page.getByRole('button', { name: faceToggle })).toBeVisible()
    const saved = await page.evaluate(original => ({
      archive: Object.keys(localStorage).some(key => key.startsWith('machmo-freestyle-v1:previous:') && localStorage.getItem(key) === original),
      copy: JSON.parse(localStorage.getItem('machmo-freestyle-v1') ?? '{}'),
    }), raw)
    expect(saved.archive).toBe(true)
    expect(saved.copy.identity.id).toBeTruthy()
    expect(saved.copy.doc.parts.find(part => part.type === 'board').boardProfile.adafruitTestPadRevision).toMatch(/R39$/)
  })
})



test('R39 loads only the active board and recovers from an unavailable copper file', async ({ page }) => {
  const qt = targets[0].boardId
  const requested = []
  let deny = true
  await page.route(/\.r39-pad-geometry\.json\?v=/, route => {
    requested.push(new URL(route.request().url()).pathname)
    return deny ? route.fulfill({ status: 503 }) : route.continue()
  })
  await open(page, 'esp32-devkit')
  expect(requested).toEqual([])
  await page.goto('/build/freestyle?board=' + qt)
  const reload = page.getByRole('button', { name: 'Thử tải lại vùng đồng R39' })
  await expect(reload).toBeVisible()
  await page.getByRole('button', { name: faceToggle }).click()
  await expect(page.locator(selector)).toHaveCount(0)
  const before = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  deny = false
  await reload.click()
  await expect(page.locator(selector)).toHaveCount(4)
  await expect(reload).toHaveCount(0)
  await mode(page, '3D').click()
  await expect(page.getByRole('region', { name: 'Lắp mạch 3D', exact: true }).locator('canvas')).toBeVisible()
  expect(requested).toEqual(Array(2).fill('/models/' + qt + '.r39-pad-geometry.json'))
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(before)
})
