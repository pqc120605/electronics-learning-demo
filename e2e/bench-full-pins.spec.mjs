import {readFileSync}from'node:fs'
import { expect, test } from '@playwright/test'

test.beforeEach(async ({page})=>{
  await page.addInitScript(()=>localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1})))
  await page.route('**/api/local-tools/**',route=>route.fulfill({status:404}))
})

for (const width of [375, 1440]) test.describe(`bench clock at ${width}px`, () => {
  test.use({ hasTouch: width === 375, isMobile: width === 375, viewport: { width, height: 900 } })
  test('observation measures simulated time and clears the running label on stop', async ({ page }) => {
    await page.goto('/build/freestyle?board=arduino-uno-r3')
    const build = page.getByRole('button', { name: 'Dựng mạch mẫu', exact: true })
    await build.click()
    const start = page.locator('.freestyle-work-actions').getByRole('button', { name: '▶ Chạy', exact: true })
    await start.click()
    await page.getByRole('tab', { name: /Quan sát/ }).click()
    const engine = page.locator('.freestyle-engine')
    const ratio = page.locator('.freestyle-clock-ratio')
    await expect(ratio).toHaveText(/\d+,\d{2}× thời gian thực/)
    await expect(engine).toContainText(/s mô phỏng/)
    expect(await engine.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    await page.locator('.freestyle-work-actions .freestyle-run-button').click()
    await expect(engine).toContainText('Đã dừng')
    await expect(ratio).toHaveCount(0)
    await expect(engine).not.toContainText('Đang chạy')
    await start.click()
    await expect(engine).toContainText('s mô phỏng')
    await expect(engine).not.toContainText('Đã dừng')
    await expect(ratio).toHaveText(/\d+,\d{2}× thời gian thực/)
  })
})

for (const width of [375, 1440]) test(`keyboard moves between exposed breadboard holes across a mounted ESP32 at ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 })
  await page.goto('/build/freestyle?board=esp32-devkit')
  const bench = page.locator('.freestyle-bench')
  await bench.getByRole('tab', { name: /Thêm linh kiện/ }).click()
  await bench.getByLabel('Mẫu breadboard').selectOption('adafruit-239-r2c-1')
  const svg = bench.locator('.breadboard-diagram-svg')
  const hole = id => svg.locator(`.diagram-hole-hit-target[data-circuit-endpoint="bb1:${id}"]`)
  const hidePanel = bench.getByRole('button', { name: 'Ẩn bảng thao tác', exact: true })
  if (width === 375) await hidePanel.click()
  await hole('8b').focus()
  await expect(hole('8b')).toHaveAttribute('tabindex', '0')
  if (width === 375) await bench.getByRole('button', { name: 'Mở bảng thao tác', exact: true }).click()

  const seat = bench.getByRole('group', { name: 'Cắm ESP32 lên Adafruit #239' })
  await seat.getByRole('button', { name: 'Cắm lên breadboard' }).click()
  await seat.getByLabel('Cột đầu của ESP32').fill('8')
  await seat.getByRole('button', { name: 'Xác nhận cắm ESP32' }).click()
  if (width === 375 && await hidePanel.isVisible()) await hidePanel.click()
  await expect(svg.locator('[data-diagram-part="board"]')).toHaveAttribute('data-board-seated', 'true')
  await expect(hole('5b')).toHaveCount(0)
  await expect(hole('22b')).toHaveCount(0)
  const draft = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  const saved = await draft()
  await expect(svg.locator('.diagram-hole-hit-target[tabindex="0"]')).toHaveCount(1)
  await expect(hole('8b')).toHaveCount(0)

  await hole('4b').focus()
  await page.keyboard.press('ArrowRight')
  await expect(hole('23b')).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(hole('4b')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(hole('24b')).toBeFocused()
  expect(await draft()).toBe(saved)
})

test.describe('source-backed kit pinout in 2D', () => {
  test.use({ hasTouch: true })
  for (const [type, rows] of [
    ['dht11', [['vcc', 'data', null, 'gnd']]],
    ['dht22-bare', [['vcc', 'data', null, 'gnd']]],
    ['keypad-4x4', [['c1', 'c2', 'c3', 'c4', 'r1', 'r2', 'r3', 'r4']]],
    ['seven-segment-anode', [['e', 'd', 'com1', 'c', 'dp'], ['g', 'f', 'com2', 'a', 'b']]],
  ]) test(`shows physical contacts on ${type}`, async ({ page }, testInfo) => {
    if (type === 'dht22-bare') await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/build/freestyle?board=esp32-devkit&part=${type}`)
    const bench = page.locator('.freestyle-bench')
    await expect(bench).toBeVisible({ timeout: 20000 })
    const hidePanel = bench.getByRole('button', { name: 'Ẩn bảng thao tác', exact: true })
    if (type === 'dht22-bare' && await hidePanel.isVisible()) await hidePanel.click()
    const part = page.locator(`.breadboard-diagram-part-${type}`)
    await expect(part).toBeVisible({ timeout: 20000 })
    const partId = await part.getAttribute('data-diagram-part')
    const pin = id => part.locator(`[data-diagram-endpoint="${partId}:${id}"]`)
    const nc = part.getByRole('button', { name: /Chân 3.*NC/ })
    const point = async locator => {
      await expect(locator).toBeVisible({ timeout: 3000 })
      return [Number(await locator.getAttribute('cx')), Number(await locator.getAttribute('cy'))]
    }
    const rowY = []
    for (const row of rows) {
      const points = await Promise.all(row.map(id => point(id ? pin(id) : nc)))
      expect(new Set(points.map(([, y]) => y)).size).toBe(1)
      expect(points.map(([x]) => x)).toEqual(points.map(([x]) => x).sort((a, b) => a - b))
      expect(new Set(points.map(([x]) => x)).size).toBe(points.length)
      rowY.push(points[0][1])
    }
    if (rowY.length === 2) expect(rowY[0]).toBeGreaterThan(rowY[1])
    const info = page.getByRole('status', { name: 'Chân không kết nối' })
    if (rows[0].includes(null)) {
      const stored = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
      await expect.poll(stored).toBeTruthy()
      const before = await stored()
      await expect(nc).not.toHaveAttribute('data-circuit-endpoint')
      await nc.hover()
      await expect(info).toContainText('Chân 3 (NC)')
      await nc.press('Enter')
      await expect(info).toContainText('Chân này để hở')
      await nc.tap()
      await expect(info).toBeVisible()
      expect(await stored()).toBe(before)
    }
    if (type === 'dht11' || type === 'seven-segment-anode') {
      await part.screenshot({ path: testInfo.outputPath('pinout-2d.png') })
    }
    if (type === 'dht11') {
      await pin('gnd').click()
      await page.locator('[data-diagram-endpoint="board:right-2"]').click()
      const wire = page.locator('[data-diagram-wire]')
      await expect(wire).toHaveAttribute('aria-label', new RegExp(`${partId}:gnd nối board:right-2`))
      await page.goto('/build/freestyle?resume=1')
      await expect(wire).toHaveAttribute('aria-label', new RegExp(`${partId}:gnd nối board:right-2`), { timeout: 20000 })
    }
  })
})

