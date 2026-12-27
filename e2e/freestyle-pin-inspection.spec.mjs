import { expect, test } from '@playwright/test'

const openBoardInspector = async (page, id) => {
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  await page.route('**/api/local-tools/**', route => route.fulfill({ status: 404 }))
  await page.goto('/build/freestyle?board=' + id)
  await expect(page.locator('[data-board-art]')).toHaveAttribute('data-board-art', id, { timeout: 20000 })
  await page.locator('[data-diagram-part="board"] .diagram-board-body-control').press('Enter')
  const popup = page.locator('.circuit-part-popup')
  await popup.getByText('Tra chân và linh kiện theo CAD', { exact: true }).click()
  return popup.getByRole('region', { name: 'Mặt board 2D' })
}

test('ESP32 DevKit V1 inspector shows supported source artwork', async ({ page }) => {
  const cad = await openBoardInspector(page, 'esp32-devkit')
  await expect(cad.getByRole('combobox', { name: 'Chân header' })).toBeVisible()
  await expect(cad.locator('[data-board-pad="right-2"]')).toBeVisible()
})

for (const [id, selector, key] of [
  ['esp32-c6-devkitc-1', '[data-j5-catalog-copper="aux-j5-1"]', 'aux-j5-1'],
  ['esp32-h2-devkitm-1', '[data-j5-catalog-copper="aux-j5-2"]', 'aux-j5-2'],
  ['arduino-nano-every', '[data-nanoevery-catalog-pad="aux-usb-d-plus"]', 'aux-usb-d-plus'],
]) test(`popup CAD uses current source copper for ${id} and keeps the selected endpoint`, async ({ page }) => {
  test.setTimeout(90000)
  const cad = await openBoardInspector(page, id)
  const saved = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  if (id === 'arduino-nano-every') await cad.getByRole('button', { name: 'Mặt sau', exact: true }).click()
  const copper = cad.locator(selector)
  await expect(copper).toBeVisible({ timeout: 12000 })
  const control = id === 'arduino-nano-every' ? copper.locator('..') : copper
  await control.press('Enter')
  await page.getByRole('button', { name: 'Đóng thông tin linh kiện' }).click()
  await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  await expect(scene.locator(`button[data-pin-key="board:${key}"]`)).toHaveAttribute('aria-pressed', 'true')
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(saved)
})

for (const width of [375, 1440]) {
  test(`an inspected CAD pin keeps the same endpoint in 2D, schematic and 3D at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 })
    await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
    await page.goto('/app/lab/freestyle?board=arduino-uno-r3')
    await page.getByRole('button', { name: 'Dựng mạch mẫu', exact: true }).click()
    const wires = page.locator('[data-diagram-wire]')
    const originalCount = await wires.count()
    const board = page.locator('[data-diagram-part="board"] .diagram-board-body-control')
    await board.press('Enter')
    await page.getByText('Tra chân và linh kiện theo CAD', { exact: true }).click()
    const cad = page.getByRole('region', { name: 'Mặt board 2D' })
    const pins = cad.getByRole('combobox', { name: 'Chân header' })
    const d13 = await pins.locator('option').filter({ hasText: /^D13/ }).first().getAttribute('value')
    await pins.selectOption(d13)
    await expect(cad.getByRole('heading', { level: 3 })).toContainText('D13')
    await expect(wires).toHaveCount(originalCount)
    await page.getByRole('button', { name: 'Đóng thông tin linh kiện' }).click()
    await page.getByRole('button', { name: 'Sơ đồ (Schematic)', exact: true }).click()
    await expect(page.locator('[data-pin-key="board:ledOut"]')).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
    const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình học tham chiếu')
    // The example's installed jumper can occlude the marker on the canvas.
    // The wire action still names the selected endpoint regardless of angle.
    await expect(scene.getByRole('button', { name: 'Nối dây tại D13', exact: true })).toBeEnabled()
    await page.screenshot({ path: `.tmp/l2-pin-sync-${width}.png` })
    await page.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).click()
    await expect(wires).toHaveCount(originalCount)
  })
}
