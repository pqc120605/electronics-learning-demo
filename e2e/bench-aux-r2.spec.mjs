import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

const proposal = JSON.parse(readFileSync('docs/software/2026-11-29-bench-aux-pin-inspection-r2-proposal.json'))
const workspaceId = id => ({ 'arduino-nano-classic': 'arduino-nano', 'arduino-mega-2560-r3': 'arduino-mega-2560' })[id] ?? id
async function openR2Board(page,id) {
  if(id!=='arduino-nano-every'){
    await page.goto('/build/freestyle?board='+workspaceId(id))
    return
  }
  // R26 now owns the fresh selection. Resume an older saved circuit to
  // preserve the regression on R2's original J2 presentation and wires.
  await page.addInitScript(()=>{
    if(location.pathname!=='/build/freestyle'||!location.search.includes('resume=1')||sessionStorage.getItem('r2-nano-saved-fixture'))return
    sessionStorage.setItem('r2-nano-saved-fixture','1')
    localStorage.setItem('machmo-freestyle-v1',JSON.stringify({
      version:1,boardId:'arduino-nano-every',pinMap:{ledOut:8,input:2},language:'cpp',code:'',
      doc:{schema:2,lessonId:'freestyle',breadboards:[],wires:[],
        parts:[{id:'board',type:'board',mount:{kind:'bench',lane:'left',order:0}}],
        expect:{partCount:1,wireCount:0,netCount:0}},
      updatedAt:'1970-01-01T00:00:00.000Z',
    }))
  })
  await page.goto('/build/freestyle?resume=1')
}
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  await page.route('**/api/local-tools/**', route => route.fulfill({ status: 404 }))
})

