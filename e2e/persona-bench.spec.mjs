import { test, expect } from '@playwright/test'

// The board area shifts while the page loads; measure a target only once it stops moving.
async function settled(target) {
  let last = ''
  await expect.poll(async () => {
    const now = JSON.stringify(await target.boundingBox()), still = now === last
    last = now
    return still
  }, { intervals: [300] }).toBe(true)
}

const stage = page => page.locator('.freestyle-stage')
const run = page => page.locator('.freestyle-work-actions').getByRole('button', { name: '▶ Chạy', exact: true })
test.beforeEach(async ({page}) => {
  // These cases exercise the local educational interpreter, not installed toolchains.
  await page.route('**/api/local-tools/**', route => route.fulfill({status:404}))
})

for (const width of [375, 1440]) test.describe(`loose parts on a ${width}px bench`, () => {
  test.use({ hasTouch: width === 375, isMobile: width === 375, viewport: { width, height: 900 } })
  const parts = [
    { id: 'loose-led', type: 'led', mount: { kind: 'bench', lane: 'right', order: 0 } },
    { id: 'loose-resistor', type: 'resistor', mount: { kind: 'bench', lane: 'right', order: 1 } },
  ]

  test('a bench with only loose parts opens on the parts and preserves old wire bends', async ({ page }) => {
    const raw = withWire => JSON.stringify({ version: 1, boardId: '', language: 'cpp', code: '', updatedAt: '2026-12-07T00:00:00.000Z',
      pinMap: { ledOut: 23, input: 19, trig: 5, echo: 18, seg0: 13, seg1: 14, seg2: 27, seg3: 26, seg4: 25, seg5: 33, seg6: 32 },
      doc: { schema: 2, lessonId: 'freestyle', breadboards: [], parts,
        wires: withWire ? [{ id: 'upper-bend', from: { kind: 'pin', partId: 'loose-led', pinId: 'anode' }, to: { kind: 'pin', partId: 'loose-resistor', pinId: 'a' } }] : [],
        expect: { partCount: 2, wireCount: withWire ? 1 : 0, netCount: withWire ? 1 : 0 } },
      ...(withWire ? { wireLayout: { 'upper-bend': { x: 132, y: 104 } } } : {}),
    })
    const draft = raw(false)
    await page.addInitScript(draft => {
      if (!localStorage.getItem('machmo-freestyle-v1')) localStorage.setItem('machmo-freestyle-v1', draft)
      localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 }))
    }, draft)
    await page.goto('/build/freestyle?resume=1')
    const frame = page.getByRole('region', { name: 'Khung mạch 2D có thể cuộn và thu phóng' })
    const svg = frame.locator('svg.breadboard-diagram-svg')
    const led = svg.locator('[data-diagram-part="loose-led"] .diagram-led-body')
    await frame.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await settled(led)
    const hit = await led.evaluate(element => {
      const rect = element.getBoundingClientRect()
      const x = Math.round(rect.x + rect.width / 2), y = Math.round(rect.y + rect.height / 2)
      const frame = element.closest('.breadboard-diagram-scroll')
      return { x, y, scrollTop: frame.scrollTop, part: document.elementFromPoint(x, y)?.closest('[data-diagram-part]')?.getAttribute('data-diagram-part') }
    })
    expect(hit.scrollTop).toBe(0)
    expect(hit.part).toBe('loose-led')
    if (width === 375) await page.touchscreen.tap(hit.x, hit.y)
    else await page.mouse.click(hit.x, hit.y)
    const popup = page.locator('.circuit-part-popup')
    await expect(popup.locator('h3 small')).toHaveText('loose-led')
    expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(draft)

    const wiredDraft = raw(true)
    await page.evaluate(draft => localStorage.setItem('machmo-freestyle-v1', draft), wiredDraft)
    await page.reload()
    await page.getByRole('button', { name: 'Vừa khung 2D' }).click()
    const path = svg.locator('[data-diagram-wire="upper-bend"] .diagram-wire-color')
    await expect(path).toHaveAttribute('d', /L 132 104 L/)
    const bendVisible = await path.evaluate(element => {
      const visible = element.closest('.breadboard-diagram-scroll').getBoundingClientRect()
      const position = new DOMPoint(132, 104).matrixTransform(element.getScreenCTM())
      return position.x >= visible.left && position.x <= visible.right && position.y >= visible.top && position.y <= visible.bottom
    })
    expect(bendVisible).toBe(true)
    expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(wiredDraft)
  })
})

