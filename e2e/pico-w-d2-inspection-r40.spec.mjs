import { expect, test } from '@playwright/test'

const boardId = 'raspberry-pi-pico-w'
const led = 'component-cad-geometry-005'
const legacy = ['004', '006', '007', '008'].map(suffix => 'component-cad-geometry-' + suffix)
const label = 'D2 · LED trạng thái'
const openBench = async page => {
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  await page.goto('/build/freestyle?board=' + boardId)
}

test.beforeEach(async ({ context }) => {
  await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
})

test('legacy Pico W component links select one D2 entry in the board library', async ({ page }) => {
  test.setTimeout(150000)
  for (const id of legacy) {
    await page.goto('/boards?board=' + boardId + '&view=3d&feature=' + id)
    await expect(page.getByRole('heading', { name: label, exact: true })).toBeVisible({ timeout: 30000 })
    await expect(page.locator('.board-cad-details')).toContainText('WL_GPIO0')
    await expect(page.locator('.board-feature-list button').filter({ hasText: label })).toHaveCount(1)
  }
})

test('Pico W identifies D2 by hover and keyboard in 2D and by surface hover and click in 3D', async ({ page }) => {
  test.setTimeout(150000)
  let moduleUrl
  page.on('request', request => {
    const url = new URL(request.url())
    if (url.pathname === '/src/components/builder/AssemblyScene.ts') moduleUrl = url.href
  })
  await openBench(page)
  const body = page.locator('[data-board-feature-2d="' + led + '"]')
  await expect(body).toHaveCount(1, { timeout: 30000 })
  const before = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  await body.hover()
  const info = page.locator('[data-board-feature-info="' + led + '"]')
  await expect(info).toContainText('WL_GPIO0')
  await body.focus()
  await page.keyboard.press('Enter')
  await expect(info).toContainText('R3')
  const mode = kind => page.getByRole('button', { name: 'Lắp mạch ' + kind, exact: true })
  await mode('3D').click()
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  const canvas = scene.locator('canvas')
  await expect(canvas).toBeVisible({ timeout: 30000 })
  await expect.poll(() => moduleUrl).toBeTruthy()
  await page.evaluate(async url => {
    const { AssemblyScene } = await import(url)
    const update = AssemblyScene.prototype.update
    AssemblyScene.prototype.update = function (...args) {
      window.__picoD2 = this
      return update.apply(this, args)
    }
  }, moduleUrl)
  await mode('2D').click()
  await mode('3D').click()
  await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình học tham chiếu', { timeout: 30000 })
  await scene.getByRole('button', { name: 'Nhìn từ trên' }).click()
  await canvas.scrollIntoViewIfNeeded()
  const point = await page.evaluate(async () => {
    const { localToWorld } = await import('/src/lib/assemblyLayout.ts')
    const renderer = window.__picoD2
    const placement = renderer.plan.placements.find(item => item.partId === 'board')
    const local = [4.79454, 0.67977, -46.19475]
    const projected = renderer.project(localToWorld(placement, local).map(value => value / 1000))
    const rect = renderer.canvas.getBoundingClientRect()
    return { x: rect.left + projected.x, y: rect.top + projected.y }
  })
  await page.keyboard.press('Escape')
  await page.mouse.move(point.x, point.y)
  const result = scene.locator('[data-board-feature-3d="' + led + '"]')
  await expect(result).toContainText('WL_GPIO0')
  await page.mouse.click(point.x, point.y)
  await expect(result).toContainText('R3')
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(before)
})

test.describe('touch selects the same D2 ID', () => {
  test.use({ hasTouch: true, viewport: { width: 375, height: 900 } })
  test('tap the Pico W LED on the 2D board', async ({ page }) => {
    await openBench(page)
    const body = page.locator('[data-board-feature-2d="' + led + '"]')
    await expect(body).toHaveCount(1, { timeout: 30000 })
    await body.tap()
    await expect(page.locator('[data-board-feature-info="' + led + '"]')).toContainText('WL_GPIO0')
  })
})


test.describe('Pico W physical 3D touch', () => {
  test.use({ hasTouch: true, viewport: { width: 375, height: 900 } })
  test('tap the Pico W LED directly on the 3D canvas', async ({ page }) => {
    let moduleUrl
    page.on('request', request => {
      const url = new URL(request.url())
      if (url.pathname === '/src/components/builder/AssemblyScene.ts') moduleUrl = url.href
    })
    await openBench(page)
    await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).tap()
    const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình học tham chiếu', { timeout: 30000 })
    await expect.poll(() => moduleUrl).toBeTruthy()
    await page.evaluate(async url => {
      const { AssemblyScene } = await import(url)
      const setPreset = AssemblyScene.prototype.setPreset
      AssemblyScene.prototype.setPreset = function (...args) {
        window.__picoD2Touch = this
        return setPreset.apply(this, args)
      }
    }, moduleUrl)
    await scene.getByRole('button', { name: 'Nhìn từ trên' }).tap()
    const canvas = scene.locator('canvas')
    await canvas.scrollIntoViewIfNeeded()
    const point = await page.evaluate(async () => {
      const { localToWorld } = await import('/src/lib/assemblyLayout.ts')
      const renderer = window.__picoD2Touch
      const placement = renderer.plan.placements.find(item => item.partId === 'board')
      const projected = renderer.project(localToWorld(placement, [4.79454, 0.67977, -46.19475]).map(value => value / 1000))
      const rect = renderer.canvas.getBoundingClientRect()
      return { x: rect.left + projected.x, y: rect.top + projected.y }
    })
    const before = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
    await page.touchscreen.tap(point.x, point.y)
    await expect(scene.locator('[data-board-feature-3d="' + led + '"]')).toContainText('WL_GPIO0')
    await scene.getByText(/^Chọn chân trong 3D/).tap()
    await scene.locator('button[data-pin-key="board:j0-2"]').tap()
    await expect(scene.getByRole('button', { name: /Nối dây tại J0\.2 · GP1/ })).toBeVisible()
    expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(before)
  })
})
