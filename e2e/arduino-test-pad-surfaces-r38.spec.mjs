import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

const { targets } = JSON.parse(readFileSync('src/data/arduinoTestPadSurfacesR38.json'))
const open = async (page, id) => {
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  await page.route('**/api/local-tools/**', route => route.fulfill({ status: 404 }))
  await page.goto('/build/freestyle?board=' + id)
  await expect(page.locator('[data-board-art]')).toHaveAttribute('data-board-art', id)
}

for (const target of targets) {
  test(`R38 selects each ${target.sku} copper pad in 2D and 3D on the source face`, async ({ page }) => {
    test.setTimeout(150000)
    let moduleUrl
    page.on('request', request => {
      const url = new URL(request.url())
      if (url.pathname === '/src/components/builder/AssemblyScene.ts') moduleUrl = url.href
    })
    await open(page, target.boardId)
    const pads2d = page.locator('[data-arduino-test-pad-r38]')
    const switch2d = page.getByRole('button', { name: 'Lắp mạch 2D', exact: true })
    const switch3d = page.getByRole('button', { name: 'Lắp mạch 3D', exact: true })
    const sourceFace = page.getByRole('button', { name: 'Mặt dưới pad Arduino R38' })
    await expect(sourceFace).toHaveAttribute('aria-pressed', 'false')
    for (const side of ['front', 'back']) {
      if (side === 'back') await sourceFace.click()
      const pads = target.pins.filter(pad => pad.side === side)
      expect(await pads2d.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-arduino-test-pad-r38')).sort()))
        .toEqual(pads.map(pad => pad.id).sort())
      for (const { id, net } of pads) {
        const marker = page.locator(`[data-arduino-test-pad-r38="${id}"]`)
        await marker.hover()
        const detail = page.locator(`[data-board-pin-info="${id}"]`)
        await expect(detail).toContainText(net ?? 'Không có net')
      }
    }
    await switch3d.click()
    const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    const canvas = scene.locator('canvas')
    await expect(canvas).toBeVisible()
    await expect.poll(() => moduleUrl).toBeTruthy()
    await page.evaluate(async url => {
      const { AssemblyScene } = await import(url)
      const update = AssemblyScene.prototype.update
      AssemblyScene.prototype.update = function (...args) {
        window.__r38Scene = this
        return update.apply(this, args)
      }
    }, moduleUrl)
    await switch2d.click()
    await switch3d.click()
    await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo')
    for (const side of ['front', 'back']) {
      const pins = target.pins.filter(pad => pad.side === side)
      if (!pins.length) continue
      await scene.getByRole('button', { name: side === 'front' ? 'Nhìn từ trên' : 'Nhìn từ dưới', exact: true }).click()
      await canvas.scrollIntoViewIfNeeded()
      await expect.poll(() => page.evaluate(isBack => window.__r38Scene.isUnderneath() === isBack, side === 'back')).toBe(true)
      const visibleCopper = await page.evaluate(key => {
        const renderer = window.__r38Scene
        const canvas = renderer.canvas, gl = renderer.gl
        const bounds = canvas.getBoundingClientRect()
        const screen = renderer.project(renderer.plan.pinPoints[key].map(value => value / 1000))
        const x = Math.floor(screen.x * canvas.width / bounds.width)
        const y = canvas.height - 1 - Math.floor(screen.y * canvas.height / bounds.height)
        const sample = () => {
          renderer.render()
          const rgba = new Uint8Array(4)
          gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba)
          return Array.from(rgba)
        }
        const original = renderer.plan
        const copper = sample()
        try {
          renderer.plan = { ...original, arduinoTestPadsR38: undefined }
          const pcb = sample()
          return { copper, pcb, difference: copper.slice(0, 3).reduce((sum, value, axis) => sum + Math.abs(value - pcb[axis]), 0) }
        } finally {
          renderer.plan = original
          renderer.render()
        }
      }, 'board:' + pins[0].id)
      expect(visibleCopper.difference, JSON.stringify({ side, ...visibleCopper })).toBeGreaterThan(4)
      for (const { id } of pins) {
        const key = 'board:' + id
        const point = await page.evaluate(key => {
          const r = window.__r38Scene
          const rect = r.canvas.getBoundingClientRect()
          const point = r.project(r.plan.pinPoints[key].map(value => value / 1000))
          return { x: rect.left + point.x, y: rect.top + point.y }
        }, key)
        await page.mouse.click(point.x, point.y)
        await expect(scene.locator(`button[data-pin-key="${key}"]`)).toHaveAttribute('aria-pressed', 'true')
      }
    }
    if (target.sku === 'ABX00083') {
      await scene.locator('summary').filter({ hasText: /^Chọn chân trong 3D/ }).click()
      await scene.locator('button[data-pin-key="board:aux-r38-nc1"]').click()
      await expect(scene.getByText('Chân này chỉ để tra cứu vì không có kết nối trên phiên bản board này.')).toBeVisible()
    }
  })
}