test.describe('touch wiring on the mobile bench', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 812 } })

  test('touching a small component body opens its details without selecting a neighboring pin', async ({ page }) => {
    const raw = JSON.stringify({ version: 1, boardId: '', language: 'cpp', code: '', updatedAt: '2026-12-07T00:00:00.000Z',
      pinMap: { ledOut: 23, input: 19, trig: 5, echo: 18, seg0: 13, seg1: 14, seg2: 27, seg3: 26, seg4: 25, seg5: 33, seg6: 32 },
      doc: { schema: 2, lessonId: 'freestyle', breadboards: [], wires: [], expect: { partCount: 1, wireCount: 0, netCount: 0 },
        parts: [{ id: 'converter', type: 'tps62160-r3', mount: { kind: 'bench', lane: 'right', order: 0 } }] },
    })
    await page.addInitScript(raw => {
      localStorage.setItem('machmo-freestyle-v1', raw)
      localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 }))
    }, raw)
    await page.goto('/build/freestyle?resume=1')
    const body = page.locator('[data-diagram-part="converter"] .diagram-part-body-control')
    await body.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await settled(body)
    const hit = await body.evaluate(element => {
      const rect = element.querySelector('rect').getBoundingClientRect()
      for (const u of [.5, .4, .6, .25, .75]) for (const v of [.5, .4, .6, .25, .75]) {
        const x = Math.round(rect.x + rect.width * u), y = Math.round(rect.y + rect.height * v)
        if (document.elementFromPoint(x, y)?.closest('.diagram-part-body-control') === element) return { x, y }
      }
      return null
    })
    expect(hit).toBeTruthy()
    await page.touchscreen.tap(hit.x, hit.y)
    await expect(page.locator('.circuit-part-popup h3 small')).toHaveText('converter')
    await expect(page.getByRole('status', { name: 'Thông tin chân linh kiện rời' })).toHaveCount(0)
    expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
  })

  test('touch places and moves components, then wires an ESP32 LED without changing endpoint IDs', async ({ page }) => {
    test.setTimeout(120000)
    await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
    await page.goto('/build/freestyle?board=esp32-devkit')
    const partsTab = page.getByRole('tab', { name: /Thêm linh kiện/ })
    await partsTab.tap()
    await page.getByRole('button', { name: 'Thêm breadboard', exact: true }).tap()
    await page.getByRole('button', { name: 'Thêm Điện trở 220 Ω', exact: true }).tap()
    const addLed = page.getByRole('button', { name: 'Thêm LED', exact: true })
    if (!await addLed.isVisible()) await partsTab.tap()
    await addLed.tap({ timeout: 12000 })
    await page.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).tap()
    await page.getByRole('button', { name: 'Vừa khung 2D', exact: true }).tap()
    const svg = page.locator('.breadboard-diagram-svg')
    await expect(svg.locator('[data-diagram-part="led1"]')).toBeVisible()
    await expect(svg.locator('[data-diagram-wire]')).toHaveCount(0)
    const readDoc = () => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1')).doc)
    const initialMount = (await readDoc()).parts.find(part => part.id === 'resistor1').mount
    await svg.locator('[data-diagram-part="resistor1"] .diagram-resistor-body').tap()
    await page.locator('.circuit-part-popup').getByRole('button', { name: 'Di chuyển', exact: true }).tap()
    await svg.locator('[data-circuit-endpoint="bb1:19f"]').tap()
    const movedMount = (await readDoc()).parts.find(part => part.id === 'resistor1').mount
    expect(movedMount).toMatchObject({ kind: 'breadboard', col: 19 })
    expect(movedMount).not.toEqual(initialMount)

    const getPoint = async key => svg.locator(`[data-circuit-endpoint="${key}"]`).evaluate(element => {
      const bounds = element.getBBox()
      const point = new DOMPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2).matrixTransform(element.getScreenCTM())
      const hit = document.elementFromPoint(point.x, point.y)?.closest('[data-circuit-endpoint]')
      return { x: point.x, y: point.y, hit: hit?.getAttribute('data-circuit-endpoint') }
    })
    const touch = await page.context().newCDPSession(page)
    const dispatch = (type, touchPoints) => touch.send('Input.dispatchTouchEvent', { type, touchPoints })
    const connections = [['board:right-15', 'resistor1:a'], ['resistor1:b', 'led1:anode'], ['led1:cathode', 'board:left-2']]
    for (const [index, [start, end]] of connections.entries()) {
      const from = await getPoint(start), to = await getPoint(end)
      expect(from.hit).toBe(start)
      expect(to.hit).toBe(end)
      await dispatch('touchStart', [{ x: from.x, y: from.y }])
      for (let step = 1; step <= 10; step++) {
        await dispatch('touchMove', [{ x: from.x + (to.x - from.x) * step / 10, y: from.y + (to.y - from.y) * step / 10 }])
      }
      await dispatch('touchEnd', [])
      await expect(svg.locator('[data-diagram-wire]')).toHaveCount(index + 1)
    }
    await touch.detach()
    const saved = (await readDoc()).wires
    const pinKey = ({ kind, partId, pinId }) => kind === 'pin' && `${partId}:${pinId}`
    expect(saved.map(wire => [pinKey(wire.from), pinKey(wire.to)])).toEqual(connections)

    await page.getByRole('tab', { name: /Viết code & Chạy/ }).tap()
    await page.getByLabel('Mã nguồn Arduino C++').fill('void setup(){pinMode(23,OUTPUT);}\nvoid loop(){digitalWrite(23,HIGH);delay(550);digitalWrite(23,LOW);delay(550);}')
    await run(page).tap()
    const led = svg.locator('[data-diagram-part="led1"]')
    await expect(led).toHaveClass(/is-lit/, { timeout: 20000 })
    await expect(led).not.toHaveClass(/is-lit/)
    await page.locator('.freestyle-work-actions').getByRole('button', { name: '■ Dừng', exact: true }).tap()
    await page.goto('/build/freestyle?resume=1')
    await expect(svg.locator('[data-diagram-wire]')).toHaveCount(3, { timeout: 15000 })
    const restored = await readDoc()
    expect(restored.wires).toEqual(saved)
    expect(restored.parts.find(part => part.id === 'resistor1').mount).toEqual(movedMount)
    await svg.locator('[data-circuit-endpoint="board:right-15"]').tap()
    await expect(page.locator('[data-board-pin-info="right-15"]')).toContainText('D23')
    expect((await readDoc()).wires).toEqual(saved)
  })
})

