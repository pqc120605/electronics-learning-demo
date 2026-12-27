import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'

// Local-only regression isolation: never compile on an external service.
test.beforeEach(async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort())
 await page.route('**/api/local-tools/**',route=>route.fulfill({status:404,body:'Local-only test: no tool service'}))
})

const config = JSON.parse(readFileSync(new URL('../docs/research/2026-11-29-c49-direct-board-mount-r2-proposal.json', import.meta.url)))
// Historical R2 proposal bytes stay immutable; new C3 seats explicitly select approved R5.
const correctionR5=JSON.parse(readFileSync(new URL('../src/data/xiaoC3PinCorrectionR5.json', import.meta.url)))
const workingProfiles=config.profiles.map(profile=>profile.workspaceBoardId==='seeed-xiao-esp32c3' ? {...profile,
  contacts:correctionR5.seating.contacts.map(contact=>[contact.pinId,contact.columnOffset,contact.occupiedRow,contact.freeSameStripRow,contact.localPthMm]),
  acceptanceCircuit:correctionR5.seating.acceptanceCircuit} : profile)
const moveCoverage = new Set(['seeed-xiao-esp32-s3', 'arduino-nano-classic', 'raspberry-pi-pico',
  'adafruit-feather-esp32-s3-tft-5483', 'esp32-s2-devkitc-1', 'stm32-blue-pill-f103'])