test.describe('R38 project behavior', () => {
  test.use({ hasTouch: true, viewport: { width: 375, height: 812 } })

  test('tapping two source pads creates a passive wire and preserves it after reloading', async ({ page }) => {
    await open(page, 'arduino-nano-esp32')
    await page.getByRole('button', { name: 'Mặt dưới pad Arduino R38' }).tap()
    const first = 'aux-r38-mtck', second = 'aux-r38-mtms'
    await page.locator(`[data-arduino-test-pad-r38="${first}"]`).tap()
    await page.locator(`[data-arduino-test-pad-r38="${second}"]`).tap()
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1') ?? 'null'))
    await expect.poll(async () => (await stored())?.doc.wires[0]?.from.pinId).toBe(first)
    expect((await stored()).doc.wires[0].to.pinId).toBe(second)
    await expect(page.getByText(/Arduino R38: tiếp điểm chỉ nối dây thụ động/).first()).toBeVisible()
    const original = await stored()
    await page.reload()
    await page.getByRole('button', { name: 'Mở bản nháp đã lưu' }).tap()
    await expect(page.getByRole('button', { name: 'Mặt dưới pad Arduino R38' })).toBeVisible()
    expect((await stored()).doc.wires).toEqual(original.doc.wires)
    await expect(page.getByText(/Arduino R38: tiếp điểm chỉ nối dây thụ động/).first()).toBeVisible()
  })

  test('preview and explicit save preserve the prior draft in the archive', async ({ page }) => {
    await open(page, 'arduino-uno-r4-minima')
    const saved = await page.evaluate(async () => {
      const path = '/src/lib/freestyle/freestyleCircuit.ts'
      const { blankFreestyleWorkspace, workspaceWithFreestyleBoard } = await import(path)
      const raw = JSON.stringify(workspaceWithFreestyleBoard(blankFreestyleWorkspace(), 'arduino-uno-r4-minima'))
      localStorage.setItem('machmo-freestyle-v1', raw)
      return raw
    })
    await page.reload()
    await page.getByRole('button', { name: 'Mở bản nháp đã lưu' }).tap()
    const preview = page.getByRole('button', { name: 'Xem trước bản sao với pad R38' })
    // On a phone the board pocket opens first, then its contact section.
    await page.getByRole('tab', { name: 'Chọn board' }).tap()
    await page.getByText('Chi tiết tiếp điểm board', { exact: true }).tap()
    await preview.tap()
    expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(saved)
    await expect(page.getByText('Bản sao sẽ có 13 pad R38.', { exact: false })).toBeVisible()
    await page.getByRole('button', { name: 'Lưu bản sao R38' }).tap()
    await page.locator('.freestyle-bench').getByRole('button', { name: 'Mạch', exact: true }).tap()
    await expect(page.getByRole('button', { name: 'Mặt dưới pad Arduino R38' })).toBeVisible()
    const state = await page.evaluate(original => ({
      copied: JSON.parse(localStorage.getItem('machmo-freestyle-v1') ?? '{}'),
      archived: Object.keys(localStorage).some(key => key.startsWith('machmo-freestyle-v1:previous:') && localStorage.getItem(key) === original),
    }), saved)
    expect(state.archived).toBe(true)
    expect(state.copied.identity.id).toBeTruthy()
  })
})
