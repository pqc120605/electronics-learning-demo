import { expect, test } from '@playwright/test'

const board = 'seeed-xiao-esp32c3'
const featureId = 'cad-usb0'
const node = 'REFERENCE_R34_USB0'
const url = '/models/seeed-xiao-esp32-c3-usb0-reference-r34.glb'
const inspect2D = '[data-board-feature-2d="' + featureId + '"]'
const artwork = '[data-board-reference="' + node + '"]'
const draft = page => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))

test.beforeEach(async ({ context, page }) => {
  await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
})

async function installSceneProbe(page, surface) {
  await page.evaluate(async surface => {
    const entry = surface === 'bench'
      ? '/src/components/freestyle/FreestyleAssemblyView.tsx' : '/src/components/board/BoardViewer.tsx'
    const filename = surface === 'bench' ? 'AssemblyScene' : 'BoardScene'
    const source = await fetch(entry).then(response => response.text())
    const imports = [...source.matchAll(/(?:from |import\()["']([^"']+)["']/g)].map(match => match[1])
    const url = imports.find(path => new RegExp('/' + filename + '\\.ts(?:\\?|$)').test(path))
    const Scene = (await import(url || ('/src/components/board/' + filename + '.ts')))[filename]
    const create = Scene.create
    Scene.create = function (...args) {
      return (window.__r34Scene = create.apply(this, args))
    }
  }, surface)
}

async function canvasHit(page, surface) {
  return page.evaluate(({ node, featureId, surface }) => {
    const scene = window.__r34Scene
    const rect = scene.canvas.getBoundingClientRect()
    for (const u of [.5, .4, .6, .3, .7, .2, .8]) for (const v of [.5, .4, .6, .3, .7, .2, .8]) {
      const x = rect.left + rect.width * u, y = rect.top + rect.height * v
      if (y < 0 || y >= innerHeight) continue
      const picked = scene.pick(x, y)
      if (surface === 'bench' ? picked?.nodeName === node : picked === featureId && !scene.pickPin(x, y)) return { x, y }
    }
    return null
  }, { node, featureId, surface })
}

for (const width of [375, 1440]) test.describe(width + ' px', () => {
  test.use({ viewport: { width, height: 950 }, hasTouch: width === 375 })

  test('R34 selects the USB0 shell in both bench views and keeps the draft', async ({ page }) => {
    await page.goto('/build/freestyle?board=' + board)
    const svg = page.locator('.breadboard-diagram-svg')
    await expect(svg.locator(artwork)).toBeVisible({ timeout: 30_000 })
    await expect(svg.locator('.diagram-board-pin-hit-target')).toHaveCount(14)
    const original = await draft(page)
    expect(original).toBeTruthy()
    const target = svg.locator(inspect2D)
    if (width === 375) await target.tap()
    else {
      await target.hover()
      await expect(page.locator('[data-board-feature-info]')).toHaveAttribute('data-board-feature-info', featureId)
      await target.focus()
      await target.press('Enter')
    }
    await expect(page.locator('[data-board-feature-info]')).toContainText('lưỡi cách điện')
    await installSceneProbe(page, 'bench')
    await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
    const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    const canvas = scene.locator('canvas')
    await expect(canvas).toBeVisible()
    await scene.locator('.freestyle-feature-list summary').click()
    const picker = scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true })
    await expect(picker).toHaveValue(featureId)
    await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
    await scene.getByRole('button', { name: 'Phóng gần linh kiện', exact: true }).click()
    await scene.getByRole('button', { name: 'Đóng thông tin linh kiện3D', exact: true }).click()
    await canvas.scrollIntoViewIfNeeded()
    const point = await canvasHit(page, 'bench')
    expect(point).toBeTruthy()
    const detail = scene.locator('[data-board-feature-3d]')
    if (width === 375) await page.touchscreen.tap(point.x, point.y)
    else {
      await page.mouse.move(point.x, point.y)
      await expect(detail).toHaveAttribute('data-board-feature-3d', featureId)
      await page.mouse.click(point.x, point.y)
    }
    await expect(picker).toHaveValue(featureId)
    await expect(detail).toContainText('UBF31-0171')
    await expect(detail).toContainText('Chân neo và dung sai')
    expect(await draft(page)).toBe(original)
    await page.goto('/build/freestyle?resume=1')
    await expect(page.locator('[data-board-art]')).toHaveAttribute('data-board-art', board)
    expect(await draft(page)).toBe(original)
  })

  test('R34 catalog keeps the connector ID between the 2D and 3D controls', async ({ page }) => {
    await page.goto('/boards?board=' + board + '&view=top')
    const top = page.getByRole('region', { name: 'Mặt board 2D' })
    const target = top.locator('[data-board-feature-id="' + featureId + '"]')
    await expect(top.locator(artwork)).toBeVisible({ timeout: 30_000 })
    if (width === 375) await target.tap()
    else { await target.focus(); await target.press('Enter') }
    await expect(page).toHaveURL(/feature=cad-usb0/)

    await installSceneProbe(page, 'catalog')
    await page.getByRole('button', { name: 'PCB 3D', exact: true }).click()
    const canvas = page.locator('.board-viewer-canvas')
    await canvas.scrollIntoViewIfNeeded()
    await expect(page.locator('.board-viewer-overlay')).toHaveCount(0, { timeout: 25_000 })
    const current = page.getByRole('group', { name: 'Chọn linh kiện để xem thông tin' })
      .getByRole('button', { name: /^UBF31-0171 · USB0/ })
    await expect(current).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: 'Tập trung vào linh kiện đang chọn', exact: true }).click()
    await canvas.scrollIntoViewIfNeeded()
    const point = await canvasHit(page, 'catalog')
    expect(point).toBeTruthy()
    if (width === 375) await page.touchscreen.tap(point.x, point.y)
    else { await page.mouse.move(point.x, point.y); await page.mouse.click(point.x, point.y) }
    await expect(page).toHaveURL(/feature=cad-usb0/)
    const details = page.locator('.board-cad-details')
    await expect(details).toContainText('UBF31-0171')
    await expect(details.getByText(/Pad và net từ PCB CAD/)).toBeVisible()
    await expect(details).toContainText('Chân neo và dung sai')
  })
})