for (const width of [1440, 375]) for (const profile of workingProfiles) {
  test(`${profile.boardId} mounted LED circuit at ${width} px`, async ({ page }, testInfo) => {
    test.setTimeout(110_000)
    page.setDefaultTimeout(12_000)
    await page.setViewportSize({ width, height: 900 })
    await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
    await page.goto('/build/freestyle')
    const choice = page.locator(`input[name="freestyle-board"][value="${profile.workspaceBoardId}"]`)
    await choice.press('Space', { timeout: 25_000 })
    await expect(choice).toBeChecked()
    await page.getByRole('tab', { name: /Thêm linh kiện/ }).click()
    await page.getByLabel('Mẫu breadboard').selectOption(config.breadboard.spec)

    const seat = page.locator('[aria-label^="Cắm "][aria-label$=" lên Adafruit #239"]')
    const column = seat.getByLabel(/^Cột đầu của /)
    const confirm = seat.getByRole('button', { name: /^Xác nhận cắm / })
    const parts = page.getByRole('tab', { name: /Thêm linh kiện/ })
    const view2d = page.getByRole('button', { name: 'Lắp mạch 2D' })
    const view3d = page.getByRole('button', { name: 'Lắp mạch 3D' })
    const svg = page.locator('.breadboard-diagram-svg')
    const endpoint = id => svg.locator(`[data-diagram-endpoint="${id}"]`)
    const board = svg.locator('[data-diagram-part="board"]')
    const fit = page.getByRole('button', { name: 'Vừa khung 2D' })
    const wires = svg.locator('[data-diagram-wire]')
    const { acceptanceCircuit: c, placement: p } = profile
    await seat.getByRole('button', { name: 'Cắm lên breadboard' }).click()
    await expect(svg.locator('[data-board-seat-preview] circle')).toHaveCount(profile.contacts.length)
    await column.fill(String(p.allowedFirstColumnsInclusive[1] + 1))
    await expect(confirm).toBeDisabled()
    await column.fill(String(p.defaultColumn))
    await confirm.press('Enter')
    await expect(board).toHaveAttribute('data-board-seated', 'true')
    await expect(svg.locator('[data-seated-hole]')).toHaveCount(profile.contacts.length)
    await expect(endpoint('board:' + c.outputPinId)).toHaveAttribute('data-exposed-hole', c.defaultOutputHole)
    const art = board.locator('image').first()
    await expect(art).toBeVisible()
    // The Pico workspace art is the approved higher-contrast copy of its reference image.
    await expect(art).toHaveAttribute('href', profile.workspaceBoardId === 'raspberry-pi-pico'
      ? '/board-reference/workspace/pico-r3-contrast.png' : profile.model.topImagePath.slice('public'.length))
    // Rotation is inherited from the board-art group, not duplicated on the image.
    const basis = await art.evaluate(image => { const m=image.getCTM(); if(!m)throw Error('Image transform unavailable');const x=Math.hypot(m.a,m.b),y=Math.hypot(m.c,m.d);return [m.a/x,m.b/x,m.c/y,m.d/y] })
    const radians = ((360-p.rotationDeg)%360)*Math.PI/180
    for(const [index,expected]of [Math.cos(radians),Math.sin(radians),-Math.sin(radians),Math.cos(radians)].entries())expect(basis[index]).toBeCloseTo(expected,5)

    if (moveCoverage.has(profile.boardId)) {
      await parts.click()
      await seat.getByRole('button', { name: /^Dời / }).click()
      await column.fill(String(p.defaultColumn + 1))
      await confirm.click()
      const [, offset, row] = profile.contacts.find(([id]) => id === c.outputPinId)
      await expect(endpoint('board:' + c.outputPinId)).toHaveAttribute('data-seated-hole', 'bb1:' + (p.defaultColumn + 1 + offset) + row)
      await parts.click()
      await seat.getByRole('button', { name: /^Dời / }).click()
      await column.fill(String(p.defaultColumn))
      await confirm.click()
    }

    await parts.click()
    await page.getByRole('button', { name: 'Thêm Điện trở 220 Ω', exact: true }).click()
    if (c.seriesOhms !== 220) {
      await view2d.click()
      await fit.click()
      await svg.locator('[data-diagram-part="resistor1"] .diagram-resistor-body').click()
      const inspector = page.locator('.circuit-part-popup')
      await inspector.getByLabel('Trị số điện trở').fill(String(c.seriesOhms))
      await inspector.getByRole('button', { name: 'Áp dụng' }).click()
      await expect(inspector.getByRole('status')).toContainText(String(c.seriesOhms))
      await page.keyboard.press('Escape')
    }
    await parts.click()
    await page.getByRole('button', { name: 'Thêm LED', exact: true }).click()
    await view2d.click()
    await fit.click()
    await endpoint('board:' + c.outputPinId).click()
    await expect(endpoint('board:' + c.outputPinId)).toHaveAttribute('aria-pressed', 'true')
    await endpoint(c.defaultOutputHole).click()
    await endpoint('resistor1:a').click()
    if (width === 1440) {
      const from = await endpoint('resistor1:b').boundingBox()
      const to = await endpoint('led1:anode').boundingBox()
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
      await page.mouse.down()
      await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 5 })
      // A horizontal SVG line has no layout height even when its stroke is painted.
      await expect(svg.locator('.diagram-wire-preview')).toHaveCount(1)
      await page.mouse.up()
    } else {
      await endpoint('resistor1:b').click()
      await endpoint('led1:anode').click()
    }
    await endpoint('led1:cathode').click()
    await endpoint(c.defaultReturnHole).click()
    await expect(wires).toHaveCount(3)

    await view3d.click()
    const scene = page.getByRole('region', { name: 'Lắp mạch 3D' })
    await expect(scene.locator('canvas')).toBeVisible({ timeout: 15_000 })
    await expect(scene.locator('[data-board-seat-3d]')).toHaveAttribute('data-board-seat-3d', String(p.defaultColumn))
    await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo', { timeout: 15_000 })
    await expect(scene.getByText('Nguồn hình học và 0 dây chưa có tọa độ')).toBeVisible()
    await scene.getByRole('button', { name: 'Nhìn từ trên' }).click({ timeout: 5000 })
    await scene.getByRole('button', { name: 'Phóng to 3D' }).click({ timeout: 5000 })
    if (width === 1440) await scene.locator('canvas').screenshot({ path: testInfo.outputPath('mounted-3d.png') })

    await page.getByRole('tab', { name: /Viết code & Chạy/ }).click()
    const sketch = c.sketchPin
    await page.getByLabel('Mã nguồn Arduino C++').fill(
      `void setup() { pinMode(${sketch}, OUTPUT); }\nvoid loop() { digitalWrite(${sketch}, HIGH); delay(950); digitalWrite(${sketch}, LOW); delay(950); }`,
    )
    if (width === 375) await page.locator('.freestyle-bench').getByRole('button', { name: 'Mạch', exact: true }).click()
    await view2d.click()
    const actions = page.locator('.freestyle-work-actions')
    const run = () => actions.getByRole('button', { name: '▶ Chạy' }).click()
    const stop = () => actions.getByRole('button', { name: '■ Dừng' }).click()
    const led = svg.locator('[data-diagram-part="led1"]')
    await run()
    await expect(led).toHaveClass(/is-lit/)
    await expect(led).not.toHaveClass(/is-lit/)
    await stop()
    await parts.click()
    await seat.getByRole('button', { name: /^Tháo / }).click()
    await expect(board).toHaveAttribute('data-board-seated', 'false')
    // The document preserves jumpers. The bench frame may use different visual wire routes.
    await page.getByRole('button', { name: 'Hoàn tác mạch' }).click()
    await expect(board).toHaveAttribute('data-board-seated', 'true')
    await expect(wires).toHaveCount(3)

    await page.reload()
    await page.getByRole('button', { name: 'Mở bản nháp đã lưu' }).click()
    await expect(endpoint('board:' + c.outputPinId)).toHaveAttribute('data-exposed-hole', c.defaultOutputHole)
    await expect(wires).toHaveCount(3)
    if (profile.boardId === 'raspberry-pi-pico' && width === 1440) {
      await page.getByText('Mạch & tệp', { exact: true }).click()
      await page.getByRole('button', { name: 'Bản nháp', exact: true }).click()
      const pending = page.waitForEvent('download')
      await page.getByRole('button', { name: 'Tải mạch đang mở' }).click()
      const raw = await readFile(await (await pending).path())
      await page.getByRole('button', { name: 'Đóng bản nháp' }).click()
      await page.getByText('Mạch & tệp', { exact: true }).click()
      await page.getByRole('button', { name: 'Bàn trống', exact: true }).click()
      await page.getByLabel('Nhập bản nháp từ file').setInputFiles({ name: 'c49-r2.json', mimeType: 'application/json', buffer: raw })
      await expect(board).toHaveAttribute('data-board-seated', 'true')
      await expect(wires).toHaveCount(3)
    }
  })
}