for (const width of [375, 1440]) test(`Hỏi Mở describes the visible bench wiring in user-facing terms at ${width}px`, async ({ page }) => {
  test.setTimeout(60000)
  await page.setViewportSize({ width, height: 900 })
  await page.goto('/build/freestyle?board=arduino-uno-r3')
  await page.getByRole('button', { name: 'Dựng mạch mẫu', exact: true }).click()
  await expect(page.locator('[data-diagram-wire]')).toHaveCount(4)
  const saved = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  const guide = page.getByRole('dialog', { name: 'Mở — bạn đồng hành học điện tử' })
  const askAboutCircuit = page.getByRole('button', { name: 'Hỏi Mở về mạch này', exact: true })
  if (!await askAboutCircuit.isVisible()) await page.getByText('Mạch & tệp', { exact: true }).click()
  await askAboutCircuit.click()
  await guide.getByRole('button', { name: 'Tìm câu trả lời', exact: true }).click()
  const answer = guide.locator('.guide-results')
  await expect(answer.getByRole('heading', { name: 'Kiểm tra mạch đang lắp' })).toBeVisible()
  await expect(answer).toContainText('4 dây nối')
  await expect(answer).toContainText('Board D13 ↔ Breadboard lỗ 4e')
  await expect(answer).toContainText('Board GND ↔ Breadboard ray dưới −, lỗ 1')
  await expect(answer).not.toContainText('board:ledOut')
  await guide.getByRole('button', { name: 'Đang làm', exact: true }).click()
  await expect(guide.getByRole('region', { name: 'Ngữ cảnh đang làm' })).toContainText('Board D13 ↔ Breadboard lỗ 4e')
  await guide.getByRole('button', { name: 'Hỏi đáp', exact: true }).click()
  await expect(answer).toContainText('Board D13 ↔ Breadboard lỗ 4e')
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(saved)
})

