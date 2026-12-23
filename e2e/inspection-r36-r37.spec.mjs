import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
const read = path => JSON.parse(readFileSync(path))
const r31 = read('src/data/nanoEveryReferenceR31.json'), r35 = read('src/data/xiaoC3X4ReferenceR35.json'), r37 = read('src/data/xiaoS3SwitchRolesR37.json')
const groups = [
  { tag: 'R31', board: r31.boardId, parts: r31.parts.map(part => ({ id: part.featureId, node: part.meshName, text: part.mpn })), note: 'tham khảo tự dựng', overlay: r31.overlayAssetPath },
  { tag: 'R35', board: r35.boardId, parts: [{ id: r35.featureId, node: r35.nodeName, text: 'X4' }], note: 'Courtyard', overlay: r35.assetPath },
  { tag: 'R37', board: r37.boardId, parts: r37.entries.map(part => ({ id: part.featureId, node: part.nodeName, text: part.label })), note: 'Eagle v1.1' },
]
const saved = page => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
test.beforeEach(async ({ context, page }) => {
  await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
})
async function hookScene(page, catalog) {
  await page.evaluate(async catalog => {
    const code = await fetch(catalog ? '/src/components/board/BoardViewer.tsx' : '/src/components/freestyle/FreestyleAssemblyView.tsx').then(r => r.text())
    const paths = [...code.matchAll(/(?:from\s*|import\()["']([^"']+)["']/g)].map(match => match[1])
    const url = paths.find(path => (catalog ? /\/BoardScene\.ts(?:\?|$)/ : /\/AssemblyScene\.ts(?:\?|$)/).test(path))
    if (!url) throw Error('Scene import not found')
    const module = await import(url), Scene = catalog ? module.BoardScene : module.AssemblyScene, create = Scene.create
    Scene.create = function (...args) { return (window.__approvedScene = create.apply(this, args)) }
  }, catalog)
}
async function surfacePoint(page, identity, catalog) {
  return page.evaluate(({ identity, catalog }) => {
    const scene = window.__approvedScene, rect = scene.canvas.getBoundingClientRect()
    for (const u of [.5,.4,.6,.3,.7,.2,.8,.1,.9]) for (const v of [.5,.4,.6,.3,.7,.2,.8,.1,.9]) {
      const x = rect.x + rect.width * u, y = rect.y + rect.height * v
      if (y < 0 || y >= innerHeight) continue
      const picked = scene.pick(x, y)
      if ((catalog ? picked : picked?.nodeName) === identity) return { x, y }
    }
    return null
  }, { identity, catalog })
}

for (const width of [375,1440]) test.describe(width + 'px approved inspection', () => {
  test.use({ viewport: { width, height: 950 }, hasTouch: width === 375 })
  for (const group of groups) for (const catalog of [false,true]) test(group.tag + ' real 2D/3D surfaces in ' + (catalog ? 'catalog' : 'bench'), async ({ page }) => {
    test.setTimeout(120000)
    await page.goto(catalog ? '/boards?board=' + group.board + '&view=top' : '/build/freestyle?board=' + group.board)
    const region = catalog ? page.getByRole('region', { name: 'Mặt board 2D', exact: true }) : page.locator('.breadboard-diagram')
    await expect(region.locator('[' + (catalog ? 'data-board-feature-id' : 'data-board-feature-2d') + '="' + group.parts[0].id + '"]')).toBeVisible({ timeout: 30000 })
    if (!catalog) await expect.poll(() => saved(page)).toBeTruthy()
    const original = await saved(page)
    for (const part of group.parts) {
      const target = region.locator('[' + (catalog ? 'data-board-feature-id' : 'data-board-feature-2d') + '="' + part.id + '"]')
      await expect(target).toBeVisible({ timeout: 30000 })
      const detail = catalog ? region.locator('.top-board-inspector') : region.locator('[data-board-feature-info]')
      if (width === 375) {
        await target.tap()
        if (catalog) {
          const nearby = region.getByRole('group', { name: 'Nhóm linh kiện gần điểm chạm', exact: true })
          if (await nearby.isVisible()) await nearby.getByRole('button').filter({ hasText: part.text }).click()
        }
      }
      else {
        await target.hover()
        await expect(detail).toContainText(part.text); await expect(detail).toContainText(group.note)
        await target.focus(); await target.press('Enter')
      }
      await expect(detail).toContainText(part.text)
      await expect(detail).toContainText(group.note)
      if (catalog) await expect(page).toHaveURL(new RegExp('feature=' + part.id))
    }
    await hookScene(page, catalog)
    await page.getByRole('button', { name: catalog ? 'PCB 3D' : 'Lắp mạch 3D', exact: true }).click()
    const scene = catalog ? page.locator('.board-cad-interactive') : page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    const canvas = scene.locator('canvas')
    await expect(canvas).toBeVisible()
    if (!catalog) await scene.locator('.freestyle-feature-list summary').click()
    const picker = !catalog ? scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true }) : undefined
    if (catalog) await expect(page).toHaveURL(new RegExp('feature=' + group.parts.at(-1).id))
    else await expect(picker).toHaveValue(group.parts.at(-1).id)
    for (const part of group.parts) {
      if (catalog) {
        const choice = scene.getByRole('group', { name: 'Chọn linh kiện để xem thông tin' }).getByRole('button').filter({ hasText: part.text }).first()
        await choice.focus(); await choice.press('Enter')
      } else {
        await picker.selectOption(part.id)
        await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
      }
      await scene.getByRole('button', { name: catalog ? 'Tập trung vào linh kiện đang chọn' : 'Phóng gần linh kiện', exact: true }).click()
      if (!catalog) await scene.getByRole('button', { name: 'Đóng thông tin linh kiện3D', exact: true }).click()
      const detail = catalog ? scene.locator('.board-cad-details') : scene.locator('[data-board-feature-3d]')
      if (catalog && width === 1440) {
        const other = scene.locator('.board-feature-list button').filter({ hasNotText: part.text }).first()
        await other.focus(); await other.press('Enter')
        await page.mouse.move(0, 0)
        await expect(detail.locator('h3')).not.toContainText(part.text)
      }
      await canvas.scrollIntoViewIfNeeded()
      await expect.poll(() => surfacePoint(page, catalog ? part.id : part.node, catalog)).toBeTruthy()
      const point = await surfacePoint(page, catalog ? part.id : part.node, catalog)
      if (width === 375) await page.touchscreen.tap(point.x, point.y)
      else {
        await page.mouse.move(point.x, point.y)
        await expect(detail).toContainText(part.text); await expect(detail).toContainText(group.note)
        if (catalog) await expect(detail.locator(':scope > .eyebrow')).toHaveText('ĐANG DI CHUỘT LÊN')
        await page.mouse.click(point.x, point.y)
      }
      await expect(detail).toContainText(part.text); await expect(detail).toContainText(group.note)
      if (catalog) await expect(page).toHaveURL(new RegExp('feature=' + part.id))
      else await expect(picker).toHaveValue(part.id)
    }
    expect(await saved(page)).toBe(original)
    if (!catalog) {
      await page.goto('/build/freestyle?resume=1')
      await expect(page.locator('[data-board-art]')).toHaveAttribute('data-board-art', group.board)
      expect(await saved(page)).toBe(original)
    }
  })
  for (const target of read('src/data/arduinoAssemblyVariantR36.json').targets) for (const catalog of [false,true]) test('R36 ' + target.sku + ' remains lookup-only in ' + (catalog ? 'catalog' : 'bench'), async ({ page }) => {
    test.setTimeout(120000)
    await page.goto(catalog ? '/boards?board=' + target.boardId + '&view=top' : '/build/freestyle?board=' + target.boardId)
    let region = catalog ? page.getByRole('region', { name: 'Mặt board 2D' }) : page.getByRole('region', { name: 'Mạch lắp thử nhìn từ trên xuống', exact: true })
    if (!catalog) await region.locator('.freestyle-feature-list summary').click()
    let picker = region.getByRole('combobox', { name: catalog ? 'Linh kiện trên board' : 'Chọn linh kiện hoặc nhóm CAD trong 2D', exact: true })
    if (!catalog) await expect.poll(() => saved(page)).toBeTruthy()
    const original = await saved(page)
    for (const id of target.featureIds) {
      await picker.selectOption(id)
      const detail = region.locator(catalog ? '.top-board-inspector' : '[data-board-feature-info]')
      await expect(detail).toContainText('DNP'); await expect(detail).toContainText(target.sku)
      await expect(region.locator('[' + (catalog ? 'data-board-feature-id' : 'data-board-feature-2d') + '="' + id + '"]')).toHaveCount(0)
    }
    await page.getByRole('button', { name: catalog ? 'PCB 3D' : 'Lắp mạch 3D', exact: true }).click()
    region = catalog ? page.locator('.board-cad-interactive') : page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    await expect(region.locator('canvas')).toBeVisible()
    if (catalog) await region.getByRole('button', { name: /^Hiện thêm \d+ footprint không có mesh$/ }).click()
    if (!catalog) await region.locator('.freestyle-feature-list summary').click()
    picker = !catalog ? region.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true }) : undefined
    for (const id of target.featureIds) {
      if (catalog) {
        const ref = id.slice('cad-source-pcb-'.length).toUpperCase()
        await region.getByRole('group', { name: 'Chọn linh kiện để xem thông tin' }).getByRole('button', { name: new RegExp('^' + ref + ' ·') }).click()
      } else await picker.selectOption(id)
      await expect(region.locator(catalog ? '.board-cad-details' : '[data-board-feature-3d]')).toContainText(target.sku)
      await expect(region.getByRole('button', { name: catalog ? 'Tập trung vào linh kiện đang chọn' : 'Phóng gần linh kiện', exact: true })).toBeDisabled()
    }
    expect(await saved(page)).toBe(original)
  })
})