for (const width of [375, 1440]) test(`catalog selects Feather TFT CONN1 on the underside at ${width}`, async ({ page, baseURL }) => {
  await page.setViewportSize({ width, height: 900 })
  await page.route('**/*', route => new URL(route.request().url()).origin === new URL(baseURL).origin
    ? route.fallback() : route.abort())
  await page.goto('/boards?board=adafruit-feather-esp32-s3-tft-5483&view=top')
  const top = page.getByRole('region', { name: 'Mặt board 2D' })
  const back = top.getByRole('button', { name: 'Mặt sau', exact: true })
  const contacts = top.locator('[data-board-pad^="aux-conn1-"]')
  await expect(back).toHaveAttribute('aria-pressed', 'false')
  await back.click()
  await expect(contacts).toHaveCount(6)
  await back.click()
  await expect(contacts).toHaveCount(0)
  await page.getByText('SWD, debug và đầu cắm phụ', { exact: true }).click()
  const sda = page.getByRole('button', { name: 'CONN1.3 · SDA', exact: true })
  await sda.click()
  await expect(page).toHaveURL(/[?&]pin=aux-conn1-3(?:&|$)/)
  await expect(back).toHaveAttribute('aria-pressed', 'true')
  await expect(contacts).toHaveCount(6)
  const marker = top.locator('[data-board-pad="aux-conn1-3"]')
  await expect(marker).toHaveAttribute('data-active', 'true')
  await back.click()
  await expect(contacts).toHaveCount(0)
  await page.getByRole('button', { name: 'PCB 3D', exact: true }).click()
  await expect(page.getByRole('group', { name: 'Chọn nhóm chân CONN1' }).getByRole('button', { name: /CONN1 chân 3/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.board-selected-pin')).toContainText('SDA')
  const canvas = page.locator('.board-viewer-canvas')
  await canvas.scrollIntoViewIfNeeded()
  await expect(page.locator('.board-viewer-overlay')).toHaveCount(0, { timeout: 15000 })
  // The solder pad is occluded by the source connector, so use the stable list selection.
  await expect(page.locator('.board-pin-target-marker')).toBeHidden()
  const hint = page.locator('.board-selected-pin').getByRole('status')
  await expect(hint).toContainText('Chưa thấy điểm đánh dấu ở góc nhìn này')
  await page.getByRole('button', { name: 'Lật sang mặt đối diện' }).click()
  await expect(page.locator('.board-pin-target-marker')).toBeHidden()
  await expect(hint).toContainText('danh sách chân')
  const mountingTab = page.getByRole('group', { name: 'Chọn nhóm chân CONN1' }).getByRole('button', { name: /CONN1 chân MT1/ })
  await mountingTab.click()
  await page.getByRole('button', { name: 'Đặt lại góc nhìn' }).click()
  await expect(hint).toContainText('Chưa thấy điểm đánh dấu')
  await page.getByRole('button', { name: 'Lật sang mặt đối diện' }).click()
  await expect(page.locator('.board-pin-target-marker')).toBeVisible()
  await expect(hint).toBeEmpty()
  await page.getByRole('group', { name: 'Chọn nhóm chân CONN1' }).getByRole('button', { name: /CONN1 chân 3/ }).click()
  await page.getByRole('button', { name: 'Mặt board 2D', exact: true }).click()
  await expect(page).toHaveURL(/[?&]pin=aux-conn1-3(?:&|$)/)
  await expect(marker).toHaveAttribute('data-active', 'true')
})

test('all 76 approved auxiliary source positions remain discoverable in both bench views', async ({ page }) => {
  test.setTimeout(180000)
  let discovered = 0
  for (const board of proposal.boards) {
    await openR2Board(page,board.id)
    await expect(page.locator('[data-board-art]')).toHaveAttribute('data-board-art', workspaceId(board.id), { timeout: 15000 })
    await page.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).click()
    for (const pin of board.pins) {
      const key = 'board:' + pin.id
      await expect(page.locator(`[data-diagram-endpoint="${key}"]`)).toHaveCount(1)
      await expect(page.locator(`[data-breadboard-control-endpoint="${key}"]`)).toHaveCount(1)
    }
    await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
    await page.locator('.freestyle-pin-list summary').click()
    const picker = page.getByRole('group', { name: 'Tất cả chân trong 3D', exact: true })
    for (const pin of board.pins) {
      await expect(picker.locator(`[data-pin-key="board:${pin.id}"]`)).toHaveCount(1)
      discovered++
    }
    // Lists are essential for underside/occluded contacts; no invented visible mating tips.
    await picker.locator(`[data-pin-key="board:${board.pins.at(-1).id}"]`).click()
    await expect(picker.locator(`[data-pin-key="board:${board.pins.at(-1).id}"]`)).toHaveAttribute('aria-pressed', 'true')
  }
  expect(discovered).toBe(76)
})

for (const width of [375, 1440]) test(`Nano Every UPDI source pad retains its identity across 2D/3D, save and reload at ${width}`, async ({ page }) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 })
  await openR2Board(page,'arduino-nano-every')
  await expect(page.locator('[data-board-art]')).toHaveAttribute('data-board-art', 'arduino-nano-every', { timeout: 15000 })
  const pad = page.locator('[data-diagram-endpoint="board:aux-j2-4"]')
  await pad.focus()
  await expect(page.locator('[data-board-pin-info]')).toContainText('UPDI')
  await expect(page.locator('[data-board-pin-info]')).not.toContainText('vị trí bỏ pad')
  await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  await page.locator('.freestyle-pin-list summary').click()
  const picker = page.getByRole('group', { name: 'Tất cả chân trong 3D', exact: true })
  await picker.locator('[data-pin-key="board:aux-j2-4"]').click()
  await expect(page.locator('.freestyle-assembly .freestyle-inspection-info')).toContainText('UPDI')
  await page.getByRole('button', { name: /^Nối dây tại/ }).click()
  await picker.locator('[data-pin-key="board:aux-j2-5"]').click()
  await page.getByRole('button', { name: /^Nối dây tại/ }).click()
  await expect(page.locator('.freestyle-notice')).toContainText('Đã nối')
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1')))
  expect(saved.doc.wires).toHaveLength(1)
  expect(saved.doc.wires[0].from).toEqual({ kind: 'pin', partId: 'board', pinId: 'aux-j2-4' })
  expect(saved.doc.wires[0].to).toEqual({ kind: 'pin', partId: 'board', pinId: 'aux-j2-5' })
  await page.goto('/build/freestyle?resume=1')
  await expect(page.locator('[data-diagram-wire]')).toHaveCount(1)
  const restored = await page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1')))
  expect(restored.doc.parts.find(part => part.type === 'board').boardProfile).toEqual(saved.doc.parts.find(part => part.type === 'board').boardProfile)
  expect(restored.doc.wires).toEqual(saved.doc.wires)
})

