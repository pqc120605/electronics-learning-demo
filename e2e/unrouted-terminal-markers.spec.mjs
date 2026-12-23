import { test, expect } from '@playwright/test'

const draft = page => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1') ?? 'null'))
const keyOf = end => end.kind === 'hole' ? end.holeId : end.partId + ':' + end.pinId

for (const width of [375, 1440]) test('unrouted Pico seven-segment terminals stay identifiable across views and restore at ' + width, async ({ page }) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width, height: 900 })
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  await page.goto('/build/freestyle?board=raspberry-pi-pico')
  await page.getByRole('combobox', { name: 'Mạch mẫu', exact: true }).selectOption('seg-display')
  await page.getByRole('button', { name: 'Dựng mạch mẫu', exact: true }).click()
  await expect.poll(async () => (await draft(page))?.doc.wires.some(w => w.id === 'w5')).toBe(true)
  const saved = (await draft(page)).doc
  const issue = saved.wires.find(w => w.id === 'w5')
  const marker = page.locator('[data-unrouted-wire="w5"]')
  const routed = page.locator('[data-diagram-wire]')
  const assertMarkers = async () => {
    await expect(routed).toHaveCount(saved.wires.length - 1)
    await expect(page.locator('[data-diagram-wire="w5"]')).toHaveCount(0)
    await expect(marker.locator('path, line, polyline')).toHaveCount(0)
    await expect(marker.locator('[data-unrouted-end]')).toHaveCount(2)
    for (const end of [issue.from, issue.to]) {
      const terminal = marker.locator('[data-unrouted-end="' + keyOf(end) + '"]')
      await expect(terminal).toBeVisible()
      expect(await terminal.evaluate(el => getComputedStyle(el).pointerEvents)).toBe('none')
    }
    await expect(page.locator('.breadboard-diagram-diagnostic').filter({ hasText: 'w5:' })).toContainText('Hai đầu dây')
  }
  await assertMarkers()
  await page.getByRole('button', { name: 'Xem dây w5', exact: true }).click()
  await expect(marker).toHaveAttribute('data-selected', 'true')
  const view = name => page.getByRole('button', { name, exact: true }).click()
  await view('Schematic')
  await expect(page.getByRole('group', { name: 'Sơ đồ nguyên lý của mạch' })).toBeVisible()
  expect((await draft(page)).doc).toEqual(saved)
  await view('Lắp mạch 3D')
  await expect(page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })).toBeVisible()
  expect((await draft(page)).doc).toEqual(saved)
  await view('Lắp mạch 2D')
  await assertMarkers()
  await page.goto('/build/freestyle?resume=1')
  await assertMarkers()
  expect((await draft(page)).doc).toEqual(saved)
})

for (const width of [375, 1440]) test('servo has five real 2D routes and restores without markers at ' + width, async ({ page }) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width, height: 900 })
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  await page.goto('/build/freestyle?board=esp32-devkit')
  await page.getByRole('combobox', { name: 'Mạch mẫu', exact: true }).selectOption('servo-pulse')
  await page.getByRole('button', { name: 'Dựng mạch mẫu', exact: true }).click()
  await expect.poll(async () => (await draft(page))?.doc.wires.length).toBe(5)
  const saved = (await draft(page)).doc
  const routed = () => page.locator('[data-diagram-wire]')
  await expect(routed()).toHaveCount(5)
  await expect(page.locator('[data-unrouted-wire]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Schematic', exact: true }).click()
  await expect(page.getByRole('group', { name: 'Sơ đồ nguyên lý của mạch' })).toBeVisible()
  expect((await draft(page)).doc).toEqual(saved)
  await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })).toBeVisible()
  expect((await draft(page)).doc).toEqual(saved)
  await page.goto('/build/freestyle?resume=1')
  await expect(routed()).toHaveCount(5)
  expect((await draft(page)).doc).toEqual(saved)
})

for (const [type, label, pinId] of [
  ['relay', 'Relay 1 kênh', 'in'],
  ['buck-converter', 'Module hạ áp DC–DC', 'inPlus'],
  ['boost-converter', 'Module tăng áp DC–DC', 'inPlus'],
]) test(type + ' terminal can be wired to hole 1a in the real 2D editor', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  await page.goto('/build/freestyle?board=esp32-devkit')
  await page.getByRole('tab', { name: /Thêm linh kiện/ }).click()
  const breadboard = page.getByRole('button', { name: 'Thêm breadboard', exact: true })
  if (await breadboard.isVisible()) await breadboard.click()
  await page.getByRole('searchbox', { name: 'Tìm linh kiện' }).fill(label)
  await page.getByRole('button', { name: 'Thêm ' + label, exact: true }).click()
  await expect.poll(async () => (await draft(page))?.doc.parts.some(p => p.type === type)).toBe(true)
  const id = (await draft(page)).doc.parts.find(p => p.type === type).id
  const list = page.getByText('Danh sách chân để nối bằng bàn phím', { exact: true })
  await list.click()
  await page.locator('[data-breadboard-control-endpoint="' + id + ':' + pinId + '"]').press('Enter')
  await page.locator('.breadboard-diagram-svg [data-circuit-endpoint="bb1:1a"]').press('Enter')
  await expect.poll(async () => (await draft(page))?.doc.wires.map(w => [keyOf(w.from), keyOf(w.to)])).toEqual([[id + ':' + pinId, 'bb1:1a']])
  await expect(page.locator('[data-diagram-wire]')).toHaveCount(1)
  await expect(page.locator('[data-unrouted-wire]')).toHaveCount(0)
  const saved = (await draft(page)).doc
  await page.goto('/build/freestyle?resume=1')
  await expect(page.locator('[data-diagram-wire]')).toHaveCount(1)
  expect((await draft(page)).doc).toEqual(saved)
})
