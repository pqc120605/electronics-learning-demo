import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

// The learner journeys of the 2026-12-28 upgrade that no other spec walks end to end.
test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.route('**/api/local-tools/**', route => route.fulfill({ status: 404, body: 'not available' }))
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
})
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1') ?? 'null'))
const run = page => page.locator('.freestyle-work-actions').getByRole('button', { name: '▶ Chạy' })

test('J01 home leads to a running LED and on to a lesson', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('h1').first()).toBeVisible()
  await page.getByRole('link', { name: 'Lắp tự do', exact: true }).click()
  await expect(page.locator('.freestyle-bench')).toBeInViewport()
  await page.goto('/build/freestyle?board=esp32-devkit')
  await page.getByRole('button', { name: 'Dựng mạch mẫu' }).click()
  await run(page).click()
  await expect(page.locator('.bench-readings')).toContainText(/sáng|tắt/)
  await page.goto('/learn/blink')
  await expect(page.locator('h1').first()).toBeVisible()
})

test('J09 add, undo, redo, reload: the wire count and the code survive', async ({ page }) => {
  await page.goto('/build/freestyle?board=esp32-devkit')
  await page.getByRole('button', { name: 'Dựng mạch mẫu' }).click()
  const wires = page.locator('[data-diagram-wire]')
  await expect(wires).toHaveCount(4)
  await page.getByRole('tab', { name: /linh kiện/i }).click()
  await page.getByRole('button', { name: 'Thêm LED', exact: true }).click()
  await expect.poll(async () => (await saved(page)).doc.parts.length).toBe(4)
  await page.getByRole('button', { name: 'Hoàn tác mạch' }).click()
  await expect.poll(async () => (await saved(page)).doc.parts.length).toBe(3)
  await page.getByRole('button', { name: 'Làm lại mạch' }).click()
  await expect.poll(async () => (await saved(page)).doc.parts.length).toBe(4)
  const before = await saved(page)
  await page.reload()
  await page.getByRole('button', { name: 'Mở bản nháp đã lưu' }).click()
  await expect(wires).toHaveCount(4)
  expect((await saved(page)).doc).toEqual(before.doc)
})

test('J15 full storage is reported, the circuit stays open and can still be downloaded', async ({ page }) => {
  await page.goto('/build/freestyle?board=esp32-devkit')
  await page.getByRole('button', { name: 'Dựng mạch mẫu' }).click()
  await expect.poll(async () => (await saved(page))?.doc.wires.length).toBe(4)
  const kept = await saved(page)
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') } })
  const editor = page.getByLabel('Mã nguồn Arduino C++')
  await editor.fill((await editor.inputValue()).replace('500', '250'))
  await expect(page.locator('.freestyle-bench')).toContainText(/Chưa lưu được vào trình duyệt/)
  expect((await saved(page)).code).toBe(kept.code)
  await expect(editor).toHaveValue(/250/)
  await page.locator('.freestyle-extra-trigger > summary').click()
  await page.getByRole('button', { name: 'Bản nháp', exact: true }).click()
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: /Xuất dự án/ }).click()
  const file = JSON.parse(await readFile(await (await waiting).path(), 'utf8'))
  expect(file.workspace.code).toContain('250')
})

test('J07 the bench meter reads 2.5 V on a 5 V divider of two 1 kΩ resistors', async ({ page }) => {
  await page.goto('/build/freestyle?board=arduino-uno-r3')
  await page.getByRole('button', { name: 'Dựng mạch mẫu' }).click()
  await expect.poll(async () => (await saved(page))?.doc.wires.length).toBeGreaterThan(0)
  const work = await saved(page), pin = pinId => ({ kind: 'pin', partId: 'board', pinId }), hole = id => ({ kind: 'hole', holeId: `bb1:${id}` })
  const [first] = work.doc.parts.filter(part => part.type === 'resistor')
  delete work.sampleId
  work.doc.parts = [work.doc.parts.find(part => part.type === 'board'),
    { ...first, id: 'r1', value: { ohm: 1000 } }, { ...first, id: 'r2', value: { ohm: 1000 }, mount: { ...first.mount, col: 12 } }]
  work.doc.wires = [[pin('gnd'), hole('B-:1')], [pin('v5'), hole('4e')], [hole('8e'), hole('12e')], [hole('16e'), hole('B-:2')]]
    .map(([from, to], index) => ({ id: `w${index + 1}`, from, to, role: 'signal' }))
  await page.goto('/privacy')
  await page.evaluate(raw => localStorage.setItem('machmo-freestyle-v1', raw), JSON.stringify(work))
  await page.goto('/build/freestyle?resume=1')
  await expect(page.locator('[data-diagram-wire]')).toHaveCount(4)
  await page.getByRole('tab', { name: /quan sát/i }).click()
  const meter = page.locator('.bench-meter')
  await meter.getByLabel('Que đỏ').selectOption('r1:b')
  await meter.getByLabel('Que đen').selectOption('board:gnd')
  await expect(meter.getByRole('status')).toContainText('2,5 V')
})
