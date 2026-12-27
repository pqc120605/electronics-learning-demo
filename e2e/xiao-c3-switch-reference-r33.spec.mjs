import { expect, test } from '@playwright/test'

const board = 'seeed-xiao-esp32c3'
const overlay = '/models/seeed-xiao-esp32-c3-switch-reference-r33.glb'
const parts = [
  { id: 'cad-boot0', name: 'BOOT', node: 'REFERENCE_R33_BOOT0' },
  { id: 'cad-rst0', name: 'RESET', node: 'REFERENCE_R33_RST0' },
]
const draft = page => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
const artwork = (region, node) => region.locator('[data-board-reference="' + node + '"]')

test.beforeEach(async ({ context, page }) => {
  await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
})

async function findCanvasPick(page, name, mode) {
  return page.evaluate(({ name, mode }) => {
    const scene = window.__r33Scene
    const rect = scene.canvas.getBoundingClientRect()
    for (const u of [.5, .4, .6, .3, .7, .2, .8]) {
      for (const v of [.5, .4, .6, .3, .7, .2, .8]) {
        const x = rect.left + rect.width * u
        const y = rect.top + rect.height * v
        if (y < 0 || y > innerHeight) continue
        const found = scene.pick(x, y)
        if ((mode === 'bench' ? found?.nodeName : found) === name) return { x, y }
      }
    }
    return null
  }, { name, mode })
}

