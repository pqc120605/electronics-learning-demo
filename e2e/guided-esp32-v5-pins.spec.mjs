import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

const button = (page, name) => page.getByRole('button', {name, exact:typeof name === 'string'})
const pin = (page, key) => page.locator('.diagram-board-pin-hit-target[data-diagram-endpoint="' + key + '"]')
const state = page => page.evaluate(() => {
  const query = new URLSearchParams(location.search)
  const handoff = query.get('ledHandoff')
  return JSON.parse(sessionStorage.getItem(handoff
    ? 'machmo-guided-led-handoff-v1-' + handoff
    : 'machmo-project-v5-copy-v1-' + query.get('v5Copy')))
})
const fixture = '/app/learn/esp32-led?board=esp32-devkit&exercise=ground&step=wiring'
const upload = (page, raw) => page.getByLabel('Nhập project từ tệp',{exact:true}).setInputFiles({
  name:'pqc-local-pin-qa.machmo-v5.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(raw)),
})
const summary = page => page.locator('.builder-main .breadboard-wire-list summary')

test('private ESP32 LED V5 exposes all real pads, safely saves one new wire and keeps the original and the 0.8 Hz trace', async ({page, baseURL}, info) => {
  if (baseURL) await page.route('http**/*', route => route.request().url().startsWith(baseURL+'/') ? route.continue() : route.abort())
  const reactDepth = []
  page.on('console', item => { if (item.text().includes('Maximum update depth exceeded')) reactDepth.push(item.text()) })
  test.setTimeout(115_000)
  await page.setViewportSize({width:1366,height:768})
  await page.goto(fixture,{waitUntil:'domcontentloaded'})
  await button(page,'1. Chọn GND').click()
  await button(page,'2. Ray âm trên · lỗ 2').click()
  await expect(page.locator('.lesson-circuit-heading')).toContainText('4 dây')
  await button(page,/Tiếp: Chỉnh code/).click()
  await button(page,'Tự viết code C++').click()
  const editor=page.locator('#lesson-code textarea')
  const code=(await editor.inputValue()).replace('delay(500)','delay(750)')
  await editor.fill(code)
  await page.getByRole('tab',{name:/Đo xung/}).click()
  await button(page,'Chạy và đo GPIO 23').click()
  await expect(page.locator('#lesson-measure .lab-scope')).toContainText('0,8 Hz')
  await button(page,/Tiếp tục mạch này trong phòng thử/).click()
  await expect(page).toHaveURL(/ledHandoff=/)
  await expect(summary(page)).toContainText('4 dây')
  const prior=await state(page)
  expect(prior.circuit.parts.find(p=>p.type==='board').boardProfile).toBeUndefined()
  await button(page,'Chạy và quan sát →').click()
  await button(page,'▶ Chạy mô phỏng').click()
  await expect(button(page,'Tạm dừng mô phỏng')).toBeVisible()
  await expect(page.getByText(/0,8 Hz/).first()).toBeVisible()
  const ids=['left','right'].flatMap(side=>Array.from({length:15},(_,i)=>'board-1:'+side+'-'+(i+1)))
  await expect(page.locator('.diagram-board-pin-hit-target')).toHaveCount(30)
  for (const key of ids) {
    const hit=await pin(page,key).evaluate(element=>{
      const point=new DOMPoint(element.cx.baseVal.value,element.cy.baseVal.value).matrixTransform(element.getScreenCTM())
      const top=document.elementFromPoint(point.x,point.y)?.closest('[data-diagram-endpoint]')
      return {x:point.x,y:point.y,key:top?.getAttribute('data-diagram-endpoint')}
    })
    expect(hit.key, 'actual pointer target for '+key).toBe(key)
    await page.mouse.click(hit.x,hit.y)
    await expect(page.locator('[data-guided-esp32-selection]')).toHaveAttribute('data-guided-esp32-selection', key)
    if(key==='board-1:left-1')await expect(page.locator('[data-guided-esp32-selection]')).toContainText('không cấp nguồn qua chân 5V/VIN')
    if(key==='board-1:left-15')await expect(page.locator('[data-guided-esp32-selection]')).toContainText('không phải GPIO')
    if(['left-11','left-12','left-13','left-14'].some(id=>key.endsWith(':'+id)))
      await expect(page.locator('[data-guided-esp32-selection]')).toContainText('Chỉ nhận tín hiệu')
    await page.keyboard.press('Escape')
  }
  expect(await state(page)).toEqual(prior)
  await page.screenshot({path:info.outputPath('guided-led-v5-30-pads.png')})
  await button(page,'Tạm dừng mô phỏng').click()

  async function add() {
    const target=page.locator('button[data-breadboard-control-endpoint="board-1:right-14"]')
    await target.focus()
    await target.press('Enter')
    await expect(page.locator('[data-guided-esp32-selection]')).toContainText('D22')
    const hole=page.locator('.diagram-hole-hit-target[data-diagram-endpoint="bb1:27a"]')
    await hole.click()
    await expect(summary(page)).toContainText('5 dây')
  }
  await add()
  const serial=(await state(page)).circuit.wires.at(-1).id
  const edited=await state(page)
  expect(edited.circuit.expect.netCount).not.toBe(prior.circuit.expect.netCount)
  expect(edited.circuit.wires.slice(0,4)).toEqual(prior.circuit.wires)
  expect(edited.circuit.wires.at(-1)).toMatchObject({from:{kind:'pin',partId:'board-1',pinId:'right-14'},to:{kind:'hole',holeId:'bb1:27a'}})
  expect(edited.circuit.parts.find(p=>p.type==='board').boardProfile).toMatchObject({
    boardId:'esp32-devkit',aliases:{ledOut:'right-15',gnd:'left-2'},
  })
  await expect(page.locator('[data-diagram-wire="'+serial+'"]')).toHaveCount(1)
  await button(page,'Hoàn tác dây').click()
  expect((await state(page)).circuit).toEqual(prior.circuit)

  await add()
  await page.reload()
  await expect(summary(page)).toContainText('5 dây')
  expect((await state(page)).circuit.wires.slice(0,4)).toEqual(prior.circuit.wires)
  expect((await state(page)).workspaceFields.code).toEqual(code)
  await button(page,'Lắp mạch · 3D').click()
  await expect(page.locator('.assembly-stage canvas')).toBeVisible()
  const picker=page.getByRole('combobox',{name:'Chọn chân ESP32 trên 3D'})
  await expect(picker.locator('option')).toHaveCount(31)
  await picker.selectOption('board-1:right-14')
  await expect(page.locator('.assembly-selected-pin-marker[data-pin-key="board-1:right-14"]')).toContainText('D22')
  await expect(page.locator('.circuit-v2-assembly-wires summary')).toContainText('5 dây')
  expect(reactDepth).toEqual([])

  await button(page,'Dự án').click()
  await page.getByRole('textbox',{name:'Tên project cần lưu'}).fill('LED V5 có dây D22')
  const [download]=await Promise.all([page.waitForEvent('download'),button(page,'Xuất tệp').click()])
  expect(await download.failure()).toBeNull()
  const native=JSON.parse(await readFile(await download.path(),'utf8'))
  expect(native.workspace.circuit).toEqual((await state(page)).circuit)
  expect(native.board.usedPins.find(p=>p.id==='right-14')).toMatchObject({label:/D22/,anchorMm:expect.any(Array)})
  await page.goto('/app/projects')
  const forged=structuredClone(native)
  forged.workspace.circuit.parts.find(p=>p.type==='board').boardProfile.aliases.ledOut='right-14'
  await upload(page,forged)
  await expect(page.locator('.saved-project-import-preview')).toContainText('Tệp chưa thể nhập')
  await expect(page.locator('.saved-project-import-preview').getByRole('button',{name:'Lưu vào thư viện'})).toHaveCount(0)
  await upload(page,native)
  await expect(page.getByText('Xem trước trước khi lưu',{exact:true})).toBeVisible()
  await page.getByRole('textbox',{name:'Tên project',exact:true}).fill('LED V5 nhập lại đúng D22')
  await button(page,'Lưu vào thư viện').click()
  await button(page.locator('.saved-project-card').filter({hasText:'LED V5 nhập lại đúng D22'}),'Mở bản sao').click()
  await expect(page).toHaveURL(/v5Copy=/)
  await expect(summary(page)).toContainText('5 dây')
  expect((await state(page)).circuit).toEqual(native.workspace.circuit)
  await button(page,'Chạy và quan sát →').click()
  await button(page,'▶ Chạy mô phỏng').click()
  await expect(page.getByText(/0,8 Hz/).first()).toBeVisible()
})