test('desktop bench keeps its full width and offers the tour from Help', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/build/freestyle')
  const invite = page.getByRole('complementary', { name: 'Hướng dẫn cho người mới' })
  await expect(page.locator('.freestyle-bench')).toBeVisible({timeout:20000})
  await expect(invite).toHaveCount(0)
  const bench = await page.locator('.freestyle-bench').boundingBox()
  expect(bench.width).toBeGreaterThan(1300)
  await page.getByRole('button', { name: 'Trợ giúp', exact: true }).click()
  await page.getByRole('button', { name: /Hướng dẫn trang này/ }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('mobile sample loading reveals a complete overview and retains explicit working zoom', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/build/freestyle?board=arduino-uno-r3')
  await page.getByRole('tab', { name: /Chọn board/ }).click()
  await expect(stage(page)).toBeHidden()
  await page.getByRole('button', { name: 'Dựng mạch mẫu', exact: true }).click()
  await expect(stage(page)).toBeVisible()
  await expect(stage(page)).toBeFocused()
  const svg = stage(page).locator('.breadboard-diagram-svg')
  await expect(svg).toHaveAttribute('data-fit', 'true')
  const bounds = await stage(page).boundingBox(), drawing = await svg.boundingBox()
  expect(drawing.width).toBeLessThanOrEqual(bounds.width)
  await stage(page).getByRole('button', { name: 'Phóng to mạch 2D', exact: true }).click()
  await expect(svg).toHaveAttribute('data-fit', 'false')
  expect((await svg.boundingBox()).width).toBeGreaterThan(bounds.width)
  await stage(page).getByRole('button', { name: 'Vừa khung 2D', exact: true }).click()
  await expect(svg).toHaveAttribute('data-fit', 'true')
})

test('running keeps the assembly unobstructed and waveform measurement remains explicitly available', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/build/freestyle?board=arduino-uno-r3')
  await page.getByRole('button', { name: 'Dựng mạch mẫu', exact: true }).click()
  await run(page).click()
  await expect(page.getByRole('tab', { name: /Quan sát/ })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('.tw-free-trace')).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Cửa sổ dạng sóng' })).toHaveCount(0)
  await expect(page.getByRole('tablist', { name: 'Bảng thao tác mạch' })).toBeVisible()
  await page.getByRole('button', { name: 'Dạng sóng', exact: true }).click()
  await expect(page.locator('.freestyle-waveform [data-wave-pin="13"] path.freestyle-wave-path')).toHaveAttribute('d', /V18.*V54|V54.*V18/, { timeout: 20000 })
  await expect(page.getByRole('slider', { name: /^Con trỏ A/ })).toBeVisible()
})

test('short and missing-resistor diagnostics remain visible outside the observation panel', async ({ page }) => {
  await page.goto('/build/freestyle')
  // Real document fixtures and runtime, no electrical-model or canvas mocks.
  await page.evaluate(async () => {
    const fs = await import('/src/lib/freestyle/freestyleCircuit.ts')
    const workspace = fs.defaultFreestyleWorkspace('arduino-uno-r3')
    const resistor = workspace.doc.parts.find(part => part.type === 'resistor')
    const led = workspace.doc.parts.find(part => part.type === 'led')
    workspace.doc = fs.removePartAndWires(workspace.doc, resistor.id)
    const pin = (partId, pinId) => ({ kind: 'pin', partId, pinId })
    workspace.doc = fs.addFreestyleWire(workspace.doc, pin('board', 'ledOut'), pin(led.id, 'anode'))
    workspace.doc = fs.addFreestyleWire(workspace.doc, pin('board', 'vcc'), pin('board', 'gnd'))
    workspace.code = 'void setup(){pinMode(13,OUTPUT);Serial.begin(9600);}\nvoid loop(){digitalWrite(13,HIGH);Serial.println("LED: BAT");delay(500);digitalWrite(13,LOW);Serial.println("LED: TAT");delay(500);}'
    if (!fs.parseFreestyleWorkspace(JSON.stringify(workspace))) throw new Error('Invalid reproduction document')
    localStorage.setItem('machmo-freestyle-v1', JSON.stringify(workspace))
  })
  await page.reload()
  await page.getByRole('button', { name: 'Mở bản nháp đã lưu', exact: true }).click()
  // The next-step bar names the first problem; the overview lists every one.
  const next = page.locator('.bench-next')
  const warnings = page.locator('.tw-free-overview details')
  await expect(next).toBeVisible()
  await expect(next).toContainText('Nối tắt nguồn')
  await expect(warnings).toContainText('Nối tắt nguồn')
  await expect(warnings).toContainText('thiếu điện trở')
  await run(page).click()
  await expect(next).toBeVisible()
  await expect(next).toContainText('Nối tắt nguồn')
  await expect(warnings).toContainText('Nối tắt nguồn')
  await expect(warnings).toContainText('thiếu điện trở')
  await expect(page.getByLabel('Đầu ra Serial')).toContainText('LED: BAT')
  await expect(page.getByLabel('Đầu ra Serial')).toContainText('LED: TAT')
  await expect(warnings).toContainText('thiếu điện trở')
})

