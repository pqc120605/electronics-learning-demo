import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const bench = '/app/lab/freestyle'
test.beforeEach(async ({ page }) => {
  await page.route('**/api/local-tools/**', route => route.fulfill({ status: 404, body: 'not available' }))
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
})
const build = async (page, board = 'esp32-devkit') => {
  await page.goto(`${bench}?board=${board}`)
  await page.getByRole('button', { name: 'Dựng mạch mẫu' }).click()
  await expect(page.locator('[data-diagram-wire="w1"]')).toBeVisible()
}
const state = page => page.locator('.bench-next')

test('one state at a time: empty, ready, running, stopped, code error, circuit error', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto(bench)
  await expect(state(page).locator('.bench-state')).toHaveText('Chưa có mạch')
  await build(page)
  const run = page.locator('.freestyle-work-actions')
  await expect(state(page).locator('.bench-state')).toHaveText('Sẵn sàng')
  await run.getByRole('button', { name: '▶ Chạy' }).click()
  await expect(state(page).locator('.bench-state')).toHaveText('Đang chạy')
  await run.getByRole('button', { name: '■ Dừng' }).click()
  await expect(page.locator('.bench-readings')).toContainText('Lượt trước')
  const editor = page.getByLabel('Mã nguồn Arduino C++'), good = await editor.inputValue()
  await editor.fill(good.replace(/delay\(\d+\);/, 'delay(500)'))
  await expect(state(page).locator('.bench-state')).toHaveText('Lỗi code')
  await expect(page.locator('.freestyle-gutter .is-error')).toHaveCount(1)
  await state(page).getByRole('button', { name: 'Chỉ chỗ sai' }).click()
  await expect(editor).toBeFocused()
  await editor.fill(good)
  await expect(state(page).locator('.bench-state')).not.toHaveText('Lỗi code')
})

test('a missing GND keeps its cause while running and the button points at the pin', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto(bench + '?exercise=repair-open-return')
  await expect(page.locator('.exercise-panel')).toContainText('Hiện tượng.')
  await page.locator('.freestyle-work-actions').getByRole('button', { name: '▶ Chạy' }).click()
  await expect(state(page)).toHaveAttribute('data-tone', 'error')
  await expect(state(page)).toContainText(/GND/)
  await state(page).getByRole('button', { name: 'Chỉ chỗ sai' }).click()
  await expect(page.locator('.freestyle-stage')).toContainText('Đang chỉ')
  await expect(page.locator('.freestyle-stage :focus')).toHaveCount(1)
})

test('the same part stays selected in 2D, schematic and 3D', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await build(page)
  await page.getByRole('tab', { name: /quan sát/i }).click()
  await page.getByRole('button', { name: 'Điểm nối', exact: true }).click()
  await page.getByRole('table', { name: 'Các nút nối trong mạch' }).getByRole('button', { name: /^led1 · Anode/i }).click()
  await expect(page.locator('.breadboard-diagram-svg .is-same-net').first()).toBeAttached()
  await page.getByRole('button', { name: 'Sơ đồ (Schematic)', exact: true }).click()
  await expect(page.locator('.circuit-schematic-svg')).toBeVisible()
  await expect(page.locator('tr[aria-current=true]')).toHaveCount(1)
  await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  await expect(page.locator('tr[aria-current=true]')).toHaveCount(1)
  await expect(page.locator('[data-selected-part=led1]')).toBeVisible()
})

for (const [width, height, least] of [[1366, 768, 0.5], [1280, 720, 0.5], [1920, 1080, 0.53]]) {
  test(`the running circuit takes at least ${least * 100}% of ${width}×${height} with code and readings in view`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await build(page)
    await page.locator('.freestyle-work-actions').getByRole('button', { name: '▶ Chạy' }).click()
    await expect(page.locator('.bench-readings')).toContainText(/sáng|tắt/)
    const area = await page.locator('.breadboard-diagram-scroll').evaluate(element => { const box = element.getBoundingClientRect(); return box.width * box.height / innerWidth / innerHeight })
    expect(area).toBeGreaterThanOrEqual(least)
    await expect(page.getByLabel('Mã nguồn Arduino C++')).toBeInViewport({ ratio: 0.3 })
    await expect(page.locator('.bench-readings')).toBeInViewport()
    // Neighbouring breadboard columns must stay easy to hit.
    const pitch = await page.evaluate(() => {
      const row = [...document.querySelectorAll('.freestyle-stage [data-circuit-endpoint]')].map(node => ({ key: node.getAttribute('data-circuit-endpoint'), box: node.getBoundingClientRect() })).filter(item => /^(bb1:)?a\d+$|^[^:]*a\d+$|:a\d+$/i.test(item.key))
      const xs = [...new Set(row.map(item => Math.round((item.box.x + item.box.width / 2) * 10) / 10))].sort((a, b) => a - b)
      return xs.length > 5 ? (xs.at(-1) - xs[0]) / (xs.length - 1) : null
    })
    if (pitch !== null) expect(pitch).toBeGreaterThanOrEqual(14)
    expect(await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight])).toEqual([0, 0])
  })
}

test('nothing in the empty toolbar overlaps and no control is unreadable', async ({ page }) => {
  for (const [width, height] of [[1366, 768], [1280, 720], [1024, 768], [390, 844]]) {
    await page.setViewportSize({ width, height })
    await page.goto(bench)
    await expect(state(page)).toBeVisible()
    const overlaps = await page.locator('.bench-bars').evaluate(bar => {
      const items = [...bar.querySelectorAll('button,select,summary,a,small')].filter(node => node.checkVisibility() && node.getBoundingClientRect().width > 2).map(node => ({ node, box: node.getBoundingClientRect() }))
      return items.flatMap((a, i) => items.slice(i + 1).filter(b => !a.node.contains(b.node) && !b.node.contains(a.node)
        && Math.min(a.box.right, b.box.right) - Math.max(a.box.x, b.box.x) > 1 && Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.y, b.box.y) > 1).map(b => `${a.node.textContent.slice(0, 20)} × ${b.node.textContent.slice(0, 20)}`))
    })
    expect(overlaps, `${width}×${height}`).toEqual([])
  }
})

test('contrast and names hold in every bench dialog', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await build(page, 'arduino-uno-r3')
  const audit = async name => {
    const { violations } = await new AxeBuilder({ page }).include(name === 'bench' ? '.freestyle-bench' : 'dialog[open]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
    expect(violations.map(item => `${name}: ${item.id} ${item.nodes[0].target}`)).toEqual([])
  }
  await audit('bench')
  for (const name of ['Kiểm tra trước khi lắp thật', 'Tạo bài từ mạch này', 'Khám phá mạch mẫu', 'Bản nháp']) {
    await page.locator('.freestyle-extra-trigger > summary').click()
    await page.getByRole('button', { name, exact: true }).click()
    await audit(name)
    await page.keyboard.press('Escape')
  }
  await page.locator('.mm-run-capability').first().click()
  await expect(page.getByRole('button', { name: 'Mở bài logic ảo' })).toBeVisible()
  await audit('Cách chạy mạch')
})

test('phone: circuit first, one tap to each pane, nothing overflows', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await build(page)
  const top = await page.locator('.breadboard-diagram-scroll').evaluate(element => element.getBoundingClientRect().top / innerHeight)
  expect(top).toBeLessThanOrEqual(0.3)
  await page.getByRole('tab', { name: /code/i }).click()
  await expect(page.getByLabel('Mã nguồn Arduino C++')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
})