for (const width of [375, 1440]) for (const scenario of [
  { board: 'stm32-nucleo', query: 'CN7 13 PA13', id: 'cn7-13', alternateQuery: 'CN7 1', alternateId: 'cn7-1', minimum: 100 },
  { board: 'arduino-nano-every', query: 'D−', id: 'aux-usb-d-minus', alternateQuery: 'D+/USB_P', alternateId: 'aux-usb-d-plus', minimum: 38 },
]) test(`physical pin search selects ${scenario.id} in 2D and 3D at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 })
  await page.goto('/build/freestyle?board=' + scenario.board)
  await expect(page.locator('[data-board-art]')).toHaveAttribute('data-board-art', scenario.board, { timeout: 15000 })
  const bench = page.locator('.freestyle-bench')
  const twoD = bench.getByRole('region', { name: 'Lắp mạch trên breadboard', exact: true })
  if (!await twoD.isVisible()) await bench.getByRole('button', { name: 'Ẩn bảng thao tác', exact: true }).click()
  await twoD.getByText('Nối bằng danh sách chân', { exact: true }).click()
  const draft = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  const key = 'board:' + scenario.id

  const testSearch = async (view, mode, selector) => {
    const pinList = view.getByRole('group', { name: mode === '2D' ? 'Chân linh kiện và board' : 'Tất cả chân trong 3D', exact: true })
    expect(await pinList.getByRole('button').count()).toBeGreaterThanOrEqual(scenario.minimum)
    const search = view.getByRole('searchbox', { name: 'Tìm chân ' + mode, exact: true })
    await search.fill(scenario.query, { timeout: 5000 })
    const result = pinList.locator(`button[${selector}="${key}"]`)
    await expect(result).toHaveCount(1)
    await expect(pinList.getByRole('button')).toHaveCount(1)
    await search.press('Tab')
    await expect(result).toBeFocused()
    if (mode === '2D') {
      await expect(view.locator('[data-board-pin-info]')).toHaveAttribute('data-board-pin-info', scenario.id)
    } else {
      await expect(result).toHaveAttribute('aria-pressed', 'false')
      await result.press('Enter')
      await expect(result).toHaveAttribute('aria-pressed', 'true')
    }
    await search.fill(scenario.alternateQuery)
    await expect(pinList.locator(`button[${selector}="board:${scenario.alternateId}"]`)).toBeVisible()
    await expect(result).toHaveCount(0)
    await search.fill('khong ton tai xyz789')
    await expect(view.getByText('Không tìm thấy chân phù hợp.', { exact: true })).toBeVisible()
    await search.fill('')
    expect(await pinList.getByRole('button').count()).toBeGreaterThanOrEqual(scenario.minimum)
  }

  await testSearch(twoD, '2D', 'data-breadboard-control-endpoint')
  await bench.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  const threeD = bench.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  await threeD.locator('.freestyle-pin-list summary').filter({ hasText: 'Chọn chân trong 3D' }).click()
  await testSearch(threeD, '3D', 'data-pin-key')
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(draft)
})

for (const [board, pinId, toggleName] of [
  ['seeed-xiao-esp32c3', 'aux-gnd0-1', /Hiện 8 tiếp điểm mặt dưới/],
  ['arduino-uno-r3', 'aux-r11-jp2-1', /tiếp điểm mặt dưới R8/],
  ['arduino-nano-every', 'aux-usb-d-minus', /Mặt dưới Nano Every/],
]) test(`selected underside contact survives a view switch on ${board}`, async ({ page }) => {
  await page.goto(`/build/freestyle?board=${board}`)
  const view2D = page.getByRole('button', { name: 'Lắp mạch 2D', exact: true })
  const view3D = page.getByRole('button', { name: 'Lắp mạch 3D', exact: true })
  const editor = page.getByRole('region', { name: 'Lắp mạch trên breadboard', exact: true })
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  const pinKey = `board:${pinId}`
  const pin = scene.locator(`button[data-pin-key="${pinKey}"]`)
  const marker = scene.locator(`.freestyle-assembly-pin[data-pin-key="${pinKey}"]`)
  await expect(editor.locator('[data-board-art]')).toHaveAttribute('data-board-art', board, { timeout: 20000 })
  const saved = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  await view3D.click()
  await scene.getByText(/^Chọn chân trong 3D/).click()
  await pin.click()
  await expect(pin).toHaveAttribute('aria-pressed', 'true')
  await expect(marker).toBeVisible()

  await view2D.click()
  await expect(editor.getByRole('button', { name: toggleName })).toHaveAttribute('aria-pressed', 'true')
  await expect(editor.locator('[data-board-art] image')).toHaveCount(0)
  await expect(editor.locator(`[data-diagram-endpoint="${pinKey}"]`)).toHaveAttribute('aria-pressed', 'true')
  await expect(editor.locator('[data-board-pin-info]')).toHaveAttribute('data-board-pin-info', pinId)

  await view3D.click()
  await expect(pin).toHaveAttribute('aria-pressed', 'true')
  await expect(marker).toBeVisible()
  await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
  await expect(marker).toHaveCount(0)
  await expect(pin).toHaveAttribute('aria-pressed', 'true')
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(saved)
})

test('3D pin search accepts separate connector, position and signal terms', async ({ page }) => {
  await page.goto('/build/freestyle?board=stm32-nucleo')
  await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  const threeD = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  await threeD.locator('.freestyle-pin-list summary').filter({ hasText: 'Chọn chân trong 3D' }).click()
  await threeD.getByRole('searchbox', { name: 'Tìm chân 3D' }).fill('CN7 13 PA13')
  await expect(threeD.locator('button[data-pin-key="board:cn7-13"]')).toBeVisible()
})

for (const board of ['esp32-c6-devkitc-1', 'esp32-h2-devkitm-1']) test('J5 copper inspection follows the pointer and keyboard on both faces of ' + board, async ({ page }) => {
  await page.goto('/build/freestyle?board=' + board)
  const bench = page.locator('.freestyle-bench')
  await expect(bench.locator('[data-j5-live-geometry]')).toHaveAttribute('data-j5-live-geometry', 'ready', { timeout: 30000 })
  const first = bench.locator('[data-j5-copper="aux-j5-1"]')
  const second = bench.locator('[data-j5-copper="aux-j5-2"]')
  const info = bench.locator('[data-board-pin-info]')
  const saved = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  const before = await saved()
  expect(before).toBeTruthy()
  for (const face of ['top', 'bottom']) {
    await bench.getByLabel('Mặt tiếp xúc J5 2D', { exact: true }).focus()
    await bench.getByLabel('Mặt tiếp xúc J5 2D', { exact: true }).selectOption(face)
    await expect(second).toHaveAttribute('data-j5-face', face)
    await page.mouse.move(1, 1)
    await first.focus()
    await expect(info).toHaveAttribute('data-board-pin-info', 'aux-j5-1')
    await expect(info.locator('strong')).toContainText('J5.1')
    await expect(first).toHaveAttribute('aria-describedby', await info.locator('div[id]').getAttribute('id'))
    await second.scrollIntoViewIfNeeded()
    // Hit copper, not the centre of the drill.
    const point = await second.evaluate(path => {
      const b = path.getBBox()
      const p = new DOMPoint(b.x + b.width * 0.9, b.y + b.height / 2).matrixTransform(path.getScreenCTM())
      return { x: p.x, y: p.y, hitsCopper: document.elementFromPoint(p.x, p.y) === path }
    })
    expect(point.hitsCopper).toBe(true)
    await page.mouse.move(point.x, point.y)
    await expect(info).toHaveAttribute('data-board-pin-info', 'aux-j5-2')
    await expect(info.locator('strong')).toContainText('J5.2')
    await expect(second).toHaveAttribute('aria-describedby', await info.locator('div[id]').getAttribute('id'))
    await expect(first).not.toHaveAttribute('aria-describedby')
    expect(await saved()).toBe(before)
  }
  await page.keyboard.press('Enter')
  await expect(info).toHaveAttribute('data-board-pin-info', 'aux-j5-1')
  await expect(bench.getByText(/^Đang nối từ/)).toBeVisible()
})

for (const width of [375, 1440]) test('2D inspection preview is readable without leaving the hovered part at ' + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 })
  await page.goto('/build/freestyle?board=seeed-xiao-esp32c3')
  const bench = page.locator('.freestyle-bench')
  const saved = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  await expect.poll(saved).not.toBeNull()
  const before = await saved()
  const pin = bench.locator('svg [data-diagram-endpoint="board:j2-1"]')
  const preview = bench.locator('[data-board-inspection-preview]')
  await pin.hover()
  await expect(preview).toHaveAttribute('data-board-inspection-preview', 'board:j2-1')
  await expect(preview).toBeInViewport({ ratio: 1 })
  await expect(preview).toContainText('GPIO2')
  await expect(preview.locator('[data-board-preview-copy]')).toHaveAttribute('aria-hidden', 'true')
  await expect(bench.locator('[data-board-pin-info]')).toHaveAttribute('data-board-pin-info', 'j2-1')
  const feature = bench.locator('[data-board-feature-2d="cad-usb0"]').first()
  await feature.hover()
  await expect(preview).toHaveAttribute('data-board-inspection-preview', 'cad-usb0')
  await expect(preview).toContainText('USB0')
  await expect(preview).toBeInViewport({ ratio: 1 })
  expect(await preview.evaluate(el => getComputedStyle(el).pointerEvents)).toBe('none')
  await page.mouse.move(1, 1)
  await expect(preview).toHaveCount(0)
  await feature.focus()
  await expect(preview).toHaveAttribute('data-board-inspection-preview', 'cad-usb0')
  await expect(preview).toBeInViewport({ ratio: 1 })
  await feature.press('Escape')
  await expect(preview).toHaveCount(0)
  await expect(bench.locator('[data-board-feature-info]')).toHaveAttribute('data-board-feature-info', 'cad-usb0')
  expect(await saved()).toBe(before)
})

test.describe('2D selected component information', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 900 } })
  test('touch keeps the selected component summary visible without starting a wire', async ({ page }, testInfo) => {
    await page.goto('/build/freestyle?board=seeed-xiao-esp32c3')
    const bench = page.locator('.freestyle-bench')
    const saved = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
    await expect.poll(saved).not.toBeNull()
    const before = await saved()
    await bench.locator('[data-board-feature-2d="cad-usb0"]').first().tap()
    await expect(bench.locator('[data-board-feature-info]')).toHaveAttribute('data-board-feature-info', 'cad-usb0')
    const preview = bench.locator('[data-board-inspection-preview]')
    await expect(preview).toHaveAttribute('data-board-inspection-preview', 'cad-usb0')
    await expect(preview).toBeInViewport({ ratio: 1 })
    await bench.getByRole('button', { name: 'Vừa khung 2D', exact: true }).tap()
    await expect(preview).toHaveAttribute('data-board-inspection-preview', 'cad-usb0')
    await expect(preview).toBeInViewport({ ratio: 1 })
    await testInfo.attach('selected-component-summary', { body: await page.screenshot(), contentType: 'image/png' })
    expect(await saved()).toBe(before)
    const dismiss = preview.getByRole('button', { name: 'Ẩn phần xem nhanh', exact: true })
    await expect(dismiss).toBeInViewport({ ratio: 1 })
    await dismiss.tap()
    await expect(preview).toHaveCount(0)
    await expect(bench.locator('[data-board-feature-info]')).toHaveAttribute('data-board-feature-info', 'cad-usb0')
    expect(await saved()).toBe(before)
    await bench.locator('[data-board-feature-2d="cad-usb0"]').first().tap()
    await expect(preview).toHaveAttribute('data-board-inspection-preview', 'cad-usb0')
    await bench.getByRole('button', { name: 'Đóng thông tin trên board', exact: true }).click()
    await expect(preview).toHaveCount(0)
  })
})

test('pin preview explains the wire action without starting a wire on hover', async ({ page }) => {
  await page.goto('/build/freestyle?board=seeed-xiao-esp32c3')
  const bench = page.locator('.freestyle-bench')
  const saved = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  await expect.poll(saved).not.toBeNull()
  const before = await saved()
  const pin = bench.locator('svg [data-diagram-endpoint="board:j2-1"]')
  await pin.hover()
  const preview = bench.locator('[data-board-inspection-preview="board:j2-1"]')
  await expect(preview).toContainText('nối dây')
  await expect(bench.getByText(/^Đang nối từ/)).toHaveCount(0)
  expect(await saved()).toBe(before)
  await pin.click()
  await expect(bench.getByText(/^Đang nối từ/)).toBeVisible()
  await preview.getByRole('button', { name: 'Ẩn phần xem nhanh', exact: true }).click()
  await expect(preview).toHaveCount(0)
  await expect(bench.getByText(/^Đang nối từ/)).toBeVisible()
  await bench.locator('svg [data-diagram-endpoint="board:j1-6"]').click()
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1')).doc.wires)).toMatchObject([{
    from: { partId: 'board', pinId: 'j2-1' }, to: { partId: 'board', pinId: 'j1-6' },
  }])
})

test('2D feature hover restores the chosen component after leaving the temporary preview', async ({ page }) => {
  await page.goto('/build/freestyle?board=seeed-xiao-esp32c3')
  const bench = page.locator('.freestyle-bench')
  await bench.getByText('Tra cứu linh kiện trên board', { exact: true }).click()
  const picker = bench.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD trong 2D', exact: true })
  await picker.selectOption('cad-usb0')
  const info = bench.locator('[data-board-feature-info]')
  const preview = bench.locator('[data-board-inspection-preview]')
  await bench.locator('[data-board-feature-2d="cad-boot0"]').first().hover()
  await expect(info).toHaveAttribute('data-board-feature-info', 'cad-boot0')
  await page.mouse.move(1, 1)
  await expect(info).toHaveAttribute('data-board-feature-info', 'cad-usb0')
  await expect(preview).toHaveAttribute('data-board-inspection-preview', 'cad-usb0')
  await expect(picker).toHaveValue('cad-usb0')
})

test('selected component survives 2D and 3D switching without leaking the 2D summary', async ({ page }) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width: 375, height: 900 })
  await page.goto('/build/freestyle?board=seeed-xiao-esp32c3')
  const bench = page.locator('.freestyle-bench')
  const saved = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  await expect.poll(saved).not.toBeNull()
  const before = await saved()
  await bench.locator('[data-board-feature-2d="cad-usb0"]').first().press('Enter')
  await expect(bench.locator('[data-board-inspection-preview]')).toHaveAttribute('data-board-inspection-preview', 'cad-usb0')
  await bench.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  const scene = bench.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  await expect(scene.locator('canvas')).toBeVisible()
  await expect(scene.locator('[data-selected-feature-actions]')).toHaveAttribute('data-selected-feature-actions', 'cad-usb0')
  await expect(bench.locator('[data-board-inspection-preview]')).toBeHidden()
  await bench.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).click()
  await expect(bench.locator('[data-board-inspection-preview]')).toHaveAttribute('data-board-inspection-preview', 'cad-usb0')
  await expect(bench.locator('[data-board-inspection-preview]')).toBeInViewport({ ratio: 1 })
  expect(await saved()).toBe(before)
})

test('an unresolved pin preview explains inspection-only status and never starts wiring', async ({ page }) => {
  await page.goto('/build/freestyle?board=stm32-blue-pill-f103')
  const bench = page.locator('.freestyle-bench')
  const saved = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  await expect.poll(saved).not.toBeNull()
  const pin = bench.locator('svg [data-diagram-endpoint="board:aux-j4-1"]')
  await pin.waitFor()
  const before = await saved()
  await pin.focus()
  const preview = bench.locator('[data-board-inspection-preview="board:aux-j4-1"]')
  await expect(preview.locator('small')).toContainText('Chân này chỉ để tra cứu.')
  await expect(preview).toContainText('tín hiệu chưa được xác minh')
  await pin.press('Enter')
  await expect(bench.getByText(/^Đang nối từ/)).toHaveCount(0)
  expect(await saved()).toBe(before)
})

test('Nano Every underside follows real pointer motion after keyboard focus', async ({ page }) => {
  await page.goto('/build/freestyle?board=arduino-nano-every')
  const bench = page.locator('.freestyle-bench')
  await expect(bench.locator('[data-nanoevery-r26-geometry]')).toHaveAttribute('data-nanoevery-r26-geometry', 'ready')
  await bench.getByRole('button', { name: 'Mặt dưới Nano Every', exact: true }).click()
  const plus = bench.locator('[data-nanoevery-r26-pad="aux-usb-d-plus"]')
  const minus = bench.locator('[data-nanoevery-r26-pad="aux-usb-d-minus"]')
  const info = bench.locator('[data-board-pin-info]')
  await plus.focus()
  await expect(info).toHaveAttribute('data-board-pin-info', 'aux-usb-d-plus')
  await minus.hover()
  await expect(info).toHaveAttribute('data-board-pin-info', 'aux-usb-d-minus')
  await page.keyboard.press('Enter')
  await expect(plus).toHaveAttribute('aria-pressed', 'true')
  await expect(info).toHaveAttribute('data-board-pin-info', 'aux-usb-d-plus')
  await minus.click()
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1')).doc.wires)).toMatchObject([{
    from: { partId: 'board', pinId: 'aux-usb-d-plus' }, to: { partId: 'board', pinId: 'aux-usb-d-minus' },
  }])
})

for (const view of ['2D', '3D']) test(`pin list hover in ${view} previews without changing wire identity`, async ({ page }) => {
  await page.goto('/build/freestyle?board=esp32-devkit&part=led')
  const bench = page.locator('.freestyle-bench')
  if (view === '3D') await bench.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  const scope = bench.getByRole('region', { name: view === '3D' ? 'Lắp mạch 3D' : 'Lắp mạch trên breadboard', exact: true })
  await scope.getByText(view === '2D' ? /^Nối bằng danh sách chân/ : /^Chọn chân trong 3D/).click()
  const find = scope.getByRole('searchbox', { name: 'Tìm chân ' + view })
  const pin = key => scope.locator(`button[${view === '2D' ? 'data-breadboard-control-endpoint' : 'data-pin-key'}="${key}"]`)
  const status = scope.getByRole('status', { name: 'Thông tin chân linh kiện rời', exact: true })
  const draft = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  await pin('board:right-2').hover()
  await expect(scope.locator('.freestyle-inspection-info strong').first()).toContainText('GND · J2.2')
  await find.fill('led1')
  const anode = pin('led1:anode')
  const cathode = pin('led1:cathode')
  await anode.focus()
  await expect(status).toContainText('Anode')
  const before = await draft()
  await cathode.hover()
  await expect(status).toContainText('Cathode')
  await expect(anode).toBeFocused()
  await expect(cathode).toHaveAttribute('aria-pressed','false')
  await find.hover()
  await expect(status).toContainText('Anode')
  await cathode.hover()
  await page.keyboard.press('Enter')
  await expect(anode).toHaveAttribute('aria-pressed', 'true')
  await expect(status).toContainText('Anode')
  expect(await draft()).toBe(before)
  if (view === '3D') {
    await scope.getByText(/^Tra cứu linh kiện rời/).click()
    const part = scope.getByRole('group', { name: 'Linh kiện rời trong 3D' }).getByRole('button', { name: /led1/ })
    await part.hover()
    await expect(scope.locator('.freestyle-pin-list [data-loose-part-info="led1"]')).toContainText('LED')
    await expect(anode).toHaveAttribute('aria-pressed','true')
    await find.hover()
    await expect(scope.locator('.freestyle-pin-list [data-loose-part-info="led1"]')).toHaveCount(0)
  }
  expect(await draft()).toBe(before)
})

test('loose LED pin inspection names the exact terminal in both views and during wiring', async ({ page }) => {
  await page.goto('/build/freestyle?board=esp32-devkit&part=led')
  const bench = page.locator('.freestyle-bench')
  const editor = bench.getByRole('region', { name: 'Lắp mạch trên breadboard', exact: true })
  const status = view => view.getByRole('status', { name: 'Thông tin chân linh kiện rời', exact: true })
  const pin2D = key => editor.locator(`[data-diagram-endpoint="${key}"]`)
  const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1')))
  await expect(pin2D('led1:anode')).toBeVisible({ timeout: 20000 })
  await pin2D('led1:anode').hover()
  await expect(status(editor)).toContainText('LED · led1 · Anode (+)')
  await pin2D('led1:cathode').focus()
  await expect(status(editor)).toContainText('LED · led1 · Cathode (−)')
  expect((await draft()).doc.wires).toEqual([])

  await bench.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  const scene = bench.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  await scene.getByText(/^Chọn chân trong 3D/).click()
  const search = scene.getByRole('searchbox', { name: 'Tìm chân 3D' })
  await search.fill('led cathode')
  const cathode = scene.locator('button[data-pin-key="led1:cathode"]')
  await cathode.focus()
  await expect(status(scene)).toContainText('LED · led1 · Cathode (−)')
  await expect(cathode).toHaveAttribute('aria-pressed', 'false')
  await cathode.press('Space')
  await scene.getByRole('button', { name: 'Nối dây tại LED · led1 · Cathode (−)', exact: true }).click()
  await expect(bench.locator('.freestyle-notice')).toContainText('Đã chọn đầu dây')
  expect((await draft()).doc.wires).toEqual([])

  await bench.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).click()
  await expect(status(editor)).toContainText('LED · led1 · Cathode (−)')
  await pin2D('board:right-2').click()
  await expect.poll(async () => (await draft()).doc.wires).toMatchObject([{
    from: { kind: 'pin', partId: 'led1', pinId: 'cathode' },
    to: { kind: 'pin', partId: 'board', pinId: 'right-2' },
  }])
})

test('Tab through 3D pin previews preserves the confirmed wire endpoint', async ({ page }) => {
  await page.goto('/build/freestyle?board=esp32-devkit&part=led')
  const bench = page.locator('.freestyle-bench')
  await bench.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  const scene = bench.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  await scene.getByText(/^Chọn chân trong 3D/).click()
  await scene.getByRole('searchbox', { name: 'Tìm chân 3D' }).fill('led1')
  const anode = scene.locator('button[data-pin-key="led1:anode"]')
  const cathode = scene.locator('button[data-pin-key="led1:cathode"]')
  await anode.focus()
  await page.keyboard.press('Enter')
  await expect(anode).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Tab')
  await expect(cathode).toBeFocused()
  await expect(scene.getByRole('status', { name: 'Thông tin chân linh kiện rời' })).toContainText('Cathode (−)')
  const connect = scene.getByRole('button', { name: /^Nối dây tại / })
  for (let step = 0; step < 5 && !await connect.evaluate(button => button === document.activeElement); step++) {
    await page.keyboard.press('Tab')
  }
  await expect(connect).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(bench.locator('.freestyle-notice')).toContainText('Đã chọn đầu dây')

  await bench.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).click()
  await bench.locator('[data-diagram-endpoint="board:right-2"]').click()
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1')).doc.wires)).toMatchObject([{
    from: { kind: 'pin', partId: 'led1', pinId: 'anode' },
    to: { kind: 'pin', partId: 'board', pinId: 'right-2' },
  }])
})

for (const width of [375, 1440]) test(`3D keyboard wiring accepts exact grid and rail hole IDs without switching views at ${width}px`, async ({ page }) => {
  test.setTimeout(60000)
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 })
  await page.goto('/build/freestyle?board=esp32-devkit&part=led')
  const bench = page.locator('.freestyle-bench')
  await expect(bench.locator('[data-diagram-endpoint="bb1:22b"]')).toBeVisible({ timeout: 15000 })
  await bench.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).press('Enter')
  const scene = bench.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  await scene.getByText(/^Chọn chân trong 3D/).press('Enter')
  const search = scene.getByRole('searchbox', { name: 'Tìm chân 3D', exact: true })
  const connect = scene.getByRole('button', { name: /^Nối dây tại / })
  const choose = async (query, endpoint) => {
    await search.fill(query)
    const choice = scene.locator(`button[data-pin-key="${endpoint}"]`)
    await expect(choice).toHaveCount(1, { timeout: 5000 })
    await search.press('Tab')
    await expect(choice).toBeFocused()
    await choice.press('Enter')
    await expect(choice).toHaveAttribute('aria-pressed', 'true')
  }
  const readDraft = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  await choose('right-2', 'board:right-2')
  await connect.press('Enter')
  const beforeHole = await readDraft()
  await search.fill('99b')
  await expect(scene.getByText('Không tìm thấy chân phù hợp.', { exact: true })).toBeVisible()
  await expect(scene.getByText(/^Đang nối từ /)).toBeVisible()
  await choose('22b', 'bb1:22b')
  expect(await readDraft()).toBe(beforeHole)
  await expect(connect).toHaveAccessibleName('Nối dây tại Lỗ 22b')
  await connect.press('Enter')

  await choose('bb1:t+:2', 'bb1:T+:2')
  await expect(connect).toHaveAccessibleName('Nối dây tại Lỗ T+:2')
  await connect.press('Enter')
  await choose('led1:anode', 'led1:anode')
  await connect.press('Enter')
  const endpoints = [
    { from: { kind: 'pin', partId: 'board', pinId: 'right-2' }, to: { kind: 'hole', holeId: 'bb1:22b' } },
    { from: { kind: 'hole', holeId: 'bb1:T+:2' }, to: { kind: 'pin', partId: 'led1', pinId: 'anode' } },
  ]
  await expect.poll(async () => JSON.parse(await readDraft()).doc.wires).toMatchObject(endpoints)
  await bench.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).press('Enter')
  await expect(bench.locator('[data-diagram-wire]')).toHaveCount(2, { timeout: 15000 })
  const saved = JSON.parse(await readDraft()).doc.wires
  await page.goto('/build/freestyle?resume=1')
  await expect(bench.locator('[data-diagram-wire]')).toHaveCount(2, { timeout: 15000 })
  expect(JSON.parse(await readDraft()).doc.wires).toEqual(saved)
})

for(const width of [375,1440]) test(`physical ESP32 terminals select and wire across2D/3D and reload at${width}`,async({page})=>{
  test.setTimeout(90000)
  await page.setViewportSize({width,height:width===375?812:900})
  await page.goto('/build/freestyle?board=esp32-devkit')
  await expect(page.getByRole('tab',{name:/Chọn board/})).toBeVisible({timeout:15000})
  if (!await page.getByRole('radio',{name:/ESP32 DevKit V1/}).isVisible()) await page.getByRole('button',{name:'Mở bảng thao tác',exact:true}).click()
  await page.getByRole('radio',{name:/ESP32 DevKit V1/}).click()
  if(width===375)await expect(page.locator('.freestyle-stage')).toBeFocused()
  const profile=await page.evaluate(async()=> (await import('/src/lib/boardCircuitPins.ts')).getBenchBoardProfile('esp32-devkit'))
  const signal=profile.pins.find(pin=>pin.gpio===23),ground=profile.pins.find(pin=>pin.role==='ground')
  const pins=page.locator('.diagram-board-pin-hit-target')
  await expect(pins).toHaveCount(30)
  const key='board:'+signal.id
  await page.locator(`[data-diagram-endpoint="${key}"]`).focus()
  await expect(page.locator('[data-board-pin-info]')).toContainText(signal.label)
  await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click()
  await page.locator('.freestyle-pin-list summary').click()
  const picker=page.getByRole('group',{name:'Tất cả chân trong 3D',exact:true})
  await expect(picker.getByRole('button')).toHaveCount(30)
  await picker.locator(`[data-pin-key="${key}"]`).click()
  await expect(picker.locator(`[data-pin-key="${key}"]`)).toHaveAttribute('aria-pressed','true')
  await page.getByRole('button',{name:/^Nối dây tại/}).click()
  const groundButton = picker.locator(`[data-pin-key="board:${ground.id}"]`)
  await groundButton.click()
  await expect(groundButton).toHaveAttribute('aria-pressed','true')
  await page.getByRole('button',{name:/^Nối dây tại/}).click()
  await expect(page.locator('.freestyle-notice')).toContainText('Đã nối')
  await page.getByRole('button',{name:'Lắp mạch 2D',exact:true}).click()
  await expect(page.locator('[data-diagram-wire]')).toHaveCount(1)
  const raw=await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))
  const saved=JSON.parse(raw)
  expect(saved.doc.wires[0].from).toEqual({kind:'pin',partId:'board',pinId:signal.id})
  expect(saved.doc.wires[0].to).toEqual({kind:'pin',partId:'board',pinId:ground.id})
  await page.goto('/build/freestyle?resume=1')
  await expect(page.locator('[data-board-art]')).toHaveAttribute('data-board-art','esp32-devkit',{timeout:15000})
  await expect(page.locator('[data-diagram-wire]')).toHaveCount(1)
  const restoredWires = await page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1')).doc.wires)
  expect(restoredWires).toEqual(saved.doc.wires)
  await page.screenshot({path:`.tmp/full-pin-${width}.png`})
})

test('all28board choices retain exact identity and fixed firmware scope stays explicit',async({page})=>{
  await page.goto('/build/freestyle?board=esp32-devkit')
  await expect(page.locator('[data-board-art]')).toHaveAttribute('data-board-art','esp32-devkit')
  const boards=await page.evaluate(async()=> (await import('/src/lib/boardCircuitPins.ts')).benchBoardProfiles.map(board=>({id:board.id,pads:board.pins.length})))
  const options=page.getByRole('radio')
  const open=page.getByRole('button',{name:'Mở bảng thao tác',exact:true})
  if(await open.isVisible())await open.click()
  await expect(options).toHaveCount(28)
  await page.goto('/build/freestyle?board=stm32-nucleo')
  await expect(page.locator('[data-board-art]')).toHaveAttribute('data-board-art','stm32-nucleo')
  await expect(page.locator('.freestyle-stage')).toContainText(/A7/)
  await expect(page.locator('.freestyle-work-actions').getByRole('button',{name:'▶ Chạy',exact:true})).toBeDisabled()
  const profile=boards.find(board=>board.id==='stm32-nucleo')
  expect(await page.locator('.diagram-board-pin-hit-target').count()).toBeLessThanOrEqual(profile.pads)
})

test('a pending wire can use pin search in either view and finish in the other', async ({ page }) => {
  test.setTimeout(90000)
  const button = name => page.getByRole('button', { name, exact: true })
  await page.goto('/build/freestyle?board=esp32-devkit')
  await page.getByRole('tab', { name: /Thêm linh kiện/ }).click()
  await button('Thêm breadboard').click()
  await button('Thêm Điện trở 220 Ω').click()
  await button('Vừa khung 2D').click()
  const diagram = page.locator('.breadboard-diagram-svg')
  const svgPin = id => diagram.locator(`[data-circuit-endpoint="${id}"]`)
  const wires = diagram.locator('[data-diagram-wire]')
  const readWires = () => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1')).doc.wires)

  await page.getByText('Nối bằng danh sách chân', { exact: true }).click()
  await page.getByRole('searchbox', { name: 'Tìm chân 2D' }).fill('right-15')
  await page.locator('button[data-breadboard-control-endpoint="board:right-15"]').click()
  await expect(svgPin('board:right-15')).toHaveAttribute('aria-pressed', 'true')
  await button('Lắp mạch 3D').click()
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  await scene.getByText('Hình tham khảo', { exact: true }).waitFor({ timeout: 45000 })
  await scene.getByText(/^Chọn chân trong 3D \(/).click()
  const connectIn3D = async id => {
    await scene.getByRole('searchbox', { name: 'Tìm chân 3D' }).fill(id)
    await scene.locator(`button[data-pin-key="${id}"]`).click()
    await scene.getByRole('button', { name: /^Nối dây tại / }).click()
  }
  await connectIn3D('resistor1:a')
  const firstWire = { from: { partId: 'board', pinId: 'right-15' }, to: { partId: 'resistor1', pinId: 'a' } }
  await expect.poll(readWires).toMatchObject([firstWire])

  await connectIn3D('resistor1:b')
  await expect(page.locator('.freestyle-notice')).toContainText('Đã chọn đầu dây')
  await button('Lắp mạch 2D').click()
  await svgPin('board:left-2').click()
  await expect(wires).toHaveCount(2)
  const savedWires = await readWires()
  expect(savedWires).toMatchObject([firstWire, {
    from: { partId: 'resistor1', pinId: 'b' }, to: { partId: 'board', pinId: 'left-2' },
  }])
  await page.goto('/build/freestyle?resume=1')
  await expect(diagram.locator('[data-board-art]')).toHaveAttribute('data-board-art', 'esp32-devkit', { timeout: 20000 })
  await expect(wires).toHaveCount(2)
  expect(await readWires()).toEqual(savedWires)
})

test('a rejected 2D destination keeps the source when wiring continues in 3D', async ({ page }) => {
  await page.goto('/build/freestyle?board=esp32-devkit&part=led')
  const bench = page.locator('.freestyle-bench')
  const pin = key => bench.locator(`[data-diagram-endpoint="${key}"]`)
  const readWires = () => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1')).doc.wires)
  await bench.getByText('Lưới lỗ chi tiết', { exact: true }).click()
  const occupied = bench.locator('button[data-hole-id="bb1:1a"]')
  await pin('board:right-2').click()
  await occupied.click()
  await expect.poll(async () => (await readWires()).length).toBe(1)
  await pin('led1:anode').click()
  await occupied.click()
  await expect(bench.locator('.breadboard-editor-notice')).toContainText('đã được dùng làm đầu dây')
  expect(await readWires()).toHaveLength(1)

  await bench.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  const scene = bench.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  await scene.getByText(/^Chọn chân trong 3D/).click()
  await expect(scene.getByText('Đang nối từ LED · led1 · Anode (+)', { exact: true })).toBeVisible()
  await scene.locator('button[data-pin-key="board:right-15"]').click()
  await scene.getByRole('button', { name: /^Nối dây tại / }).click()
  await expect.poll(async () => (await readWires()).at(-1)).toMatchObject({
    from: { partId: 'led1', pinId: 'anode' }, to: { partId: 'board', pinId: 'right-15' },
  })
})

test('Escape in the 3D pin picker cancels the wire before selecting another source', async ({ page }) => {
  await page.goto('/build/freestyle?board=esp32-devkit&part=led')
  const bench = page.locator('.freestyle-bench')
  await bench.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  const scene = bench.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  await scene.getByText(/^Chọn chân trong 3D/).click()
  const search = scene.getByRole('searchbox', { name: 'Tìm chân 3D' })
  const connect = async key => {
    await search.fill(key)
    await scene.locator(`button[data-pin-key="${key}"]`).click()
    await scene.getByRole('button', { name: /^Nối dây tại / }).click()
  }
  const readWires = () => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1')).doc.wires)
  await connect('led1:anode')
  await expect(bench.locator('.freestyle-notice')).toContainText('Đã chọn đầu dây')
  await search.press('Escape')
  await connect('led1:cathode')
  expect(await readWires()).toEqual([])
  await connect('board:right-2')
  await expect.poll(readWires).toMatchObject([{
    from: { partId: 'led1', pinId: 'cathode' }, to: { partId: 'board', pinId: 'right-2' },
  }])
})

test.describe('pending wire on touch', () => {
  test.use({ hasTouch: true, viewport: { width: 375, height: 812 } })

  test('cancelling a pending wire works in both views and leaves the draft intact', async ({ page }) => {
    await page.goto('/build/freestyle?board=esp32-devkit&part=led')
    const bench = page.locator('.freestyle-bench')
    const editor = bench.getByRole('region', { name: 'Lắp mạch trên breadboard', exact: true })
    const anode = editor.locator('[data-diagram-endpoint="led1:anode"]')
    await expect(anode).toBeVisible()
    const raw = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
    await anode.tap()
    await bench.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).tap()
    const scene = bench.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    await expect(scene.getByText('Đang nối từ LED · led1 · Anode (+)', { exact: true })).toBeVisible()
    const cancel3D = scene.getByRole('button', { name: 'Hủy nối dây', exact: true })
    await cancel3D.tap()
    await expect(cancel3D).toHaveCount(0)
    await bench.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).tap()
    const cancel2D = editor.getByRole('button', { name: 'Hủy nối dây', exact: true })
    await expect(cancel2D).toHaveCount(0)
    await anode.tap()
    await expect(cancel2D).toBeVisible()
    await cancel2D.tap()
    await expect(cancel2D).toHaveCount(0)
    expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
  })
})

test.describe('repeat 3D wire endpoint', () => {
  test.use({ hasTouch: true })

  for (const width of [375, 1440]) test(`activating the same 3D endpoint twice cancels without a wire at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 })
    await page.goto('/build/freestyle?board=esp32-devkit&part=led')
    const activate = item => width === 375 ? item.tap() : item.click()
    const bench = page.locator('.freestyle-bench')
    const draft = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
    await activate(bench.getByRole('button', { name: 'Lắp mạch 3D', exact: true }))
    const scene = bench.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    await activate(scene.getByText(/^Chọn chân trong 3D/))
    await expect(scene.locator('button[data-pin-key="board:right-2"]')).toBeVisible({ timeout: 20000 })
    await expect(scene.locator('button[data-pin-key="led1:anode"]')).toBeVisible({ timeout: 20000 })
    await expect.poll(draft).not.toBeNull()
    const raw = await draft()
    const wire = scene.getByRole('button', { name: /^Nối dây tại / })
    const cancel = scene.getByRole('button', { name: 'Hủy nối dây', exact: true })
    const select = async key => {
      await scene.getByRole('searchbox', { name: 'Tìm chân 3D' }).fill(key)
      await activate(scene.locator(`button[data-pin-key="${key}"]`))
    }

    for (const key of ['led1:anode', 'board:right-2']) {
      await select(key)
      await activate(wire)
      await expect(cancel).toBeVisible()
      await activate(wire)
      await expect(cancel).toHaveCount(0)
      expect(await draft()).toBe(raw)
    }
    await select('led1:cathode')
    await activate(wire)
    await select('board:right-2')
    await activate(wire)
    await expect.poll(async () => JSON.parse(await draft()).doc.wires).toMatchObject([{
      from: { partId: 'led1', pinId: 'cathode' }, to: { partId: 'board', pinId: 'right-2' },
    }])
  })
})