for (const surface of ['bench2d', 'bench3d', 'catalog']) {
  test('R34 optional USB0 layer retries with Q1 and BOOT still available in ' + surface, async ({ page }) => {
    const three = surface === 'bench3d', catalog = surface === 'catalog'
    let fail = true, hits = 0
    await page.route('**' + url + '*', route => {
      hits++
      return fail ? route.fulfill({ status: 503 }) : route.continue()
    })
    await page.goto(catalog ? '/boards?board=' + board + '&view=top' : '/build/freestyle?board=' + board)
    if (three) await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
    const region = page.getByRole('region', { name: catalog ? 'Mặt board 2D' : three ? 'Lắp mạch 3D' : 'Mạch lắp thử nhìn từ trên xuống', exact: true })
    if (!catalog) await region.locator('.freestyle-feature-list summary').click()
    const picker = region.getByRole('combobox', {
      name: catalog ? 'Linh kiện trên board' : three ? 'Chọn linh kiện hoặc nhóm CAD3D' : 'Chọn linh kiện hoặc nhóm CAD trong 2D', exact: true,
    })
    const retry = (catalog ? page : region).getByRole('button', { name: 'Thử tải lại dữ liệu tra cứu', exact: true })
    const focus = region.getByRole('button', { name: 'Phóng gần linh kiện' })
    await expect(retry).toBeVisible()
    if (three) {
      for (const other of ['cad-q1', 'cad-boot0']) { await picker.selectOption(other); await expect(focus).toBeEnabled() }
    } else {
      await expect(region.locator('[data-reference-body-r12="cad-q1"]')).toBeVisible()
      await expect(region.locator('[data-board-reference="REFERENCE_R33_BOOT0"]')).toBeVisible()
      await expect(region.locator(artwork)).toHaveCount(0)
    }
    await picker.selectOption(featureId)
    const original = await draft(page)
    if (three) await expect(focus).toBeDisabled()
    fail = false
    const before = hits
    await retry.click()
    await expect(retry).toHaveCount(0)
    if (three) await expect(focus).toBeEnabled()
    else await expect(region.locator(artwork)).toBeVisible()
    expect(hits).toBeGreaterThan(before)
    await expect(picker).toHaveValue(featureId)
    expect(await draft(page)).toBe(original)
  })
}