for (const width of [375, 1440]) test.describe(width + ' px', () => {
  test.use({ viewport: { width, height: 950 }, hasTouch: width === 375 })

  test('both R33 parts select by 2D artwork and by real 3D bodies in the bench', async ({ page }) => {
    await page.goto('/build/freestyle?board=' + board)
    const svg = page.locator('.breadboard-diagram-svg')
    await expect(artwork(svg, parts[0].node)).toBeVisible({ timeout: 30_000 })
    await expect(svg.locator('.diagram-board-pin-hit-target')).toHaveCount(14)
    const original = await draft(page)
    expect(original).toBeTruthy()
    for (const part of parts) {
      await expect(artwork(svg, part.node).locator('ellipse')).toHaveCount(1)
      const target = svg.locator('[data-board-feature-2d="' + part.id + '"]')
      if (width === 375) await target.tap()
      else {
        await target.hover()
        await expect(page.locator('[data-board-feature-info]')).toHaveAttribute('data-board-feature-info', part.id)
        await target.focus()
        await target.press('Enter')
      }
      await expect(page.locator('[data-board-feature-info]')).not.toContainText('1,70 mm')
    }

    await page.evaluate(async () => {
      const entry = await fetch('/src/components/freestyle/FreestyleAssemblyView.tsx').then(response => response.text())
      const imports = [...entry.matchAll(/from ["']([^"']+)["']/g)].map(match => match[1])
      const url = imports.find(path => /\/AssemblyScene\.ts(?:\?|$)/.test(path))
      const { AssemblyScene } = await import(url)
      const create = AssemblyScene.create
      AssemblyScene.create = function (...args) {
        return (window.__r33Scene = create.apply(this, args))
      }
    })
    await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
    const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    const canvas = scene.locator('canvas')
    await expect(canvas).toBeVisible()
    await scene.locator('.freestyle-feature-list summary').click()
    const picker = scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true })
    await expect(picker).toHaveValue(parts[1].id)
    for (const part of parts) {
      await picker.selectOption(part.id)
      await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
      await scene.getByRole('button', { name: 'Phóng gần linh kiện', exact: true }).click()
      await scene.getByRole('button', { name: 'Đóng thông tin linh kiện3D', exact: true }).click()
      await canvas.scrollIntoViewIfNeeded()
      const point = await findCanvasPick(page, part.node, 'bench')
      expect(point, part.node).toBeTruthy()
      const detail = scene.locator('[data-board-feature-3d]')
      if (width === 375) await page.touchscreen.tap(point.x, point.y)
      else {
        await page.mouse.move(point.x, point.y)
        await expect(detail).toHaveAttribute('data-board-feature-3d', part.id)
        await page.mouse.click(point.x, point.y)
      }
      await expect(picker).toHaveValue(part.id)
      await expect(detail).toContainText(part.name)
      await expect(detail).not.toContainText('1,70 mm')
    }
    await scene.getByRole('button', { name: 'Nhìn từ dưới', exact: true }).click()
    for (const part of parts) expect(await findCanvasPick(page, part.node, 'bench')).toBeNull()
    expect(await draft(page)).toBe(original)
    await page.goto('/build/freestyle?resume=1')
    await expect(page.locator('[data-board-art]')).toHaveAttribute('data-board-art', board)
    expect(await draft(page)).toBe(original)
  })

  test('catalog uses stable source IDs across 2D and 3D', async ({ page }) => {
    await page.goto('/boards?board=' + board + '&view=top')
    const top = page.getByRole('region', { name: 'Mặt board 2D' })
    for (const part of parts) {
      const target = top.locator('[data-board-feature-id="' + part.id + '"]')
      await expect(target).toBeVisible({ timeout: 25_000 })
      await expect(artwork(top, part.node).locator('ellipse')).toHaveCount(1)
      if (width === 375) await target.tap()
      else {
        await target.hover()
        await expect(top.locator('.top-board-inspector')).toContainText(part.name)
        await target.focus()
        await target.press('Enter')
      }
      await expect(page).toHaveURL(new RegExp('feature=' + part.id))
    }
    await page.evaluate(async () => {
      const { BoardScene } = await import('/src/components/board/BoardScene.ts')
      const create = BoardScene.create
      BoardScene.create = function (...args) {
        return (window.__r33Scene = create.apply(this, args))
      }
    })
    await page.getByRole('button', { name: 'PCB 3D', exact: true }).click()
    const canvas = page.locator('.board-viewer-canvas')
    await canvas.scrollIntoViewIfNeeded()
    await expect(page.locator('.board-viewer-overlay')).toHaveCount(0, { timeout: 25_000 })
    const choices = page.getByRole('group', { name: 'Chọn linh kiện để xem thông tin' })
    for (const part of parts) {
      const button = choices.getByRole('button', { name: new RegExp('^Nút ' + part.name) })
      await button.focus()
      await button.press('Enter')
      await expect(button).toHaveAttribute('aria-pressed', 'true')
      await page.getByRole('button', { name: 'Tập trung vào linh kiện đang chọn', exact: true }).click()
      await canvas.scrollIntoViewIfNeeded()
      const point = await findCanvasPick(page, part.id, 'catalog')
      expect(point, part.id).toBeTruthy()
      if (width === 375) await page.touchscreen.tap(point.x, point.y)
      else {
        await page.mouse.move(point.x, point.y)
        await expect(page.locator('.board-cad-details')).not.toContainText('1,70 mm')
        await page.mouse.click(point.x, point.y)
      }
      await expect(page).toHaveURL(new RegExp('feature=' + part.id))
      await expect(page.locator('.board-cad-details')).toContainText('TD-1183SN-A3N-D1R')
    }
    await page.getByRole('button', { name: 'Lật sang mặt đối diện', exact: true }).click()
    await canvas.scrollIntoViewIfNeeded()
    expect(await findCanvasPick(page, parts[1].id, 'catalog')).toBeNull()
  })
})

for (const surface of ['bench2d', 'bench3d', 'catalog']) {
  test('keeps Q1 and retries only through the existing recovery control in ' + surface, async ({ page }) => {
    const catalog = surface === 'catalog', three = surface === 'bench3d'
    let unavailable = true
    let hits = 0
    await page.route('**' + overlay + '*', route => {
      hits++
      return unavailable ? route.fulfill({ status: 503 }) : route.continue()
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
      await picker.selectOption('cad-q1')
      await expect(focus).toBeEnabled()
    } else {
      await expect(region.locator('[data-reference-body-r12="cad-q1"]')).toBeVisible()
      await expect(artwork(region, parts[0].node)).toHaveCount(0)
    }
    await picker.selectOption(parts[0].id)
    const original = await draft(page)
    if (three) await expect(focus).toBeDisabled()
    unavailable = false
    const priorRequests = hits
    await retry.click()
    await expect(retry).toHaveCount(0)
    if (three) await expect(focus).toBeEnabled()
    else await expect(artwork(region, parts[0].node)).toBeVisible()
    expect(hits).toBeGreaterThan(priorRequests)
    await expect(picker).toHaveValue(parts[0].id)
    expect(await draft(page)).toBe(original)
  })
}