test('topology warnings stay visible when an existing Uno HEX runs with the circuit', async ({ page }) => {
  // Seed before the app mounts. Mixing live dev-page imports with a second full
  // navigation can invalidate optimized modules while the fixture is loading.
  const { createServer } = await import('vite')
  const fixtureServer = await createServer({ configFile: 'vite.config.ts', envDir: false, cacheDir: '.tmp/verification-vite-cache', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  let raw
  try {
    const fs = await fixtureServer.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts')
    const workspace = fs.defaultFreestyleWorkspace('arduino-uno-r3')
    const resistor = workspace.doc.parts.find(part => part.type === 'resistor')
    const led = workspace.doc.parts.find(part => part.type === 'led')
    workspace.doc = fs.removePartAndWires(workspace.doc, resistor.id)
    workspace.doc = fs.addFreestyleWire(workspace.doc, { kind: 'pin', partId: 'board', pinId: 'ledOut' }, { kind: 'pin', partId: led.id, pinId: 'anode' })
    const logic = fs.placePart(workspace.doc, 'sn74hc08-r1')
    if (!logic.partId) throw new Error(logic.error)
    workspace.doc = logic.doc
    for (const [role, terminal] of [['vcc', 'vcc'], ['gnd', 'gnd'], ['ledOut', '1a'], ['vcc', '1b']]) {
      workspace.doc = fs.addFreestyleWire(workspace.doc, { kind: 'pin', partId: 'board', pinId: role }, { kind: 'pin', partId: logic.partId, pinId: terminal })
    }
    const { compileCoupledCircuit } = await fixtureServer.ssrLoadModule('/src/lib/freestyle/coupledCircuit.ts')
    const compiled = compileCoupledCircuit(workspace.doc, workspace.boardId, workspace.pinMap)
    if (!compiled.ok) throw new Error(compiled.issues.join('; '))
    if (!fs.parseFreestyleWorkspace(JSON.stringify(workspace))) throw new Error('Invalid topology fixture')
    raw = JSON.stringify(workspace)
  } finally { await fixtureServer.close() }
  await page.addInitScript(value => {
    localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 }))
    localStorage.setItem('machmo-freestyle-v1', value)
  }, raw)
  await page.goto('/build/freestyle?resume=1')
  await expect(page.locator('.freestyle-bench')).toBeVisible({ timeout: 20000 })
  // The next-step bar names the first problem; the overview lists every one.
  const next = page.locator('.bench-next')
  const warnings = page.locator('.tw-free-overview details')
  await expect(warnings).toContainText('thiếu điện trở')
  await page.getByRole('tab', { name: /Viết code/ }).click()
  const controls = page.locator('details').filter({ has: page.locator('summary', { hasText: 'Firmware HEX và mạch số Uno' }) })
  await controls.locator('summary').click()
  await controls.getByRole('button', { name: 'Mở HEX Blink Arduino Uno có sẵn', exact: true }).click()
  await expect(controls.getByRole('button', { name: 'Chạy HEX cùng mạch', exact: true })).toBeEnabled()
  await controls.getByRole('button', { name: 'Chạy HEX cùng mạch', exact: true }).click()
  await expect(page.getByRole('tab', { name: /Quan sát/ })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('button', { name: '■ Dừng', exact: true }).first()).toBeVisible()
  await expect(warnings).toContainText('thiếu điện trở')
})