for (const group of groups.filter(group => group.overlay)) for (const catalog of [false,true]) test(group.tag + ' independent failed layer retries in ' + (catalog ? 'catalog' : 'bench'), async ({ page }) => {
  let unavailable = true, requests = 0
  await page.route('**' + group.overlay + '*', route => { requests++; return unavailable ? route.fulfill({ status: 503 }) : route.continue() })
  await page.goto(catalog ? '/boards?board=' + group.board + '&view=top' : '/build/freestyle?board=' + group.board)
  const region = page.getByRole('region', { name: catalog ? 'Mặt board 2D' : 'Mạch lắp thử nhìn từ trên xuống', exact: true })
  if (!catalog) await region.locator('.freestyle-feature-list summary').click()
  const picker = region.getByRole('combobox', { name: catalog ? 'Linh kiện trên board' : 'Chọn linh kiện hoặc nhóm CAD trong 2D', exact: true })
  await picker.selectOption(group.parts[0].id)
  await expect(region.locator('[' + (catalog ? 'data-board-feature-id' : 'data-board-feature-2d') + '="' + group.parts[0].id + '"]')).toHaveCount(0)
  const retry = (catalog ? page : region).getByRole('button', { name: 'Thử tải lại dữ liệu tra cứu', exact: true })
  await expect(retry).toBeVisible()
  if (!catalog) await expect.poll(() => saved(page)).toBeTruthy()
  const original = await saved(page), prior = requests
  unavailable = false; await retry.click()
  await expect(retry).toHaveCount(0)
  await expect(region.locator('[' + (catalog ? 'data-board-feature-id' : 'data-board-feature-2d') + '="' + group.parts[0].id + '"]')).toBeVisible()
  expect(requests).toBeGreaterThan(prior); expect(await saved(page)).toBe(original)
})