test.describe('editing committed wire endpoints', () => {
  test.use({ hasTouch: true })

  for (const width of [375, 1440]) test(`editing a wire rejects its stationary endpoint at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 })
    await page.goto('/build/freestyle?board=esp32-devkit&part=led')
    const activate = item => width === 375 ? item.tap() : item.click()
    const bench = page.locator('.freestyle-bench')
    const editor = bench.getByRole('region', { name: 'Lắp mạch trên breadboard', exact: true })
    const pin = key => editor.locator(`[data-diagram-endpoint="${key}"]`)
    const draft = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
    const wires = async () => JSON.parse(await draft()).doc.wires
    await expect(pin('led1:anode')).toBeVisible({ timeout: 20000 })
    await activate(pin('led1:anode'))
    await activate(pin('board:right-2'))
    await expect.poll(async () => (await wires()).length).toBe(1)
    const original = await wires()
    const selected = editor.getByRole('region', { name: 'Chỉnh dây w1', exact: true })

    const rejectThenChoose = async (button, rejectedKey, validKey, expected) => {
      const raw = await draft()
      await activate(button)
      await activate(pin(rejectedKey))
      expect(await draft()).toBe(raw)
      await expect(editor.locator('.breadboard-editor-notice')).toContainText('Hai đầu dây cần cắm vào hai điểm khác nhau')
      await expect(button).toHaveAttribute('aria-pressed', 'true')
      await activate(pin(validKey))
      await expect.poll(wires).toMatchObject([expected])
      await expect(button).toHaveAttribute('aria-pressed', 'false')
    }

    await rejectThenChoose(selected.getByRole('button', { name: 'Chỉnh đầu dây w1', exact: true }),
      'board:right-2', 'led1:cathode', { from: { partId: 'led1', pinId: 'cathode' }, to: { partId: 'board', pinId: 'right-2' } })
    await rejectThenChoose(selected.getByRole('button', { name: 'Chỉnh cuối dây w1', exact: true }),
      'led1:cathode', 'board:left-2', { from: { partId: 'led1', pinId: 'cathode' }, to: { partId: 'board', pinId: 'left-2' } })

    const undo = bench.getByRole('button', { name: 'Hoàn tác dây', exact: true })
    await page.locator('.freestyle-extra-trigger').evaluateAll(menus => menus.forEach(menu => { menu.open = true }))
    await activate(undo)
    await expect.poll(wires).toMatchObject([{ from: { partId: 'led1', pinId: 'cathode' }, to: { partId: 'board', pinId: 'right-2' } }])
    await page.locator('.freestyle-extra-trigger').evaluateAll(menus => menus.forEach(menu => { menu.open = true }))
    await activate(undo)
    await expect.poll(wires).toEqual(original)
    await page.goto('/build/freestyle?resume=1')
    await expect(editor.locator('[data-diagram-wire="w1"]')).toBeVisible({ timeout: 20000 })
    expect(await wires()).toEqual(original)
  })

  test('editing a legacy ground wire distinguishes the same pad from another ground pad', async ({ page }) => {
    await page.goto('/build/freestyle')
    const fixture = await page.evaluate(async () => {
      const { defaultFreestyleWorkspace, parseFreestyleWorkspace } = await import('/src/lib/freestyle/freestyleCircuit.ts')
      const { freestylePresentation } = await import('/src/lib/freestyle/freestylePresentation.ts')
      const { withBoardPinProfile } = await import('/src/lib/boardCircuitPins.ts')
      const workspace = defaultFreestyleWorkspace('esp32-devkit')
      const presentation = freestylePresentation(workspace.boardId, workspace.pinMap, workspace.doc)
      workspace.doc = withBoardPinProfile(workspace.doc, workspace.boardId, presentation.pinAnchors)
      const wire = workspace.doc.wires.find(wire => wire.from.kind === 'pin' && wire.from.pinId === 'gnd')
      const groundPad = workspace.doc.parts.find(part => part.id === 'board')?.boardProfile?.aliases.gnd
      const raw = JSON.stringify(workspace)
      if (!wire || groundPad !== 'left-2' || !parseFreestyleWorkspace(raw)) throw Error('Missing legacy ground wire')
      localStorage.setItem('machmo-freestyle-v1', raw)
      return { raw, wireId: wire.id, groundPad }
    })
    await page.goto('/build/freestyle?resume=1')
    const editor = page.getByRole('region', { name: 'Lắp mạch trên breadboard', exact: true })
    const wire = editor.locator(`[data-diagram-wire="${fixture.wireId}"]`)
    await expect(wire).toBeVisible({ timeout: 20000 })
    await wire.press('Enter')
    await editor.getByRole('button', { name: `Chỉnh cuối dây ${fixture.wireId}`, exact: true }).click()
    await editor.locator(`[data-diagram-endpoint="board:${fixture.groundPad}"]`).click()
    const draft = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
    expect(await draft()).toBe(fixture.raw)
    await expect(editor.locator('.breadboard-editor-notice')).toContainText('Hai đầu dây cần cắm vào hai điểm khác nhau')
    await editor.locator('[data-diagram-endpoint="board:right-2"]').click()
    await expect.poll(async () => JSON.parse(await draft()).doc.wires.find(wire => wire.id === fixture.wireId)).toMatchObject({
      from: { partId: 'board', pinId: 'gnd' }, to: { partId: 'board', pinId: 'right-2' },
    })
  })
})

test.describe('moving a wired part from 3D', () => {
  test.use({ hasTouch: true })

  for (const width of [375, 1440]) test(`a wired LED moves directly onto a free 3D breadboard hole at ${width}px`, async ({ page, baseURL }) => {
    test.setTimeout(90000)
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 })
    await page.route('**/*', route => new URL(route.request().url()).origin === new URL(baseURL).origin ? route.fallback() : route.abort())
    await page.route(/\/src\/components\/builder\/AssemblyScene\.ts(?:\?.*)?$/, async route => {
      const response = await route.fetch()
      await route.fulfill({ contentType: 'text/javascript', body: `${await response.text()}\nconst beforeMoveAudit = AssemblyScene.prototype.setPreset; AssemblyScene.prototype.setPreset = function(...args) { window.__benchMoveScene = this; return beforeMoveAudit.apply(this, args) };` })
    })
    await page.goto('/build/freestyle?board=esp32-devkit&part=led')
    const bench = page.locator('.freestyle-bench')
    const button = name => bench.getByRole('button', { name, exact: true })
    const editor = bench.getByRole('region', { name: 'Lắp mạch trên breadboard', exact: true })
    for (const key of ['board:right-2', 'led1:cathode', 'board:right-15', 'bb1:6c']) {
      await editor.locator(`[data-diagram-endpoint="${key}"]`).click()
    }
    const draft = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
    const doc = async () => JSON.parse(await draft()).doc
    const ledMount = source => source.parts.find(part => part.id === 'led1').mount
    await expect.poll(async () => (await doc()).wires.length).toBe(2)
    const initialDraft = await draft()
    const original = await doc()
    await button('Lắp mạch 3D').click()
    const scene = bench.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo', { timeout: 20000 })
    await scene.getByText(/^Tra cứu linh kiện rời/).click()
    await scene.getByRole('button', { name: 'LED · led1', exact: true }).click()
    const move = scene.getByRole('button', { name: 'Di chuyển trong 3D', exact: true })
    await move.click()
    const cancel = scene.getByRole('button', { name: 'Hủy di chuyển', exact: true })
    await expect(cancel).toBeVisible()
    const holePicker = scene.getByText('Chọn lỗ để đặt linh kiện', { exact: true })
    await expect(holePicker).toBeFocused()
    const pickHoleFromList = async label => {
      const search = scene.getByRole('searchbox', { name: 'Tìm lỗ trên breadboard' })
      if (!await search.isVisible()) await holePicker.press('Enter')
      await search.fill(label)
      await scene.getByRole('button', { name: `Lỗ ${label}`, exact: true }).press('Enter')
    }
    await pickHoleFromList('6c')
    await expect(bench.locator('.freestyle-notice')).toContainText('đã có đầu dây')
    expect(await draft()).toBe(initialDraft)
    const canvas = scene.locator('canvas')
    await canvas.scrollIntoViewIfNeeded()
    const target = await page.evaluate(async () => {
      const { assemblyHolePoint } = await import('/src/lib/assemblyLayout.ts')
      const model = window.__benchMoveScene
      const point = model.project(assemblyHolePoint('bb1:9c', model.plan.grid).map(mm => mm / 1000))
      const rect = model.canvas.getBoundingClientRect()
      const x = rect.left + point.x, y = rect.top + point.y
      return { x, y, reachable: point.visible && document.elementFromPoint(x, y) === model.canvas }
    })
    expect(target.reachable).toBe(true)
    if (width === 375) await page.touchscreen.tap(target.x, target.y)
    else await page.mouse.click(target.x, target.y)
    await expect.poll(async () => ledMount(await doc())).toMatchObject({ col: 9, row: 2 })
    expect((await doc()).wires).toEqual(original.wires)
    await expect(cancel).toHaveCount(0)

    await move.click()
    await holePicker.press('Escape')
    await expect(cancel).toHaveCount(0)
    await move.click()
    await button('Lắp mạch 2D').click()
    await expect(button('Hủy di chuyển')).toHaveCount(0)
    expect(ledMount(await doc())).toMatchObject({ col: 9, row: 2 })
    await page.goto('/build/freestyle?resume=1')
    await expect(editor.locator('[data-diagram-wire]')).toHaveCount(2, { timeout: 20000 })
    expect((await doc()).wires).toEqual(original.wires)
    expect(ledMount(await doc())).toMatchObject({ col: 9, row: 2 })
  })

  for (const width of [375, 1440]) test(`Move opens the breadboard before placing a wired part at ${width}px`, async ({ page }) => {
    test.setTimeout(90000)
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 })
    await page.goto('/build/freestyle?board=esp32-devkit&part=led')
    const activate = item => width === 375 ? item.tap() : item.click()
    const bench = page.locator('.freestyle-bench')
    const button = name => bench.getByRole('button', { name, exact: true })
    const editor = bench.getByRole('region', { name: 'Lắp mạch trên breadboard', exact: true })
    const point = key => editor.locator(`[data-diagram-endpoint="${key}"]`)
    const draft = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
    const doc = async () => JSON.parse(await draft()).doc
    const ledMount = source => source.parts.find(part => part.id === 'led1').mount
    const openSelectedPart = async () => {
      if (await button('Di chuyển').isVisible()) return
      const reopen = bench.getByRole('button', { name: /^Xem linh kiện LED/ })
      if (await reopen.isVisible()) await activate(reopen)
      else {
        await activate(button('Mở bảng thao tác'))
        await activate(bench.getByRole('tab', { name: /Thêm linh kiện/ }))
      }
    }

    await expect(point('led1:cathode')).toBeVisible({ timeout: 20000 })
    await activate(point('board:right-2'))
    await activate(point('led1:cathode'))
    await activate(point('board:right-15'))
    await activate(point('bb1:6c'))
    await expect.poll(async () => (await doc()).wires.length).toBe(2)
    const original = await doc()
    const raw = await draft()

    await activate(button('Lắp mạch 3D'))
    const scene = bench.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    await activate(scene.getByText(/^Tra cứu linh kiện rời/))
    await activate(scene.getByRole('button', { name: 'LED · led1', exact: true }))
    await openSelectedPart()
    await activate(button('Di chuyển'))

    await expect(bench).toHaveAttribute('data-view', 'breadboard')
    await expect(editor).toBeVisible()
    await expect(button('Hủy di chuyển')).toBeVisible()
    if (width === 375) await expect(bench.locator('.freestyle-stage')).toBeFocused()
    await activate(point('bb1:6c'))
    await expect(editor.locator('.breadboard-editor-notice')).toContainText('đã có đầu dây')
    expect(await draft()).toBe(raw)
    await expect(button('Hủy di chuyển')).toBeVisible()

    await activate(point('bb1:9c'))
    await expect.poll(async () => ledMount(await doc())).toMatchObject({ kind: 'breadboard', col: 9, row: 2 })
    expect((await doc()).wires).toEqual(original.wires)
    await expect(button('Hủy di chuyển')).toHaveCount(0)

    const placed = await draft()
    await openSelectedPart()
    await activate(button('Di chuyển'))
    await expect(button('Hủy di chuyển')).toBeVisible()
    await activate(button('Lắp mạch 3D'))
    await expect(bench.locator('.freestyle-notice')).toContainText('Đã hủy di chuyển')
    await activate(button('Lắp mạch 2D'))
    await expect(button('Hủy di chuyển')).toHaveCount(0)
    expect(await draft()).toBe(placed)

    await bench.press('Control+z')
    await expect.poll(async () => ledMount(await doc())).toEqual(ledMount(original))
    await bench.press('Control+Shift+z')
    await expect.poll(async () => ledMount(await doc())).toMatchObject({ col: 9, row: 2 })
    await page.goto('/build/freestyle?resume=1')
    await expect(editor.locator('[data-diagram-wire]')).toHaveCount(2, { timeout: 20000 })
    expect((await doc()).wires).toEqual(original.wires)
    expect(ledMount(await doc())).toMatchObject({ col: 9, row: 2 })
  })
})

test('Arrow keys move two wired resistors together through their old holes', async ({ page }) => {
  test.setTimeout(90000)
  await page.goto('/build/freestyle')
  const fixture = await page.evaluate(async () => {
    const circuit = await import('/src/lib/freestyle/freestyleCircuit.ts')
    const workspace = circuit.workspaceWithFreestyleBoard(circuit.blankFreestyleWorkspace(), 'esp32-devkit')
    const first = circuit.placePart(circuit.createEmptyFreestyleDoc(), 'resistor', { col: 12, row: 2 })
    const reversed = circuit.rotatePart(first.doc, first.partId)
    const second = circuit.placePart(reversed.doc, 'resistor', { col: 9, row: 2 })
    const blocker = circuit.placePart(second.doc, 'resistor', { col: 15, row: 2 })
    const wire = (partId, pinId) => ({ kind: 'pin', partId, pinId })
    workspace.doc = circuit.addFreestyleWire(blocker.doc, wire(first.partId, 'b'), wire(second.partId, 'a'))
    workspace.doc = circuit.addFreestyleWire(workspace.doc, wire(first.partId, 'b'), wire(second.partId, 'b'))
    const raw = JSON.stringify(workspace)
    if (!first.partId || !second.partId || !blocker.partId || !circuit.parseFreestyleWorkspace(raw)) throw Error('Invalid wired group fixture')
    localStorage.setItem('machmo-freestyle-v1', raw)
    return { first: first.partId, second: second.partId, wires: workspace.doc.wires }
  })
  await page.goto('/build/freestyle?resume=1')
  const bench = page.locator('.freestyle-bench')
  const editor = bench.getByRole('region', { name: 'Lắp mạch trên breadboard', exact: true })
  const part = id => editor.locator(`[data-diagram-part="${id}"] .diagram-part-body-control`)
  const first = part(fixture.first), second = part(fixture.second)
  const draft = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  const readDoc = async () => JSON.parse(await draft()).doc
  const columns = async () => (await readDoc()).parts.filter(part => part.type === 'resistor').map(part => part.mount.col)
  await expect(first).toBeVisible({ timeout: 20000 })
  await first.press('Enter')
  await second.press('Shift+Enter')
  await expect(first).toHaveAttribute('aria-pressed', 'true')
  await expect(second).toHaveAttribute('aria-pressed', 'true')
  await second.press('ArrowRight')
  await expect.poll(columns).toEqual([13, 10, 15])
  expect((await readDoc()).wires).toEqual(fixture.wires)

  const saved = await draft()
  await second.press('ArrowRight')
  await expect(editor.locator('.breadboard-editor-notice')).toContainText('Lỗ bb1:15c đã có chân linh kiện khác')
  expect(await draft()).toBe(saved)
  await bench.press('Control+z')
  await expect.poll(columns).toEqual([12, 9, 15])
  await bench.press('Control+Shift+z')
  await expect.poll(columns).toEqual([13, 10, 15])
  await page.goto('/build/freestyle?resume=1')
  await expect(editor.locator('[data-diagram-wire="w2"]')).toBeVisible({ timeout: 20000 })
  await expect(editor.getByText(/^w1: không thể định tuyến dây vuông góc/)).toBeVisible()
  await editor.getByText('2 dây trong mạch', { exact: true }).click()
  await expect(editor.getByRole('button', { name: /^w1: resistor1.*resistor2/ })).toBeVisible()
  expect((await readDoc()).wires).toEqual(fixture.wires)
  expect(await columns()).toEqual([13, 10, 15])

  const beforeInspect = await draft()
  await editor.getByRole('button', { name: 'Xem dây w1', exact: true }).press('Enter', { timeout: 5000 })
  const wireDetails = editor.getByRole('region', { name: 'Chỉnh dây w1', exact: true })
  await expect(wireDetails).toBeFocused()
  await expect(wireDetails).toContainText(fixture.first)
  await expect(wireDetails).toContainText(fixture.second)
  expect(await draft()).toBe(beforeInspect)

  await wireDetails.getByRole('button', { name: 'Chỉnh cuối dây w1', exact: true }).click()
  await editor.locator('[data-diagram-endpoint="board:right-2"]').click()
  await expect.poll(async () => (await readDoc()).wires).toEqual([
    { ...fixture.wires[0], to: { kind: 'pin', partId: 'board', pinId: 'right-2' } },
    fixture.wires[1],
  ])
  await expect(editor.locator('[data-diagram-wire="w1"]')).toBeVisible()
  await expect(editor.getByText(/^w1: không thể định tuyến dây vuông góc/)).toHaveCount(0)
})

for (const view of ['3D', 'Sơ đồ (Schematic)']) test(`a part selection in ${view} replaces the 2D group for keyboard editing`, async ({ page }) => {
  test.setTimeout(90000)
  await page.goto('/build/freestyle')
  const fixture = await page.evaluate(async () => {
    const circuit = await import('/src/lib/freestyle/freestyleCircuit.ts')
    const workspace = circuit.workspaceWithFreestyleBoard(circuit.blankFreestyleWorkspace(), 'esp32-devkit')
    const first = circuit.placePart(circuit.createEmptyFreestyleDoc(), 'resistor', { col: 7, row: 2 })
    const second = circuit.placePart(first.doc, 'resistor', { col: 14, row: 2 })
    const led = circuit.placePart(second.doc, 'led', { col: 22, row: 6 })
    workspace.doc = circuit.addFreestyleWire(led.doc,
      { kind: 'pin', partId: first.partId, pinId: 'b' },
      { kind: 'pin', partId: second.partId, pinId: 'a' })
    const raw = JSON.stringify(workspace)
    if (!first.partId || !second.partId || !led.partId || !workspace.doc.wires.length || !circuit.parseFreestyleWorkspace(raw)) throw Error('Invalid group selection fixture')
    localStorage.setItem('machmo-freestyle-v1', raw)
    return { first: first.partId, second: second.partId, led: led.partId, wires: workspace.doc.wires }
  })
  await page.goto('/build/freestyle?resume=1')
  const bench = page.locator('.freestyle-bench')
  const body = id => bench.locator(`[data-diagram-part="${id}"] .diagram-part-body-control`)
  await body(fixture.first).press('Enter')
  await body(fixture.second).press('Shift+Enter')
  await expect(body(fixture.first)).toHaveAttribute('aria-pressed', 'true')
  await expect(body(fixture.second)).toHaveAttribute('aria-pressed', 'true')

  const is3D = view === '3D'
  await bench.getByRole('button', { name: is3D ? 'Lắp mạch 3D' : view, exact: true }).click()
  if (is3D) await bench.getByText(/^Tra cứu linh kiện rời/).click()
  const led = is3D
    ? bench.getByRole('group', { name: 'Linh kiện rời trong 3D', exact: true }).getByRole('button', { name: `LED · ${fixture.led}`, exact: true })
    : bench.locator('.schematic-part-v2').and(bench.getByRole('button', { name: new RegExp(`^Chọn .* ${fixture.led}$`) }))
  await led.press('Enter')
  await expect(led).toHaveAttribute('aria-pressed', 'true')
  const readDoc = () => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1')).doc)
  const partIds = async () => (await readDoc()).parts.map(part => part.id).sort()
  const expectedIds = (await partIds()).filter(id => id !== fixture.led)
  await led.press('Delete')
  await expect.poll(partIds, { timeout: 5000 }).toEqual(expectedIds)
  expect((await readDoc()).wires).toEqual(fixture.wires)

  await bench.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).click()
  await expect(body(fixture.first)).toBeVisible()
  await expect(body(fixture.second)).toBeVisible()
  await expect(body(fixture.led)).toHaveCount(0)
  await page.goto('/build/freestyle?resume=1')
  await expect(body(fixture.first)).toBeVisible({ timeout: 20000 })
  expect(await partIds()).toEqual(expectedIds)
  expect((await readDoc()).wires).toEqual(fixture.wires)
})

test('restoring a draft clears selection of a wire whose ID is reused in the restored draft', async ({ page }) => {
  await page.goto('/build/freestyle')
  const restoredWires = await page.evaluate(async () => {
    const circuit = await import('/src/lib/freestyle/freestyleCircuit.ts')
    const draft = circuit.defaultFreestyleWorkspace('esp32-devkit', 'blink')
    const wire = draft.doc.wires[0]
    const doc = { ...draft.doc, wires: [] }
    const archived = { ...draft, doc: circuit.addFreestyleWire(doc, wire.from, { kind: 'hole', holeId: 'bb1:22b' }) }
    const current = { ...draft, doc: circuit.addFreestyleWire(doc, wire.from, { kind: 'hole', holeId: 'bb1:23b' }) }
    const archivedRaw = JSON.stringify(archived), currentRaw = JSON.stringify(current)
    if (!circuit.parseFreestyleWorkspace(archivedRaw) || !circuit.parseFreestyleWorkspace(currentRaw)) throw Error('Invalid draft fixture')
    localStorage.setItem('machmo-freestyle-v1:previous:restore-selection', archivedRaw)
    localStorage.setItem('machmo-freestyle-v1', currentRaw)
    return archived.doc.wires
  })
  expect(restoredWires).toHaveLength(1)
  await page.goto('/build/freestyle?resume=1')
  const bench = page.locator('.freestyle-bench')
  const editor = bench.getByRole('region', { name: 'Lắp mạch trên breadboard', exact: true })
  await editor.getByText('1 dây trong mạch', { exact: true }).click()
  await editor.locator('.breadboard-wire-list').getByRole('button', { name: /^w1: .*23b/ }).click()
  const wireDetails = editor.getByRole('region', { name: 'Chỉnh dây w1', exact: true })
  await expect(wireDetails).toContainText('23b')

  await bench.getByText('Mạch & tệp', { exact: true }).click()
  await bench.getByRole('button', { name: 'Bản nháp', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Bản nháp trên máy này' })
  await dialog.locator('[data-draft-key="machmo-freestyle-v1:previous:restore-selection"]').getByRole('button', { name: /^Khôi phục bản nháp/ }).click()
  const readWires = () => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1')).doc.wires)
  await expect.poll(readWires).toEqual(restoredWires)
  await bench.press('Delete')
  await expect(editor.getByText('1 dây trong mạch', { exact: true })).toBeVisible()
  expect(await readWires()).toEqual(restoredWires)
  await expect(wireDetails).toHaveCount(0)
  await page.goto('/build/freestyle?resume=1')
  await expect(editor.getByText('1 dây trong mạch', { exact: true })).toBeVisible()
  expect(await readWires()).toEqual(restoredWires)
})

test('a source physical GPIO outside lesson roles actually drives the browser LED circuit',async({page})=>{
  await page.goto('/build/freestyle')
  await page.evaluate(async()=>{
    const fs=await import('/src/lib/freestyle/freestyleCircuit.ts')
    const pins=await import('/src/lib/boardCircuitPins.ts')
    const {freestylePresentation}=await import('/src/lib/freestyle/freestylePresentation.ts')
    const workspace=fs.defaultFreestyleWorkspace('esp32-devkit')
    const view=freestylePresentation(workspace.boardId,workspace.pinMap,workspace.doc)
    workspace.doc=pins.withBoardPinProfile(workspace.doc,workspace.boardId,view.pinAnchors)
    const profile=pins.getBenchBoardProfile(workspace.boardId)
    const signal=profile.pins.find(pin=>pin.gpio===22),ground=profile.pins.find(pin=>pin.id==='right-2')
    for(const wire of workspace.doc.wires)for(const end of ['from','to'])if(wire[end].kind==='pin'&&wire[end].partId==='board'){
      if(wire[end].pinId==='ledOut')wire[end].pinId=signal.id
      if(wire[end].pinId==='gnd')wire[end].pinId=ground.id
    }
    workspace.code='void setup(){pinMode(22,OUTPUT);Serial.begin(9600);}\nvoid loop(){digitalWrite(22,HIGH);Serial.println("GPIO22 ON");delay(100);}'
    if(!fs.parseFreestyleWorkspace(JSON.stringify(workspace)))throw Error('Invalid physical GPIO fixture')
    localStorage.setItem('machmo-freestyle-v1',JSON.stringify(workspace))
  })
  await page.goto('/build/freestyle?resume=1')
  await page.locator('.freestyle-work-actions').getByRole('button',{name:'▶ Chạy',exact:true}).click()
  await expect(page.locator('[data-diagram-part="led1"]')).toHaveClass(/is-lit/)
  await page.locator('.freestyle-work-actions').getByRole('button',{name:'■ Dừng',exact:true}).click()
  await expect(page.locator('[data-diagram-part="led1"]')).not.toHaveClass(/is-lit/)
})

test('bench source features support keyboard inspection and persistent touch-style selection',async({page})=>{
  await page.goto('/build/freestyle?board=adafruit-qtpy-esp32-c3-5405')
  const target=page.locator('[data-board-feature-2d]').filter({visible:true}).first()
  await expect(target).toBeVisible({timeout:15000})
  await target.focus()
  await expect(page.getByRole('status',{name:'Thông tin linh kiện trên board'})).toBeVisible()
  await target.press('Enter')
  await page.getByRole('button',{name:'Lắp mạch 2D',exact:true}).focus()
  await expect(page.getByRole('status',{name:'Thông tin linh kiện trên board'})).toBeVisible()
  await page.getByRole('button',{name:'Đóng thông tin trên board',exact:true}).click()
  await expect(page.getByRole('status',{name:'Thông tin linh kiện trên board'})).toHaveCount(0)
})

for (const width of [375, 1440]) test(`loose component details follow the selected instance across 2D and 3D at ${width}px`, async ({ page }) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 })
  await page.goto('/build/freestyle?board=esp32-devkit&part=capacitor')
  const bench = page.locator('.freestyle-bench')
  const capacitor = bench.locator('.breadboard-diagram-part-capacitor')
  const body = capacitor.locator('.diagram-part-body-control')
  await expect(body).toBeVisible({ timeout: 20000 })
  const id = await capacitor.getAttribute('data-diagram-part')
  const popup = bench.locator('.circuit-part-popup')
  const changeValue = async value => {
    await popup.getByLabel('Trị số tụ điện', { exact: true }).fill(String(value))
    await popup.getByLabel('Đơn vị trị số').selectOption('µF')
    await popup.getByRole('button', { name: 'Áp dụng', exact: true }).click()
    await expect(popup).toContainText(`Trị số: ${value} µF`)
  }
  const view = name => bench.getByRole('button', { name: `Lắp mạch ${name}`, exact: true })
  await body.press('Enter')
  await changeValue(47)
  await view('3D').click()
  await expect(popup).toContainText('Trị số: 47 µF', { timeout: 8000 })
  await expect(popup.getByRole('heading')).toContainText(id)
  await changeValue(22)
  await view('2D').click()
  await expect(popup).toContainText('Trị số: 22 µF')
  await popup.getByRole('button', { name: 'Đóng thông tin linh kiện', exact: true }).click()
  await view('3D').click()
  await expect(popup).toHaveCount(0)
  const detailsButton = bench.getByRole('button', { name: 'Xem chi tiết linh kiện đã chọn', exact: true })
  await detailsButton.press('Enter')
  await expect(popup).toContainText('Trị số: 22 µF')
  await popup.getByRole('button', { name: 'Đóng thông tin linh kiện', exact: true }).click()
  await expect(detailsButton).toBeFocused()
  await page.goto('/build/freestyle?resume=1')
  await expect(body).toHaveAccessibleName(`Tụ điện 22 µF · ${id}`, { timeout: 20000 })
  await expect(popup).toHaveCount(0)
})

test.describe('loose component inspection', () => {
  test.use({ hasTouch: true })

  test('edited capacitor shows its actual value throughout 2D and 3D inspection', async ({ page }) => {
    await page.goto('/build/freestyle?board=esp32-devkit&part=capacitor')
    const capacitor = page.locator('.breadboard-diagram-part-capacitor')
    const body = capacitor.locator('.diagram-part-body-control')
    await expect(body).toBeVisible()
    const id = await capacitor.getAttribute('data-diagram-part')
    const preview = page.locator(`[data-loose-part-info="${id}"][data-inspection="preview"]`)
    const rect = body.locator('.diagram-generic-body')
    await rect.click()
    const popup = page.locator('.circuit-part-popup')
    await popup.getByLabel('Trị số tụ điện', { exact: true }).fill('47')
    await popup.getByLabel('Đơn vị trị số').selectOption('µF')
    await popup.getByRole('button', { name: 'Áp dụng', exact: true }).click()
    await expect(popup).toContainText('Trị số: 47 µF')
    await popup.getByRole('button', { name: 'Đóng thông tin linh kiện', exact: true }).click()
    await rect.hover()
    await expect(preview.locator('strong')).toHaveText(`Tụ điện · ${id} · 47 µF`)
    await expect(body).toHaveAccessibleName(`Tụ điện 47 µF · ${id}`)
    await expect(body.getByText('Tụ điện', { exact: true })).toBeVisible()

    const raw = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
    await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
    const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo')
    await scene.getByText(/^Tra cứu linh kiện rời/).click()
    const option = scene.getByRole('button', { name: `Tụ điện · ${id}`, exact: true })
    await option.focus()
    await expect(scene.locator(`[data-loose-part-info="${id}"][data-inspection="preview"] strong`)).toHaveText(`Tụ điện · ${id} · 47 µF`)
    expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
    await page.goto('/build/freestyle?resume=1')
    await expect(body).toHaveAccessibleName(`Tụ điện 47 µF · ${id}`)
  })

  for (const fixture of [
    { catalogType: 'lm2596-r3', partType: 'r3-inductor', quantity: 'henry', unit: 'H' },
    { catalogType: '1n4007-r3', partType: 'r3-current', quantity: 'amp', unit: 'A' },
  ]) test(`loose component hover displays the stored ${fixture.quantity} value in 2D and 3D`, async ({ page }) => {
    test.setTimeout(90000)
    let moduleUrl
    page.on('request', request => {
      if (new URL(request.url()).pathname === '/src/components/builder/AssemblyScene.ts') moduleUrl = request.url()
    })
    await page.goto('/build/freestyle')
    const { id, raw, valueText } = await page.evaluate(async ({ catalogType, partType, quantity, unit }) => {
      const { getR3CircuitFixture } = await import('/src/simulation/catalogR3Fixtures.ts')
      const { blankFreestyleWorkspace, parseFreestyleWorkspace } = await import('/src/lib/freestyle/freestyleCircuit.ts')
      const { formatEngineering } = await import('/src/lib/engineeringFormat.ts')
      const { doc } = getR3CircuitFixture(catalogType)
      const part = doc.parts.find(candidate => candidate.type === partType)
      const amount = part.value?.[quantity]
      if (!Number.isFinite(amount)) throw new Error('The existing practice circuit must provide a numeric value.')
      delete part.value.label
      const raw = JSON.stringify({ ...blankFreestyleWorkspace(), doc })
      if (!parseFreestyleWorkspace(raw)) throw new Error('The circuit without its optional label must remain a valid draft.')
      localStorage.setItem('machmo-freestyle-v1', raw)
      return { id: part.id, raw, valueText: formatEngineering(amount, unit) }
    }, fixture)
    await page.goto('/build/freestyle?resume=1')
    const body = page.locator(`[data-diagram-part="${id}"] .diagram-part-body-control`)
    const preview = page.locator(`[data-loose-part-info="${id}"][data-inspection="preview"]`)
    await body.locator('rect').first().hover()
    await expect(preview).toContainText(valueText)
    const expectedText = await preview.textContent()
    await body.locator('rect').first().click()
    await expect(page.locator('.circuit-part-popup')).toContainText(`Trị số: ${valueText}`)
    await page.getByRole('button', { name: 'Đóng thông tin linh kiện', exact: true }).click()
    const open3D = page.getByRole('button', { name: 'Lắp mạch 3D', exact: true })
    const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    await open3D.click()
    await expect(scene.locator('canvas')).toBeVisible({ timeout: 25000 })
    await expect.poll(() => moduleUrl, { message: 'the active lazy-loaded renderer module' }).toBeTruthy()
    await page.evaluate(async url => {
      const { AssemblyScene } = await import(url)
      const update = AssemblyScene.prototype.update
      AssemblyScene.prototype.update = function (...args) {
        window.__componentValueScene = this
        return update.apply(this, args)
      }
    }, moduleUrl)
    await page.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).click()
    await open3D.click()
    await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo', { timeout: 25000 })
    await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
    await scene.locator('canvas').scrollIntoViewIfNeeded()
    const point = await page.evaluate(async id => {
      const { localToWorld } = await import('/src/lib/assemblyLayout.ts')
      const renderer = window.__componentValueScene
      const part = renderer.plan.placements.find(candidate => candidate.partId === id)
      const bounds = renderer.canvas.getBoundingClientRect()
      const { min, max } = part.boundsMm
      for (const u of [.5, .25, .75]) for (const v of [.5, .25, .75]) {
        const local = [min[0] + (max[0] - min[0]) * u, (min[1] + max[1]) / 2, min[2] + (max[2] - min[2]) * v]
        const screen = renderer.project(localToWorld(part, local).map(value => value / 1000))
        const x = bounds.left + screen.x, y = bounds.top + screen.y
        const pick = renderer.pickSurface(x, y)
        if (document.elementFromPoint(x, y) === renderer.canvas && pick?.kind === 'part' && pick.hit.partId === id) return { x, y }
      }
      return null
    }, id)
    expect(point, 'a native ray must reach the part body').toBeTruthy()
    await page.mouse.move(point.x, point.y)
    await expect(preview).toHaveText(expectedText)
    expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
  })

  for (const width of [375, 1440]) test(`resistor body previews in 2D and 3D at ${width}px`, async ({ page }) => {
    test.setTimeout(90000)
    await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 })
    await page.goto('/build/freestyle?board=esp32-devkit&part=resistor')
    const body = page.locator('.breadboard-diagram-part-resistor .diagram-part-body-control')
    await body.waitFor()
    const id = await body.locator('..').getAttribute('data-diagram-part')
    const saved = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
    expect(JSON.parse(saved).doc.parts.some(part => part.id === id)).toBe(true)
    const preview = page.locator(`[data-loose-part-info="${id}"][data-inspection="preview"]`)
    const selected = page.locator(`[data-loose-part-info="${id}"][data-inspection="selected"]`)
    const switch3d = page.getByRole('button', { name: 'Lắp mạch 3D', exact: true })
    await expect(page.getByText('Tra cứu linh kiện trên board', { exact: true })).toBeVisible({ timeout: 20000 })
    let expectedText
    await expect(async () => {
      await switch3d.hover()
      await body.locator('.diagram-resistor-body').hover()
      const shownText = await preview.textContent({ timeout: 1000 })
      expect(shownText).toContain('220 Ω')
      expectedText = shownText
    }).toPass({ timeout: 10000 })
    await switch3d.hover()
    await expect(preview).toHaveCount(0)
    await body.focus()
    await expect(preview).toHaveText(expectedText)
    await body.locator('.diagram-resistor-body').hover()
    await switch3d.hover()
    await expect(preview).toHaveText(expectedText)
    await switch3d.focus()
    await expect(preview).toHaveCount(0)
    await body.locator('.diagram-resistor-body').tap()
    await expect(page.locator('.circuit-part-popup')).toContainText('Điện trở')
    await page.getByRole('button', { name: 'Đóng thông tin linh kiện', exact: true }).click()
    await switch3d.click()
    const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo')
    const pinList = scene.getByText(/^Chọn chân trong 3D/)
    await pinList.click()
    await scene.getByRole('group', { name: 'Tất cả chân trong 3D', exact: true }).locator('button[data-pin-key^="board:"]').first().click()
    await expect(selected).toHaveCount(0)
    await pinList.click()
    const canvas = scene.locator('canvas')
    await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
    await canvas.scrollIntoViewIfNeeded()
    const area = await canvas.boundingBox()
    expect(area).toBeTruthy()
    // The top preset puts this fixture's resistor towards the upper-left of the breadboard.
    // Sample nearby pixels because it is only a few pixels high in the fitted view.
    const [u, v] = width === 375 ? [.53, .455] : [.508, .439]
    const offsets = [0, -2, 2, -4, 4, -6, 6, -9, 9]
    let ray
    for (const dy of offsets) {
      for (const dx of offsets) {
        const point = { x: area.x + area.width * u + dx, y: area.y + area.height * v + dy }
        await page.mouse.move(point.x, point.y)
        if (await preview.waitFor({ timeout: 170 }).then(() => true, () => false)) {
          ray = point
          break
        }
      }
      if (ray) break
    }
    expect(ray, 'the ray must reach the rendered resistor').toBeTruthy()
    await expect(preview).toHaveText(expectedText)
    await page.touchscreen.tap(ray.x, ray.y)
    await expect(selected).toHaveText(expectedText)
    const chooser = scene.getByRole('group', { name: 'Linh kiện rời trong 3D', exact: true })
    await scene.getByText(/^Tra cứu linh kiện rời/).click()
    await chooser.getByRole('button', { name: new RegExp(id, 'i') }).focus()
    await expect(preview).toHaveText(expectedText)
    expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(saved)
  })

  test('3D list click switches parts and both views use the edited resistance', async ({ page }) => {
    await page.goto('/build/freestyle?board=esp32-devkit&part=resistor')
    const body = page.locator('.breadboard-diagram-part-resistor .diagram-part-body-control')
    await body.locator('.diagram-resistor-body').click()
    const popup = page.locator('.circuit-part-popup')
    await popup.getByLabel('Trị số điện trở', { exact: true }).fill('470')
    await popup.getByRole('button', { name: 'Áp dụng', exact: true }).click()
    await expect(popup.getByRole('status')).toContainText('470 Ω')
    await popup.getByRole('button', { name: 'Đóng thông tin linh kiện', exact: true }).click()
    await body.locator('.diagram-resistor-body').hover()
    const preview = page.locator('[data-loose-part-info][data-inspection="preview"]')
    await expect(preview).toContainText('470 Ω')
    await expect(preview).not.toContainText('220 Ω')
    const open = page.getByRole('button', { name: 'Mở bảng thao tác', exact: true })
    if (await open.isVisible()) await open.click()
    await page.getByRole('tab', { name: /Thêm linh kiện/ }).click()
    await page.getByRole('button', { name: 'Thêm LED', exact: true }).click()
    await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
    const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    await scene.getByText(/^Tra cứu linh kiện rời/).click()
    const chooser = scene.getByRole('group', { name: 'Linh kiện rời trong 3D', exact: true })
    const led = chooser.getByRole('button', { name: /^LED · / })
    const resistor = chooser.getByRole('button', { name: /^Điện trở · / })
    await expect(led).toHaveAttribute('aria-pressed', 'true')
    const raw = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
    await resistor.click()
    await expect(resistor).toHaveAttribute('aria-pressed', 'true')
    await expect(preview).toContainText('470 Ω')
    await expect(preview).not.toContainText('220 Ω')
    await led.click()
    await expect(led).toHaveAttribute('aria-pressed', 'true')
    await expect(preview).toContainText('Diode phát sáng')
    expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
  })
})

test('2D CAD hover refreshes the candidate list inside the same USB connector hit region', async ({ page }) => {
  test.setTimeout(90000)
  await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  // Current Feather inspection partitions its coarse source group. Pico 2 keeps
  // a real pad group crossing the USB bounds, so both candidate sets remain testable.
  await page.goto('/build/freestyle?board=raspberry-pi-pico-2', { waitUntil: 'domcontentloaded', timeout: 45000 })
  const diagram = page.locator('.breadboard-diagram-svg')
  const board = diagram.locator('[data-board-art]')
  const connector = board.locator('[data-board-feature-2d="component-edac-690-005-298-486"]').first()
  await expect(connector).toBeVisible({ timeout: 45000 })
  await diagram.evaluate(svg => svg.scrollIntoView({ block: 'center', behavior: 'instant' }))
  const samples = await connector.evaluate(node => {
    const board = node.closest('[data-board-art]')
    const boardBox = board.getBoundingClientRect(), box = node.getBoundingClientRect()
    const unknownBox = board.querySelector('[data-board-feature-2d="component-rpi-pico2-pad"]').getBoundingClientRect()
    let single, overlap
    for (const u of [.12, .25, .38, .52, .65, .78, .9]) for (const v of [.12, .25, .38, .52, .65, .78, .9]) {
      const x = box.left + u * box.width, y = box.top + v * box.height
      if (document.elementFromPoint(x, y) !== node) continue
      const point = { x: x - boardBox.left, y: y - boardBox.top }
      if (x >= unknownBox.left && x <= unknownBox.right && y >= unknownBox.top && y <= unknownBox.bottom) overlap = point
      else single = point
    }
    return { single, overlap }
  })
  expect(samples.single).toBeTruthy()
  expect(samples.overlap).toBeTruthy()
  await expect.poll(() => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1')), { timeout: 45000 }).not.toBeNull()
  const raw = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  const move = async sample => {
    const bounds = await board.boundingBox()
    const x = bounds.x + sample.x, y = bounds.y + sample.y
    expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.getAttribute('data-board-feature-2d'), { x, y })).toBe('component-edac-690-005-298-486')
    await page.mouse.move(x, y)
  }
  const card = page.locator('[data-board-feature-info]')
  await move(samples.single)
  await expect(card).toHaveAttribute('data-board-feature-info', 'component-edac-690-005-298-486')
  await expect(card.getByRole('button', { name: /^Xem các vùng chồng nhau/ })).toHaveCount(0)
  await move(samples.overlap)
  await expect(card).toHaveAttribute('data-board-feature-info', 'component-edac-690-005-298-486')
  await expect(card.getByRole('button', { name: /^Xem các vùng chồng nhau/ })).toBeVisible()
  await move(samples.single)
  await expect(card).toHaveAttribute('data-board-feature-info', 'component-edac-690-005-298-486')
  await expect(card.getByRole('button', { name: /^Xem các vùng chồng nhau/ })).toHaveCount(0)
  await move(samples.overlap)
  await card.getByRole('button', { name: /^Xem các vùng chồng nhau/ }).scrollIntoViewIfNeeded()
  await expect(card).toHaveAttribute('data-board-feature-info', 'component-edac-690-005-298-486')
  await card.getByRole('button', { name: /^Xem các vùng chồng nhau/ }).click()
  await expect(card).toHaveAttribute('data-board-feature-info', 'overlap')
  await card.getByRole('button', { name: 'Đầu nối USB', exact: true }).click()
  await expect(card).toHaveAttribute('data-board-feature-info', 'component-edac-690-005-298-486')
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
})

test('3D source mesh hover and keyboard inspection show the actual feature and retain selected text',async({page})=>{
  await page.goto('/build/freestyle?board=adafruit-qtpy-esp32-c3-5405')
  await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click()
  const canvas=page.locator('.freestyle-assembly canvas')
  await expect(canvas).toBeVisible()
  await expect(page.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model',{timeout:15000})
  const rect=await canvas.boundingBox()
  let hovered=''
  for(const [u,v] of [[.5,.5],[.4,.5],[.6,.5],[.5,.4],[.5,.6],[.35,.35],[.65,.65]]){
    await page.mouse.move(rect.x+rect.width*u,rect.y+rect.height*v)
    await expect.poll(async()=>{hovered=await page.locator('[data-board-feature-3d]').getAttribute('data-board-feature-3d').catch(()=>'');return Boolean(hovered)},{timeout:700}).toBe(true).catch(()=>undefined)
    if(hovered)break
  }
  expect(hovered,'real pointer ray must resolve a source feature').toBeTruthy()
  const names=await page.evaluate(async()=>{const {loadBoardCatalogModel}=await import('/src/lib/boardCatalogModels.ts');return (await loadBoardCatalogModel('adafruit-qtpy-esp32-c3-5405')).features.map(feature=>feature.id)})
  expect(names).toContain(hovered)
  await page.locator('.freestyle-feature-list summary').click()
  const selector=page.getByRole('combobox',{name:'Chọn linh kiện hoặc nhóm CAD3D',exact:true})
  await selector.selectOption(hovered)
  await canvas.hover({position:{x:2,y:2}})
  await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).focus()
  await expect(page.locator('[data-board-feature-3d]')).toHaveAttribute('data-board-feature-3d',hovered)
})

test('four merged source groups can be inspected in2D and3D with explicit unknown individual roles', async ({ page }) => {
  test.setTimeout(120000)
  for (const [board, node] of [['arduino-uno-r4-minima', 'CAD_GEOMETRY_UNIDENTIFIED'], ['arduino-uno-r4-wifi', 'CAD_GEOMETRY_UNIDENTIFIED'], ['arduino-nano-esp32', 'CAD_GEOMETRY_UNIDENTIFIED'], ['arduino-nano-every', 'SMT']]) {
    await page.goto('/build/freestyle?board=' + board)
    const id = 'source-group:' + encodeURIComponent(node)
    const target = page.locator(`[data-board-feature-2d="${id}"]`).first()
    await expect(target).toBeVisible({ timeout: 15000 })
    await target.focus()
    await expect(page.getByRole('status', { name: 'Thông tin linh kiện trên board' })).toContainText('Chưa xác minh mã và chức năng từng linh kiện')
    await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
    await page.locator('.freestyle-feature-list summary').click()
    await page.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true }).selectOption(id, { timeout: 15000 })
    await expect(page.locator('[data-board-feature-3d]')).toHaveAttribute('data-board-feature-3d', id)
    await expect(page.locator('[data-board-feature-3d]')).toContainText('Chưa xác minh mã và chức năng từng linh kiện')
    await expect(page.locator('[data-board-feature-3d]')).toContainText('Số mesh không phải số linh kiện')
  }
})

test('board inspection keeps the legacy and approved contact revisions distinct', async ({ page }) => {
  test.setTimeout(90000)
  await page.goto('/build/freestyle')
  const revisions = await page.evaluate(async () => {
    const { loadBoardInspection } = await import('/src/lib/boardInspection.ts')
    const { loadLatestBoardCatalogModel, loadBoardInspectionForAsset } = await import('/src/lib/boardCatalogModels.ts')
    const boards = [
      ['arduino-nano-every', 'aux-usb-d-plus'],
      ['esp32-c6-devkitc-1', 'aux-j5-1'],
      ['esp32-h2-devkitm-1', 'aux-j5-1'],
    ]
    const result = []
    for (const [id, scopedPin] of boards) {
      const latest = await loadLatestBoardCatalogModel(id)
      const scoped = await loadBoardInspectionForAsset(id, latest.assetUrl)
      const legacy = await loadBoardInspection(id)
      const rejected = await loadBoardInspectionForAsset(id, latest.assetUrl + '&invalidScope=1').then(() => false, () => true)
      result.push({
        id,
        exactUrl: scoped.model.assetUrl === latest.assetUrl && legacy.model.assetUrl !== scoped.model.assetUrl,
        legacyPin: legacy.model.pins.some(pin => pin.id === scopedPin),
        scopedPin: scoped.model.pins.some(pin => pin.id === scopedPin),
        rejected,
      })
    }
    return result
  })
  expect(revisions).toEqual(['arduino-nano-every', 'esp32-c6-devkitc-1', 'esp32-h2-devkitm-1'].map(id => ({
    id, exactUrl: true, legacyPin: false, scopedPin: true, rejected: true,
  })))
})

test('catalog2D and3D retain the same four source group identities and truthful role descriptions', async ({ page }) => {
  test.setTimeout(120000)
  for (const [board, node] of [['arduino-uno-r4-minima', 'CAD_GEOMETRY_UNIDENTIFIED'], ['arduino-uno-r4-wifi', 'CAD_GEOMETRY_UNIDENTIFIED'], ['arduino-nano-esp32', 'CAD_GEOMETRY_UNIDENTIFIED'], ['arduino-nano-every', 'SMT']]) {
    const id = 'source-group:' + encodeURIComponent(node)
    await page.goto(`/boards?board=${board}&view=3d&feature=${encodeURIComponent(id)}`)
    await expect(page.locator('.board-cad-details')).not.toContainText('Chưa xác minh mã và chức năng từng linh kiện', { timeout: 15000 })
    await expect(page.getByRole('group', { name: 'Chọn linh kiện để xem thông tin' }).getByRole('button', { name: new RegExp(node) })).toHaveAttribute('aria-pressed', 'true')
    await page.goto(`/boards?board=${board}&view=top&feature=${encodeURIComponent(id)}`)
    const inspector = page.getByRole('region', { name: 'Mặt board 2D' })
    const choice = inspector.getByRole('combobox', { name: 'Linh kiện trên board', exact: true })
    await expect(choice).toBeVisible({ timeout: 15000 })
    await choice.selectOption(id)
    await expect(inspector.locator('.top-board-inspector')).toContainText('Chưa xác minh mã và chức năng từng linh kiện')
  }
})

test('CAD identity labels and role limits agree in actual2D and3D inspection',async({page})=>{
  await page.goto('/build/freestyle?board=adafruit-qtpy-esp32-c3-5405')
  const target=page.locator('[data-board-feature-2d="cad-r5"]').first()
  await expect(target).toBeVisible({timeout:20000})
  await target.focus()
  const info=page.getByRole('status',{name:'Thông tin linh kiện trên board'})
  await expect(info).toContainText('Điện trở · R5 · 5.1K')
  await expect(info).not.toContainText('chưa được xác minh')
  await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click()
  await page.locator('.freestyle-feature-list summary').click()
  await page.getByRole('combobox',{name:'Chọn linh kiện hoặc nhóm CAD3D',exact:true}).selectOption('cad-r5')
  await expect(page.locator('[data-board-feature-3d="cad-r5"]')).toContainText('Điện trở · R5 · 5.1K')
  await expect(page.locator('[data-board-feature-3d="cad-r5"]')).toContainText('chưa được xác minh')
})

test('catalog silkscreen source marking is no longer described as a second connector',async({page})=>{
  await page.goto('/boards?board=adafruit-feather-esp32-s3-5323&view=3d&feature=cad-u-53')
  const detail=page.locator('.board-cad-details')
  await expect(detail).toContainText('silkscreen',{timeout:20000})
  await expect(detail).toContainText('không có pad')
  await expect(detail).toContainText('không phải đầu nối')
  await expect(detail).not.toContainText('Đầu nối ngoại vi · U$53')
})


test.describe('all current registry contacts',()=>{
 const fixtures=new Map()
 const ids=JSON.parse(readFileSync('src/data/benchBoardPins.json','utf8')).boards.map(board=>board.id)
 test.beforeAll(async()=>{
  const{createServer}=await import('vite'),server=await createServer({configFile:false,envDir:false,logLevel:'silent',server:{middlewareMode:true,watch:null,hmr:false},optimizeDeps:{noDiscovery:true,include:[]}})
  try{const c=await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts'),p=await server.ssrLoadModule('/src/lib/boardCircuitPins.ts'),view=await server.ssrLoadModule('/src/lib/freestyle/freestylePresentation.ts');for(const id of ids){const w=c.workspaceWithFreestyleBoard(c.blankFreestyleWorkspace(),id);const expectedWorkspaceId=({'arduino-nano-classic':'arduino-nano','arduino-mega-2560-r3':'arduino-mega-2560'})[id]??id;if(w.boardId!==expectedWorkspaceId)throw Error('Board factory replaced '+id+' with '+w.boardId);w.doc=p.withBoardPinProfile(w.doc,id,view.freestylePresentation(id,w.pinMap,w.doc).pinAnchors);const part=w.doc.parts.find(part=>part.type==='board');if(part?.boardProfile?.boardId!==id)throw Error('Missing exact current profile '+id);const profile=p.getBenchBoardProfile(id,part.boardProfile);fixtures.set(id,{raw:JSON.stringify(w),revision:profile.revision,pins:profile.pins.map(pin=>({id:pin.id,label:pin.label,wireable:p.canWireBoardPin(pin)}))})}}finally{await server.close()}
 })
 for(const id of ids)test('every registry pin selects in2D and3D '+id,async({page})=>{
  test.setTimeout(180000);const fixture=fixtures.get(id);await page.setViewportSize({width:1440,height:1000});await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await page.addInitScript(raw=>{if(!sessionStorage.getItem('all-pins-seeded')){localStorage.setItem('machmo-freestyle-v1',raw);sessionStorage.setItem('all-pins-seeded','1')}localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1}))},fixture.raw);await page.goto('/build/freestyle?resume=1');const bench=page.locator('.freestyle-bench'),editor=bench.getByRole('region',{name:'Lắp mạch trên breadboard',exact:true});await editor.getByText('Nối bằng danh sách chân',{exact:true}).click();await expect(editor.locator('button[data-breadboard-control-endpoint^="board:"]')).toHaveCount(fixture.pins.length);
  for(const pin of fixture.pins){const button=editor.locator('button[data-breadboard-control-endpoint="board:'+pin.id+'"]');await button.focus();await button.press('Enter');await expect(editor.locator('[data-board-pin-info]')).toHaveAttribute('data-board-pin-info',pin.id);if(pin.wireable)await expect(button).toHaveClass(/is-pending/);else{await expect(button).not.toHaveClass(/is-pending/);await expect(bench).toContainText('chỉ để tra cứu')}await button.press('Escape');await expect(button).not.toHaveClass(/is-pending/)}
  expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(fixture.raw);await bench.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click();const view=bench.getByRole('region',{name:'Lắp mạch 3D',exact:true});await view.locator('.freestyle-pin-list summary').click();const picker=view.getByRole('group',{name:'Tất cả chân trong 3D',exact:true});await expect(picker.getByRole('button')).toHaveCount(fixture.pins.length);
  for(const pin of fixture.pins){const button=picker.locator('button[data-pin-key="board:'+pin.id+'"]');await button.focus();await button.press('Enter');await expect(button).toHaveAttribute('aria-pressed','true');const connect=view.getByRole('button',{name:/^Nối dây tại /});if(pin.wireable)await expect(connect).toBeEnabled();else await expect(connect).toBeDisabled()}
  expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(fixture.raw);const last=fixture.pins.at(-1).id;await bench.getByRole('button',{name:'Lắp mạch 2D',exact:true}).click();await expect(editor.locator('[data-board-pin-info]')).toHaveAttribute('data-board-pin-info',last);await page.reload();expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(fixture.raw);await test.info().attach('registry-contact-coverage',{body:JSON.stringify({boardId:id,revision:fixture.revision,pinIds:fixture.pins.map(p=>p.id),scope:'Keyboard/list selection in2D/3D only; no physical hover/raycast or firmware execution claim.'},null,2),contentType:'application/json'})
 })
 test('stationary pointer yields to repeated keyboard pin inspection',async({page})=>{
  test.setTimeout(90000);const fixture=fixtures.get('esp32-devkit'),[a,b]=fixture.pins.filter(p=>p.wireable).slice(0,2);await page.setViewportSize({width:1600,height:2200});await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await page.addInitScript(raw=>{localStorage.setItem('machmo-freestyle-v1',raw);localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1}))},fixture.raw);await page.goto('/build/freestyle?resume=1');const editor=page.getByRole('region',{name:'Lắp mạch trên breadboard',exact:true});await editor.getByText('Nối bằng danh sách chân',{exact:true}).click();const target=editor.locator('[data-diagram-endpoint="board:'+a.id+'"]'),control=editor.locator('button[data-breadboard-control-endpoint="board:'+b.id+'"]'),info=editor.locator('[data-board-pin-info]');await target.hover();await expect(info).toHaveAttribute('data-board-pin-info',a.id);const box=await target.boundingBox();if(!box)throw Error('Actual pin not visible');await control.focus();await control.press('Enter');await expect(info).toHaveAttribute('data-board-pin-info',b.id);await page.mouse.move(box.x+box.width/2+1,box.y+box.height/2);await expect(info).toHaveAttribute('data-board-pin-info',a.id);await control.press('Enter');await expect(info).toHaveAttribute('data-board-pin-info',b.id);await control.press('Escape');expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(fixture.raw)
 })

})

test('existing kit components have approved 3D bodies and keep their saved pin IDs', async ({ page }) => {
  test.setTimeout(90000)
  const kit = [
    ['dht11', 'Cảm biến DHT11'],
    ['dht22-bare', 'Cảm biến DHT22 rời'],
    ['keypad-4x4', 'Bàn phím ma trận'],
    ['seven-segment-anode', 'LED 7 đoạn'],
  ]
  const depth = []
  for (const [type, name] of kit) {
    await page.goto('/build/freestyle?part=' + type)
    const bench = page.locator('.freestyle-bench')
    const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1') || 'null'))
    await expect.poll(async () => (await draft())?.doc.parts.find(part => part.type === type)?.id, { timeout: 20000 }).toBeTruthy()
    const before = await draft()
    const part = before.doc.parts.find(item => item.type === type)
    const diagram = bench.getByRole('region', { name: 'Mạch lắp thử nhìn từ trên xuống', exact: true })
    await diagram.locator('[data-diagram-part="' + part.id + '"] .diagram-part-body-control').hover({ timeout: 10000 })
    await expect(diagram.locator('[data-loose-part-info="' + part.id + '"]')).toContainText(name)
    const asset = page.waitForResponse(response => new URL(response.url()).pathname === '/models/components/catalog-kit-1/' + type + '.glb', { timeout: 16000 }).catch(() => undefined)
    await bench.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
    const response = await asset
    depth.push({ type, status: response?.status() ?? 'missing' })
    if (response) {
      const scene = bench.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
      await scene.getByText(/^Tra cứu linh kiện rời/).click()
      await scene.getByRole('group', { name: 'Linh kiện rời trong 3D' }).getByRole('button', { name: new RegExp(part.id + '$') }).focus()
      await expect(scene.locator('[data-loose-part-info="' + part.id + '"]')).toContainText(name)
    }
    expect((await draft()).doc).toEqual(before.doc)
  }
  expect(depth).toEqual(kit.map(([type]) => ({ type, status: 200 })))
})



test.describe('R39 C49 saved-role recovery',()=>{
 let repro
 test.beforeAll(async()=>{
  const {createServer}=await import('vite')
  const server=await createServer({configFile:false,envDir:false,logLevel:'silent',server:{middlewareMode:true,watch:null,hmr:false},optimizeDeps:{noDiscovery:true,include:[]}})
  try{
   const [circuit,seats,edits,nets]=await Promise.all(['freestyle/freestyleCircuit','c49BoardMount','circuitDocEdits','circuitNetsV2'].map(p=>server.ssrLoadModule('/src/lib/'+p+'.ts')))
   const id='adafruit-feather-esp32-s3-5323',c=seats.getC49R2Profile(id).acceptanceCircuit
   let state=circuit.workspaceWithLatestFreestyleBoard(circuit.blankFreestyleWorkspace(),id)
   state.doc=circuit.withFreestyleBreadboard(state.doc,seats.C49_SPEC)
   const mounted=circuit.changeC49BoardSeat(state,seats.getC49Fit(id).defaultColumn)
   if(mounted.error)throw Error(mounted.error)
   state={...state,...mounted}
   const resistor=circuit.placePart(state.doc,'resistor',{col:39,row:2}),led=circuit.placePart(resistor.doc,'led',{col:49,row:2})
   if(!resistor.partId||!led.partId)throw Error('Approved LED fixture could not be placed')
   state.doc=edits.setPartValue(led.doc,resistor.partId,{ohm:c.seriesOhms}).doc
   const pin=(partId,pinId)=>({kind:'pin',partId,pinId}),hole=holeId=>({kind:'hole',holeId})
   for(const [from,to]of [[pin(resistor.partId,'b'),pin(led.partId,'anode')],[pin(led.partId,'cathode'),hole(c.defaultReturnHole)],[hole(c.defaultOutputHole),pin(resistor.partId,'a')]]){
    const result=edits.addWire(state.doc,{id:'w'+(state.doc.wires.length+1),from,to})
    if(result.doc===state.doc)throw Error('Approved LED jumper rejected')
    state.doc=result.doc
   }
   // Exact valid old defect shape; loading it must not silently rebind aliases.
   state.doc.parts.find(p=>p.type==='board').boardProfile.aliases={}
   state.doc.expect.netCount=nets.createNetIndexV2(state.doc).netsList().filter(n=>n.endpoints.size>1||n.wireIds.size>0).length
   const code='void setup(){pinMode('+c.sketchPin+',OUTPUT);} void loop(){digitalWrite('+c.sketchPin+',HIGH);delay(950);digitalWrite('+c.sketchPin+',LOW);delay(950);}'
   repro={id,c,doc:state.doc,pinMap:state.pinMap,code}
   if(!circuit.parseFreestyleWorkspace(JSON.stringify({...state,code})))throw Error('Historical recovery fixture must be readable')
  }finally{await server.close()}
 })
for(const width of [1440,375])test.describe('R39 seating recovery '+width,()=>{
 test.use({viewport:{width,height:1000},hasTouch:width===375,isMobile:width===375})
 for(const legacy of [false,true])test((legacy?'old mounted draft':'current selection')+' lights LED only after explicit confirmation',async({page},info)=>{
 const doc=structuredClone(repro.doc)
 if(!legacy)delete doc.parts.find(p=>p.type==='board').boardSeat
 const raw=JSON.stringify({version:1,boardId:repro.id,doc,pinMap:repro.pinMap,language:'cpp',code:repro.code,updatedAt:new Date(0).toISOString()})
 const act=locator=>width===375?locator.tap():locator.click()
 test.setTimeout(150000)
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort())
 await page.route('**/api/local-tools/**',r=>r.fulfill({status:404}))
 await page.addInitScript(raw=>{if(!sessionStorage.getItem('mounted-seed')){localStorage.setItem('machmo-freestyle-v1',raw);sessionStorage.setItem('mounted-seed','1')}localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1}))},raw)
 await page.goto('/build/freestyle?resume=1',{waitUntil:'domcontentloaded',timeout:45000})
 const bench=page.locator('.freestyle-bench'),actions=bench.locator('.freestyle-work-actions')
 await expect(bench).toBeVisible({timeout:30000})
 if(legacy){
  await expect(actions.getByRole('button',{name:'▶ Chạy',exact:true})).toBeDisabled()
  await expect(bench.locator('#freestyle-run-help')).toContainText('xác nhận lại vị trí cắm')
  await act(bench.getByRole('button',{name:'Lắp mạch 3D',exact:true}))
  await expect(bench.getByRole('region',{name:'Lắp mạch 3D',exact:true}).locator('canvas')).toBeVisible({timeout:25000})
  await act(bench.getByRole('button',{name:'Lắp mạch 2D',exact:true}))
  expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
  if(width===375){await bench.locator('#freestyle-run-help').scrollIntoViewIfNeeded();await page.screenshot({path:info.outputPath('recovery-before-confirmation.png')})}
 }
 const parts=bench.getByRole('tab',{name:/Thêm linh kiện/})
 if(!await parts.isVisible())await act(actions.getByRole('button',{name:'Mở bảng thao tác',exact:true}))
 await act(parts)
 const seat=page.locator('[aria-label^="Cắm "][aria-label$=" lên Adafruit #239"]')
 await act(seat.getByRole('button',{name:legacy?/^Dời /:'Cắm lên breadboard',exact:!legacy}))
 await act(seat.getByRole('button',{name:/^Xác nhận cắm /}))
 const board=bench.locator('[data-diagram-part="board"]')
 await expect(board).toHaveAttribute('data-board-seated','true')
 await expect(actions.getByRole('button',{name:'▶ Chạy',exact:true})).toBeEnabled()
 await act(actions.getByRole('button',{name:'▶ Chạy',exact:true}))
 await expect(bench.locator('.freestyle-engine')).toContainText('C++ rút gọn')
 await expect(bench.locator('[data-diagram-part="led1"]')).toHaveClass(/is-lit/,{timeout:12000})
 await expect(bench.locator('[data-diagram-part="led1"]')).not.toHaveClass(/is-lit/,{timeout:12000})
 await act(actions.getByRole('button',{name:'■ Dừng',exact:true}))
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1')))
 expect(saved.doc.wires).toEqual(doc.wires)
 expect(saved.doc.parts.find(p=>p.type==='board').boardProfile.aliases).toMatchObject({gnd:repro.c.groundPinId,ledOut:repro.c.outputPinId})
 const profile=saved.doc.parts.find(p=>p.type==='board').boardProfile
 expect(profile.adafruitTestPadRevision).toBe(doc.parts.find(p=>p.type==='board').boardProfile.adafruitTestPadRevision)
 expect(profile.adafruitTestPadSha256).toBe(doc.parts.find(p=>p.type==='board').boardProfile.adafruitTestPadSha256)
 await page.goto('/build/freestyle?resume=1',{waitUntil:'domcontentloaded',timeout:45000})
 await expect(board).toHaveAttribute('data-board-seated','true')
 await expect(actions.getByRole('button',{name:'▶ Chạy',exact:true})).toBeEnabled()
 const reopened=await page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1')))
 expect(reopened.doc.wires).toEqual(saved.doc.wires)
 expect(reopened.doc.parts.find(p=>p.type==='board').boardProfile).toEqual(profile)
 await info.attach('mounted-draft',{body:JSON.stringify({width,legacy,saved},null,2),contentType:'application/json'})
 })
})

})

// Real pointer/touch regression: invisible pin halos must leave visible connector bodies inspectable.
const bluePillUnboundContacts=['aux-j4-1','aux-j4-2','aux-j4-3','aux-j4-4','aux-j4-5','aux-j4-6','aux-j5-1','aux-j5-2','aux-j5-3','aux-j5-4']
for(const width of [1440,375])test.describe('BluePill body and pin inspection '+width,()=>{
 test.use({viewport:{width,height:1000},hasTouch:width===375,isMobile:width===375})
 test('boot prerequisites and unresolved SWD stay visible in both views',async({page},info)=>{
  test.setTimeout(180000)
  page.setDefaultTimeout(12000)
  await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort())
  await page.route('**/api/local-tools/**',r=>r.fulfill({status:404}))
  await page.addInitScript(()=>localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1})))
  await page.goto('/build/freestyle?board=stm32-blue-pill-f103',{waitUntil:'domcontentloaded',timeout:45000})
  const bench=page.locator('.freestyle-bench'),saved=()=>page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))
  const act=locator=>width===375?locator.tap():locator.click()
  await expect.poll(saved,{timeout:45000}).not.toBeNull()
  const before=await saved(),targets=[['component-j4','BOOT0 = 1 và BOOT1 = 0','J4'],['component-j5','SWDIO/PA13 và SWCLK/PA14','J5']]
  await expect(bench.getByRole('button',{name:'Xem Jumper BOOT0/BOOT1 (J4)',exact:true})).toBeVisible({timeout:30000})
  for(const[id,text,reference]of targets){
   const feature=bench.locator('[data-board-feature-2d="'+id+'"]').first()
   if(width===375)await feature.tap();else await feature.hover()
   const detail=bench.locator('[data-board-feature-info="'+id+'"]')
   await expect(detail).toContainText(text)
   await expect(detail).not.toContainText('chưa xác minh',{ignoreCase:true})
   await expect(detail).toContainText(reference)
   await feature.focus();await feature.press('Enter')
   await expect(detail).toContainText(text)
  }
  const pinList=bench.getByText('Nối bằng danh sách chân',{exact:true})
  await act(pinList)
  for(const id of bluePillUnboundContacts){
   const button=bench.locator('button[data-breadboard-control-endpoint="board:'+id+'"]')
   if(width===375)await button.tap();else{await button.focus();await button.press('Enter')}
   await expect(bench.locator('[data-board-pin-info]')).toHaveAttribute('data-board-pin-info',id)
   await expect(button).not.toHaveClass(/is-pending/)
  }
  expect(await saved()).toBe(before)
  await act(bench.getByRole('button',{name:'Lắp mạch 3D',exact:true}))
  const scene=bench.getByRole('region',{name:'Lắp mạch 3D',exact:true})
  await expect(scene.locator('canvas')).toBeVisible({timeout:25000})
  await act(scene.locator('.freestyle-feature-list summary'))
  const features=scene.getByRole('combobox',{name:'Chọn linh kiện hoặc nhóm CAD3D',exact:true})
  for(const[id,text]of targets){
   await features.selectOption(id)
   const detail=scene.locator('[data-board-feature-3d="'+id+'"]')
   await expect(detail).toContainText(text)
   await expect(detail).not.toContainText('chưa xác minh',{ignoreCase:true})
  }
  const list=scene.locator('.freestyle-pin-list').filter({has:page.locator('[role="group"][aria-label="Tất cả chân trong 3D"]')})
  await act(list.locator('summary'))
  const picker=scene.getByRole('group',{name:'Tất cả chân trong 3D',exact:true})
  for(const id of bluePillUnboundContacts){
   const button=picker.locator('[data-pin-key="board:'+id+'"]')
   if(width===375)await button.tap();else{await button.focus();await button.press('Enter')}
   await expect(button).toHaveAttribute('aria-pressed','true')
   await expect(scene.getByRole('button',{name:/^Nối dây tại/})).toBeDisabled()
  }
  expect(await saved()).toBe(before)
  await info.attach('inspection-scope',{body:JSON.stringify({width,touch:width===375,features:targets.map(t=>t[0]),lookupOnlyPins:bluePillUnboundContacts,unchangedDraft:true,scope:'2D pointer/touch and keyboard feature inspection, 3D feature selector, all10unresolved contacts selectable via UI lists in both views; no new binding or firmware execution.'},null,2),contentType:'application/json'})
 })
})


for(const boardId of ['raspberry-pi-pico-2','raspberry-pi-pico-2-h'])for(const width of [1440,375])test.describe('Pico2 projected-region preference '+boardId+' '+width,()=>{
 test.use({viewport:{width,height:1000},hasTouch:width===375,isMobile:width===375})
 test('native region shows its description while retaining overlap choices and selected-part recovery',async({page},info)=>{
  test.setTimeout(150000)
  await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort())
  await page.goto('/build/freestyle?board='+boardId,{waitUntil:'domcontentloaded',timeout:45000})
  const bench=page.locator('.freestyle-bench'),diagram=bench.locator('.breadboard-diagram')
  const mcu=diagram.locator('[data-board-feature-2d="component-rpi-rp2350a"]').first()
  await expect(mcu).toBeVisible({timeout:45000})
  const saved=()=>page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))
  await expect.poll(saved,{timeout:45000}).not.toBeNull()
  const before=await saved(),act=locator=>width===375?locator.tap():locator.click()
  if(width===375)await mcu.tap();else await mcu.hover()
  const detail=diagram.locator('[data-board-feature-info]')
  await expect(detail).toHaveAttribute('data-board-feature-info','component-rpi-rp2350a')
  await expect(detail).toContainText('RP2350')
  await act(detail.getByRole('button',{name:/^Xem các vùng chồng nhau/}))
  await expect(detail).toHaveAttribute('data-board-feature-info','overlap')
  await expect(detail.getByRole('button',{name:'Vi điều khiển RP2350',exact:true})).toBeVisible()
  await act(detail.getByRole('button',{name:'Vi điều khiển RP2350',exact:true}))
  await expect(detail).toHaveAttribute('data-board-feature-info','component-rpi-rp2350a')
  if(width===1440){
   await diagram.locator('[data-board-feature-2d="component-edac-690-005-298-486"]').first().hover()
   await expect(detail).toHaveAttribute('data-board-feature-info','component-edac-690-005-298-486')
   await detail.getByRole('button',{name:/^Xem các vùng chồng nhau/}).scrollIntoViewIfNeeded()
   await expect(detail).toHaveAttribute('data-board-feature-info','component-edac-690-005-298-486')
   await detail.getByRole('button',{name:/^Xem các vùng chồng nhau/}).click()
   await expect(detail).toHaveAttribute('data-board-feature-info','overlap')
   await mcu.hover()
   await expect(detail).toHaveAttribute('data-board-feature-info','component-rpi-rp2350a')
   await diagram.locator('[data-board-feature-2d="component-edac-690-005-298-486"]').first().hover()
   await expect(detail).toHaveAttribute('data-board-feature-info','component-edac-690-005-298-486')
   await page.mouse.move(5,5)
   await expect(detail).toHaveAttribute('data-board-feature-info','component-rpi-rp2350a')
  }
  await act(bench.getByRole('button',{name:'Lắp mạch 3D',exact:true}))
  const scene=bench.getByRole('region',{name:'Lắp mạch 3D',exact:true})
  await expect(scene.locator('canvas')).toBeVisible({timeout:30000})
  await expect(scene.locator('[data-board-feature-3d="component-rpi-rp2350a"]')).toBeVisible()
  await act(bench.getByRole('button',{name:'Lắp mạch 2D',exact:true}))
  await expect(diagram.locator('[data-board-feature-info="component-rpi-rp2350a"]')).toBeVisible({timeout:30000})
  await act(diagram.getByRole('button',{name:'Đóng thông tin trên board',exact:true}))
  await expect(diagram.locator('[data-board-feature-info]')).toHaveCount(0)
  expect(await saved()).toBe(before)
  await info.attach('region-preference-scope',{body:JSON.stringify({boardId,width,touch:width===375,preferred:'component-rpi-rp2350a',overlapCandidatesRetained:true,draftUnchanged:true,limits:'Source projection regions;not physical occlusion,role validation,electrical or firmware proof.'}),contentType:'application/json'})
 })
})

for(const view of ['2D','3D'])test('first native list entry in '+view+' previews without requiring a second mouse move',async({page},info)=>{
 test.setTimeout(120000)
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort())
 await page.addInitScript(()=>{window.__firstPinListMove=undefined;document.addEventListener('pointermove',e=>{if(window.__firstPinListMove)return;const n=e.target.closest?.('button[data-breadboard-control-endpoint],button[data-pin-key]');if(n)window.__firstPinListMove={x:e.clientX,y:e.clientY,mx:e.movementX,my:e.movementY,key:n.getAttribute('data-breadboard-control-endpoint')??n.getAttribute('data-pin-key')}},true)})
 await page.goto('/build/freestyle?board=esp32-devkit&part=led',{waitUntil:'domcontentloaded',timeout:45000})
 const bench=page.locator('.freestyle-bench'),saved=()=>page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))
 await expect.poll(saved,{timeout:45000}).not.toBeNull();const before=await saved()
 if(view==='3D'){const button=bench.getByRole('button',{name:'Lắp mạch 3D',exact:true});await button.focus();await button.press('Enter')}
 const scope=bench.getByRole('region',{name:view==='3D'?'Lắp mạch 3D':'Lắp mạch trên breadboard',exact:true})
 const summary=scope.getByText(view==='2D'?/^Nối bằng danh sách chân/:/^Chọn chân trong 3D/)
 await summary.focus();await summary.press('Enter')
 const target=scope.locator('button['+(view==='2D'?'data-breadboard-control-endpoint':'data-pin-key')+'="board:right-2"]')
 await target.hover()
 try{await expect(scope.locator('.freestyle-inspection-info strong').first()).toContainText('GND · J2.2')}
 finally{await info.attach('first-native-list-move',{body:JSON.stringify(await page.evaluate(()=>window.__firstPinListMove)??null),contentType:'application/json'})}
 await expect(bench.getByText(/^Đang nối từ/)).toHaveCount(0)
 expect(await saved()).toBe(before)
})

for (const width of [1440, 375]) test.describe('PCB layer hit at ' + width, () => {
  test.use({ viewport: { width, height: 1000 }, hasTouch: width === 375, isMobile: width === 375 })
  for (const variant of ['2', '2-h', 'w']) test('overlapping board layers remain selectable on Pico ' + variant, async ({ page }) => {
    const prefix = 'component-rpi-pico' + variant.replace('-', '')
    const layer = variant === 'w' ? 'component-soldermask-bottom' : prefix + '-silkscreen'
    const behind = variant === 'w' ? ['component-soldermask-top', 'component-dielectric']
      : [prefix + '-pad', prefix + '-pcb', prefix + '-soldermask', ...(variant === '2-h' ? ['component-mtconn-jtp254dl36-220sb1n15'] : [])]
    await page.goto('/build/freestyle?board=raspberry-pi-pico-' + variant, { waitUntil: 'domcontentloaded' })
    const bench = page.locator('.freestyle-bench')
    const diagram = bench.locator('.breadboard-diagram')
    const target = diagram.locator('[data-board-feature-2d="' + layer + '"]').first()
    const card = diagram.locator('[data-board-feature-info]')
    const saved = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
    await expect(target).toBeVisible({ timeout: 45000 })
    await expect.poll(saved).toBeTruthy()
    const original = await saved()
    await target.scrollIntoViewIfNeeded()
    const point = await target.evaluate((el, behind) => {
      const box = el.getBoundingClientRect()
      for (let y = Math.ceil(box.top + 3); y < box.bottom - 3; y += 4) {
        for (let x = Math.ceil(box.left + 3); x < box.right - 3; x += 4) {
          if (document.elementFromPoint(x, y) !== el) continue
          const ids = document.elementsFromPoint(x, y).map(item => item.getAttribute('data-board-feature-2d'))
          if (behind.every(id => ids.includes(id))) return { x, y }
        }
      }
      return null
    }, behind)
    expect(point, 'actual projected region above the other CAD boxes').toBeTruthy()
    if (width === 375) await page.touchscreen.tap(point.x, point.y)
    else await page.mouse.move(point.x, point.y)
    await expect(card).toHaveAttribute('data-board-feature-info', layer, { timeout: 3000 })
    await expect(card).toContainText(variant === 'w' ? 'soldermask' : 'silkscreen')
    const activate = button => width === 375 ? button.tap() : button.click()
    await activate(card.getByRole('button', { name: /^Xem các vùng chồng nhau/ }))
    const picker = diagram.locator('.freestyle-feature-list select')
    for (const id of [layer, ...behind]) {
      const name = await picker.locator('option[value="' + id + '"]').textContent()
      const button = card.getByRole('button', { name: name.trim(), exact: true })
      await expect(button).toBeVisible()
      if (id === behind.at(-1)) await activate(button)
    }
    await expect(card).toHaveAttribute('data-board-feature-info', behind.at(-1))
    await target.focus()
    await page.keyboard.press('Enter')
    await expect(picker).toHaveValue(layer)
    await activate(bench.getByRole('button', { name: 'Lắp mạch 3D', exact: true }))
    const scene = bench.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    await expect(scene.locator('[data-board-feature-3d="' + layer + '"]')).toBeVisible({ timeout: 30000 })
    await activate(bench.getByRole('button', { name: 'Lắp mạch 2D', exact: true }))
    await expect(card).toHaveAttribute('data-board-feature-info', layer)
    expect(await saved()).toBe(original)
  })
})