for (const width of [375, 1440]) test(`geometry-only Blue Pill pads remain inspectable without wiring or rewriting drafts at ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 })
  await page.goto('/build/freestyle?board=stm32-blue-pill-f103')
  await expect(page.locator('[data-board-art]')).toHaveAttribute('data-board-art', 'stm32-blue-pill-f103', { timeout: 15000 })
  const draft = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  await expect.poll(draft).not.toBeNull()
  const before = await draft()
  const bluePill = proposal.boards.find(board => board.id === 'stm32-blue-pill-f103')
  expect(bluePill.pins).toHaveLength(10)
  const reason = 'Chân này chỉ để tra cứu vì tín hiệu chưa được xác minh.'
  for (const pin of bluePill.pins) {
    const endpoint = page.locator(`[data-diagram-endpoint="board:${pin.id}"]`)
    await endpoint.focus()
    const info = page.locator(`[data-board-pin-info="${pin.id}"]`)
    await expect(info).toContainText(`${pin.connector}.${pin.padNumber}`)
    await expect.soft(info).toContainText(reason, { timeout: 300 })
    await endpoint.press('Enter')
    await expect(page.locator('[data-diagram-wire]')).toHaveCount(0)
  }
  await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  await page.locator('.freestyle-pin-list summary').click()
  const picker = page.getByRole('group', { name: 'Tất cả chân trong 3D', exact: true })
  const connect = page.getByRole('button', { name: /^Nối dây tại/ })
  for (const pin of bluePill.pins) {
    const endpoint = picker.locator(`[data-pin-key="board:${pin.id}"]`)
    await endpoint.click()
    await expect(endpoint).toHaveAttribute('aria-pressed', 'true')
    const info = page.locator('.freestyle-assembly .freestyle-inspection-info')
    await expect(info).toContainText(`${pin.connector}.${pin.padNumber}`)
    await expect.soft(info).toContainText(reason, { timeout: 300 })
    await expect(connect).toBeDisabled()
  }
  await page.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).click()
  await expect(page.locator('[data-diagram-wire]')).toHaveCount(0)
  expect(await draft()).toBe(before)
})

for(const [boardId,revision,pads]of [['raspberry-pi-pico-2','R3',['D1','D2','D3']],['raspberry-pi-pico-2-h','R4',['1','2','3']]])
for (const width of [375,1440]) test(`${revision} ${boardId} debug identities, source limits and wiring persist across2D/3D at ${width}`,async({page})=>{
  test.setTimeout(90000)
  await page.setViewportSize({width,height:width===375?812:900})
  await page.goto('/build/freestyle?board='+boardId)
  await expect(page.locator('[data-board-art]')).toHaveAttribute('data-board-art',boardId,{timeout:20000})
  const bindings=[['aux-swd-x-negative',pads[0],'SWCLK'],['aux-swd-x-centre',pads[1],'GND'],['aux-swd-x-positive',pads[2],'SWDIO']]
  for (const [id,pad,signal] of bindings){
    const endpoint=page.locator(`[data-diagram-endpoint="board:${id}"]`)
    await endpoint.focus()
    const info=page.locator('[data-board-pin-info]')
    await expect(info).toContainText(signal)
    await expect(info).toContainText(pad)
    await expect(info).not.toContainText('Giữ nguyên ID')
    // The only mention allowed is the warning that this pad is not a GPIO.
    await expect(info).not.toContainText(/(?<!không phải )GPIO/)
  }
  await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click()
  await page.locator('.freestyle-pin-list summary').click()
  const picker=page.getByRole('group',{name:'Tất cả chân trong 3D',exact:true})
  for (const [id,pad,signal]of bindings){
    const target=picker.locator(`[data-pin-key="board:${id}"]`)
    await target.click()
    await expect(target).toHaveAttribute('aria-pressed','true')
    const info=page.locator('.freestyle-assembly .freestyle-inspection-info')
    await expect(info).toContainText(signal)
    await expect(info).toContainText(pad)
  }
  await picker.locator('[data-pin-key="board:aux-swd-x-negative"]').click()
  await page.getByRole('button',{name:/^Nối dây tại/}).click()
  await picker.locator('[data-pin-key="board:aux-swd-x-positive"]').click()
  await page.getByRole('button',{name:/^Nối dây tại/}).click()
  await expect(page.locator('.freestyle-notice')).toContainText('Đã nối')
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1')))
  expect(saved.doc.wires).toHaveLength(1)
  expect(saved.doc.wires[0].from).toEqual({kind:'pin',partId:'board',pinId:'aux-swd-x-negative'})
  expect(saved.doc.wires[0].to).toEqual({kind:'pin',partId:'board',pinId:'aux-swd-x-positive'})
  await page.goto('/build/freestyle?resume=1')
  await expect(page.locator('[data-diagram-wire]')).toHaveCount(1,{timeout:20000})
  const restored=await page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1')))
  expect(restored.doc.wires).toEqual(saved.doc.wires)
  expect(restored.doc.parts.find(part=>part.type==='board').boardProfile).toEqual(saved.doc.parts.find(part=>part.type==='board').boardProfile)
})
