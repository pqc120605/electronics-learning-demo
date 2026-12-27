import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'

const { parts, overlayAssetPath, topImagePath } = JSON.parse(readFileSync('src/data/nanoEverySot363ReferenceR32.json'))
const board = 'arduino-nano-every'
const storageKey = 'machmo-freestyle-v1'
const image = 'image[href="' + topImagePath + '"]'
const onBoard = id => '[data-board-feature-2d="' + id + '"]'

test.beforeEach(async ({ page, context }) => {
  await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
})

async function confirmR20(region) {
  const table = region.locator('[data-cad-pad-lookup-additional="R20"]')
  await expect(region).toContainText('(không lắp)')
  if (await table.getAttribute('open') === null) await table.locator('summary').click()
  await expect(table.locator('tbody tr')).toHaveCount(2)
  await expect(table.getByRole('cell', { name: 'TX_UPDI', exact: true })).toBeVisible()
  await expect(table.getByRole('cell', { name: 'UPDI', exact: true })).toBeVisible()
}

for (const width of [375, 1440]) test.describe(width + ' px', () => {
  test.use({ viewport: { width, height: 950 }, hasTouch: width === 375 })
  test('selects all three R32 bodies and keeps R20 available by lookup', async ({ page }) => {
    test.setTimeout(120_000)
    await page.goto('/build/freestyle?board=' + board)
    await expect(page.locator(image)).toHaveCount(1, { timeout: 30_000 })
    const before = await page.evaluate(key => localStorage.getItem(key), storageKey)
    const panel = page.locator('[data-board-feature-info]')
    for (const part of parts) {
      const target = page.locator(onBoard(part.featureId)).first()
      await expect(target).toBeVisible()
      if (width === 375) await target.tap()
      else {
        await target.hover()
        await expect(panel).toHaveAttribute('data-board-feature-info', part.featureId)
        await target.focus()
        await target.press('Enter')
      }
      await expect(panel).toHaveAttribute('data-board-feature-info', part.featureId)
      await expect(panel).toContainText(part.mpn)
    }
    await expect(page.locator(onBoard('model-r20'))).toHaveCount(0)
    await page.getByText('Tra cứu linh kiện trên board', { exact: true }).click()
    const list = page.getByRole('combobox', { name: /Chọn linh kiện hoặc nhóm CAD trong 2D/ })
    await list.selectOption('model-r20')
    await confirmR20(panel)
    await page.evaluate(async () => {
      const code = await fetch('/src/components/freestyle/FreestyleAssemblyView.tsx').then(response => response.text())
      const urls = [...code.matchAll(/from ["']([^"']+)["']/g)].map(match => match[1])
      const sceneUrl = urls.find(url => /\/AssemblyScene\.ts(?:\?|$)/.test(url))
      if (!sceneUrl) throw Error('Missing AssemblyScene import')
      const { AssemblyScene } = await import(sceneUrl)
      const create = AssemblyScene.create
      AssemblyScene.create = function (...args) { return (window.__r32Scene = create.apply(this, args)) }
    })
    await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
    const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    const canvas = scene.locator('canvas')
    await expect(canvas).toBeVisible()
    await scene.locator('.freestyle-feature-list summary').click()
    const picker = scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true })
    const focus = scene.getByRole('button', { name: 'Phóng gần linh kiện', exact: true })
    await expect(picker).toHaveValue('model-r20')
    await expect(focus).toBeDisabled()
    await confirmR20(scene.locator('[data-board-feature-3d]'))
    for (const part of parts) {
      await picker.selectOption(part.featureId)
      await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
      await focus.click()
      await scene.getByRole('button', { name: 'Đóng thông tin linh kiện3D', exact: true }).click()
      await canvas.scrollIntoViewIfNeeded()
      const point = await page.evaluate(meshName => {
        const scene = window.__r32Scene
        const rect = scene.canvas.getBoundingClientRect()
        for (const x of [.5, .4, .6, .3, .7, .2, .8]) for (const y of [.5, .4, .6, .3, .7, .2, .8]) {
          const position = { x: rect.x + x * rect.width, y: rect.y + y * rect.height }
          if (position.y >= 0 && position.y < innerHeight && scene.pick(position.x, position.y)?.nodeName === meshName) return position
        }
      }, part.meshName)
      expect(point, part.meshName).toBeTruthy()
      if (width === 375) await page.touchscreen.tap(point.x, point.y)
      else {
        await page.mouse.move(point.x, point.y)
        await expect(scene.locator('[data-board-feature-3d]')).toHaveAttribute('data-board-feature-3d', part.featureId)
        await page.mouse.click(point.x, point.y)
      }
      await expect(picker).toHaveValue(part.featureId)
      await expect(scene.locator('[data-board-feature-3d]')).toContainText(part.mpn)
    }
    expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).toBe(before)
  })
})