for (const custom of [false, true]) test(`seating S3 keeps code and approved LED pin consistent (${custom ? 'edited' : 'sample'})`, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  await page.goto('/build/freestyle')
  const fixture = await page.evaluate(async custom => {
    const fs = await import('/src/lib/freestyle/freestyleCircuit.ts')
    const seats = await import('/src/lib/c49BoardMount.ts')
    const edits = await import('/src/lib/circuitDocEdits.ts')
    let state = fs.workspaceWithFreestyleBoard(fs.blankFreestyleWorkspace(), 'esp32-s3-devkitc-1')
    state.doc = fs.withFreestyleBreadboard(state.doc, seats.C49_SPEC)
    state.sampleId = 'blink'
    state.code = fs.sampleCode('blink', state.boardId, state.language, state.pinMap) + (custom ? '// my code\n' : '')
    const profile = seats.getC49R2Profile(state.boardId)
    const r = fs.placePart(state.doc, 'resistor', { col: 39, row: 2 })
    const led = fs.placePart(r.doc, 'led', { col: 49, row: 2 })
    if (!r.partId || !led.partId) throw Error('Cannot place LED fixture')
    state.doc = edits.setPartValue(led.doc, r.partId, { ohm: profile.acceptanceCircuit.seriesOhms }).doc
    const { withBoardPinProfile } = await import('/src/lib/boardCircuitPins.ts')
    const { freestylePresentation } = await import('/src/lib/freestyle/freestylePresentation.ts')
    state.doc = withBoardPinProfile(state.doc, state.boardId, freestylePresentation(state.boardId, state.pinMap, state.doc).pinAnchors)
    localStorage.setItem('machmo-freestyle-v1', JSON.stringify(state))
    return { code: state.code, resistor: r.partId, led: led.partId, circuit: profile.acceptanceCircuit }
  }, custom)
  await page.goto('/build/freestyle?resume=1')
  await page.getByRole('tab', { name: /Thêm linh kiện/ }).click()
  const seat = page.locator('[aria-label^="Cắm "][aria-label$=" lên Adafruit #239"]')
  await seat.getByRole('button', { name: 'Cắm lên breadboard', exact: true }).click()
  await seat.getByRole('button', { name: /^Xác nhận cắm / }).click()
  await expect.poll(() => page.evaluate(async () => {
    const fs = await import('/src/lib/freestyle/freestyleCircuit.ts')
    return Boolean(fs.parseFreestyleWorkspace(localStorage.getItem('machmo-freestyle-v1')))
  })).toBe(true)
  await page.getByRole('tab', { name: /Viết code/ }).click()
  const editor = page.getByRole('textbox', { name: 'Mã nguồn Arduino C++', exact: true })
  if (custom) {
    await expect(editor).toHaveValue(fixture.code)
    await expect(page.getByRole('status').filter({ hasText: 'code của bạn được giữ nguyên' })).toBeVisible()
  } else {
    await expect(editor).toHaveValue(fixture.code.replace('LED = 4;', 'LED = 6;'))
    await page.getByRole('button', { name: 'Hoàn tác mạch', exact: true }).click()
    await expect(editor).toHaveValue(fixture.code)
    await expect(page.locator('[data-diagram-part="board"]')).toHaveAttribute('data-board-seated', 'false')
    await page.getByRole('button', { name: 'Làm lại mạch', exact: true }).click()
    await expect(editor).toHaveValue(fixture.code.replace('LED = 4;', 'LED = 6;'))
    await expect(page.locator('[data-diagram-part="board"]')).toHaveAttribute('data-board-seated', 'true')
    await page.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).click()
    await page.getByRole('button', { name: 'Vừa khung 2D', exact: true }).click()
    const endpoint = key => page.locator(`.breadboard-diagram-svg [data-diagram-endpoint="${key}"]`)
    for (const [a, b] of [[fixture.circuit.defaultOutputHole, `${fixture.resistor}:a`], [`${fixture.resistor}:b`, `${fixture.led}:anode`], [`${fixture.led}:cathode`, fixture.circuit.defaultReturnHole]]) {
      await endpoint(a).click(); await endpoint(b).click()
    }
    await run(page).click()
    await expect(page.locator(`.breadboard-diagram-svg [data-diagram-part="${fixture.led}"]`)).toHaveClass(/is-lit/)
    await expect(page.getByLabel('Đầu ra Serial')).toContainText('LED: BAT')
  }
})

test('undoing and redoing a visual wire bend preserves the active simulation and serial', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  await page.goto('/build/freestyle?board=arduino-uno-r3')
  await page.getByRole('button', { name: 'Dựng mạch mẫu', exact: true }).click()
  await page.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).click()
  await run(page).click()
  const stop = page.locator('.freestyle-work-actions').getByRole('button', { name: '■ Dừng', exact: true })
  const serial = page.getByLabel('Đầu ra Serial')
  await expect(serial).toContainText('Bat dau nhay LED')
  const wire = page.locator('[data-diagram-wire="w1"]')
  await wire.press('Enter')
  const path = wire.locator('path').last()
  const original = await path.getAttribute('d')
  await page.getByRole('button', { name: /Chỉnh đường đi dây w1/ }).press('ArrowDown')
  await expect(path).not.toHaveAttribute('d', original)
  const bent = await path.getAttribute('d')
  for (const [action, expected] of [['Hoàn tác mạch', original], ['Làm lại mạch', bent]]) {
    await page.getByRole('button', { name: action, exact: true }).click()
    await expect(path).toHaveAttribute('d', expected)
    await expect(stop).toBeVisible()
    await expect(serial).toContainText('Bat dau nhay LED')
  }
})
