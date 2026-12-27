import { test, expect } from '@playwright/test'

const load = page => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1') ?? 'null'))
for (const [board, pinId] of [['arduino-uno-r3', 'pin-1'], ['seeed-xiao-esp32-s3', 'xiao-s3-d4']]) {
  test(board + ' schematic hides internal aliases and exposes the wired physical terminal', async ({ page }) => {
    test.setTimeout(90000)
    await page.setViewportSize({ width: board === 'arduino-uno-r3' ? 375 : 1440, height: 900 })
    await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
    await page.goto('/build/freestyle?board=' + board)
    const view = name => page.getByRole('button', { name, exact: true }).click()
    await page.getByRole('combobox', { name: 'Mạch mẫu', exact: true }).selectOption('blink')
    await page.getByRole('button', { name: 'Dựng mạch mẫu', exact: true }).click()
    await expect.poll(async () => (await load(page))?.doc.wires.length).toBe(4)
    const original = (await load(page)).doc
    await view('Sơ đồ (Schematic)')
    const sch = page.getByRole('group', { name: 'Sơ đồ nguyên lý của mạch' })
    const rows = page.locator('li[data-net-key]')
    await expect(rows).toHaveCount(3)
    await expect(page.getByText(/chưa có vị trí symbol/)).toHaveCount(0)
    expect((await load(page)).doc).toEqual(original)

    await view('Lắp mạch 2D')
    await page.getByText('Nối bằng danh sách chân', { exact: true }).click()
    await page.locator('[data-breadboard-control-endpoint="board:' + pinId + '"]').press('Enter')
    await page.locator('.breadboard-diagram-svg [data-circuit-endpoint="bb1:1a"]').press('Enter')
    await expect.poll(async () => (await load(page))?.doc.wires.length).toBe(5)
    const saved = (await load(page)).doc
    await view('Sơ đồ (Schematic)')
    await expect(rows).toHaveCount(4)
    await expect(sch.locator('[data-pin-key="board:' + pinId + '"]')).toBeVisible()
    await expect(page.getByText(/chưa có vị trí symbol/)).toHaveCount(0)
    expect((await load(page)).doc).toEqual(saved)
  })
}