test('shows R32 artwork and source lookup in both catalog views', async ({ page }) => {
  await page.goto('/boards?board=' + board + '&view=top')
  const top = page.getByRole('region', { name: 'Mặt board 2D' })
  await expect(top.locator(image)).toHaveCount(1, { timeout: 25_000 })
  const picker = top.getByRole('combobox', { name: 'Linh kiện trên board', exact: true })
  for (const part of parts) {
    await picker.selectOption(part.featureId)
    await expect(top.locator('[data-board-feature-id="' + part.featureId + '"]')).toBeVisible()
    await expect(top.locator('.top-board-inspector')).toContainText(part.mpn)
  }
  await picker.selectOption('model-r20')
  await expect(top.locator('[data-board-feature-id="model-r20"]')).toHaveCount(0)
  await confirmR20(top)
  await page.getByRole('button', { name: 'PCB 3D', exact: true }).click()
  const stage = page.locator('.board-viewer-stage')
  await stage.scrollIntoViewIfNeeded()
  await expect(stage.locator('canvas')).toBeVisible({ timeout: 25_000 })
  const list = page.locator('.board-feature-list')
  for (const part of parts) {
    const button = list.getByRole('button', { name: part.reference + ' · ' + part.mpn, exact: false })
    await button.focus()
    await button.press('Enter')
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('[data-cad-pad-lookup-additional="' + part.reference + '"]')).toBeVisible()
  }
  await page.getByRole('button', { name: /Hiện thêm \d+ footprint không có mesh/ }).click()
  await list.getByRole('button', { name: /R20.+(?:DNP|không lắp)/ }).click()
  await confirmR20(page.locator('[data-cad-pad-lookup-additional="R20"]').locator('..'))
})

test('reverts to the original display when the R32 patch is missing', async ({ page }) => {
  await page.route('**' + overlayAssetPath + '*', route => route.fulfill({ status: 503 }))
  await page.goto('/build/freestyle?board=' + board)
  const r16 = page.locator(onBoard('model-r16')).first()
  await expect(r16).toBeVisible({ timeout: 25_000 })
  await expect(page.locator(image)).toHaveCount(0)
  await expect(page.locator(onBoard('model-q1'))).toHaveCount(0)
  await expect(page.locator(onBoard('model-q2'))).toHaveCount(0)
  await expect(page.locator('[data-nanoevery-reference]').first()).toBeVisible()
})

for (const surface of ['Bàn lắp 2D', 'Bàn lắp 3D', 'Thư viện']) {
  test('retries an unavailable R32 patch in ' + surface, async ({ page }) => {
    const catalog = surface === 'Thư viện'
    let offline = true
    let requests = 0
    await page.route('**' + overlayAssetPath + '*', route => {
      requests++
      return offline ? route.fulfill({ status: 503 }) : route.continue()
    })
    await page.goto(catalog ? '/boards?board=' + board + '&view=top' : '/build/freestyle?board=' + board)
    if (surface === 'Bàn lắp 3D') await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
    const region = page.getByRole('region', {
      name: catalog ? 'Mặt board 2D' : surface === 'Bàn lắp 2D' ? 'Mạch lắp thử nhìn từ trên xuống' : 'Lắp mạch 3D', exact: true,
    })
    if (!catalog) await region.locator('.freestyle-feature-list summary').click()
    const picker = region.getByRole('combobox', {
      name: catalog ? 'Linh kiện trên board' : surface === 'Bàn lắp 2D' ? 'Chọn linh kiện hoặc nhóm CAD trong 2D' : 'Chọn linh kiện hoặc nhóm CAD3D', exact: true,
    })
    await picker.selectOption('model-q1')
    if (surface === 'Bàn lắp 3D') await expect(region.getByRole('button', { name: 'Phóng gần linh kiện' })).toBeDisabled()
    else await expect(region.locator(image)).toHaveCount(0)
    const saved = await page.evaluate(key => localStorage.getItem(key), storageKey)
    const retry = (catalog ? page : region).getByRole('button', { name: 'Thử tải lại dữ liệu tra cứu', exact: true })
    await expect(retry).toBeVisible({ timeout: 7000 })
    await Promise.all([
      page.waitForResponse(response => response.url().includes(overlayAssetPath) && response.status() === 503),
      retry.click(),
    ])
    await expect(retry).toBeEnabled()
    const beforeRecovery = requests
    offline = false
    await retry.click()
    if (surface === 'Bàn lắp 3D') await expect(region.getByRole('button', { name: 'Phóng gần linh kiện' })).toBeEnabled()
    else await expect(region.locator(image)).toBeVisible()
    await expect(retry).toHaveCount(0)
    await expect(picker).toHaveValue('model-q1')
    expect(requests).toBeGreaterThan(beforeRecovery)
    expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).toBe(saved)
  })
}
