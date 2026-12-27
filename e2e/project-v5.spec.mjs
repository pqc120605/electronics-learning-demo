import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

const ledRoute='/app/learn/esp32-led?board=esp32-devkit&exercise=ground&step=wiring'
const projectsRoute='/app/projects'
const list=page=>page.locator('.saved-project-card')
const button=(page,name)=>page.getByRole('button',{name,exact:true})
const projectName=page=>page.getByRole('textbox',{name:'Tên project cần lưu'})
const projectChooser=page=>page.getByLabel('Nhập project từ tệp',{exact:true})
const upload=async (page,name,raw)=>projectChooser(page).setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(raw)})
const file=async (page, trigger) => {
  const [download] = await Promise.all([page.waitForEvent('download'), trigger.click()])
  expect(await download.failure()).toBeNull()
  return {name:download.suggestedFilename(),raw:await readFile(await download.path(),'utf8')}
}
const keys=page=>page.evaluate(()=>Object.keys(localStorage).filter(key=>key.startsWith('machmo-project-v5-v1-')).sort())
const snapshot=page=>page.evaluate(()=>({
  v4:localStorage.getItem('machmo-builder-session'),
  v4Library:localStorage.getItem('machmo-saved-projects'),
  drafts:localStorage.getItem('machmo-lesson-drafts'),
  guided:sessionStorage.getItem('machmo-guided-workspace-v5-blink'),
  other:sessionStorage.getItem('machmo-other-fixture'),
}))
const mainWireList=page=>page.locator('.builder-main .breadboard-wire-list summary')
const builderCode=page=>page.locator('.builder-code textarea').first()

test('V5 four exact wires and native file survive export/import/open/reload with 750/500 and 0.8 Hz',async({page})=>{
  await page.setViewportSize({width:1366,height:768})
  await page.goto(ledRoute)
  await page.evaluate(()=>{
    localStorage.setItem('machmo-builder-session','existing V4 safe fixture')
    localStorage.setItem('machmo-saved-projects','[]')
    localStorage.setItem('machmo-lesson-drafts','other lesson drafts')
    sessionStorage.setItem('machmo-guided-workspace-v5-blink','prior separate guided workspace')
    sessionStorage.setItem('machmo-other-fixture','existing unrelated session')
  })
  const prior=await snapshot(page)
  await button(page,'1. Chọn GND').click()
  await button(page,'2. Ray âm trên · lỗ 2').click()
  await expect(page.locator('.lesson-circuit-heading')).toContainText('4 dây')
  await page.getByRole('button',{name:/Tiếp: Chỉnh code/}).click()
  await button(page,'Tự viết code C++').click()
  const editor=page.locator('#lesson-code textarea')
  const code=(await editor.inputValue()).replace('delay(500)','delay(750)')
  await editor.fill(code)
  await page.getByRole('tab',{name:/Đo xung/}).click()
  await button(page,'Chạy và đo GPIO 23').click()
  await expect(page.locator('#lesson-measure .lab-scope')).toContainText('0,8 Hz')
  await page.getByRole('button',{name:/Tiếp tục mạch này trong phòng thử/}).click()
  await expect(page).toHaveURL(/ledHandoff=/)
  await expect(builderCode(page)).toHaveValue(code)
  const source = await page.evaluate(()=>{
    const code = new URLSearchParams(location.search).get('ledHandoff')
    return JSON.parse(sessionStorage.getItem('machmo-guided-led-handoff-v1-'+code))
  })
  await page.locator('.lesson-file-menu').evaluate(menu => { menu.open = true })
  await projectName(page).fill('Nguồn V5 0,8 Hz')
  await page.locator('.lesson-file-menu').evaluate(menu => { menu.open = true })
  const exported=await file(page,button(page,'Xuất tệp'))
  expect(exported.name).toMatch(/\.machmo-v5\.json$/)
  const native = JSON.parse(exported.raw)
  expect(native).toMatchObject({format:'mach-mo-project-v5',version:1,name:'Nguồn V5 0,8 Hz'})
  expect(native.workspace.circuit).toEqual(source.circuit)
  expect(native.workspace.layout).toEqual(source.layout)
  expect(native.workspace.source).toEqual(source.source)
  expect(native.workspace.workspaceFields.code).toBe(code)
  expect(native.workspace.circuit.wires).toHaveLength(4)
  expect(native.workspace.circuit.wires.some(w=>w.from.pinId==='gnd' && w.to.holeId==='bb1:T-:2')).toBe(true)
  expect(native.board.usedPins.some(pin=>pin.id==='gnd' && pin.anchorMm.length===3)).toBe(true)
  expect(exported.raw).not.toMatch(/other lesson drafts|guided-led-handoff|libraryEntryId|session-token/)
  await page.locator('.lesson-file-menu').evaluate(menu => { menu.open = true })
  await button(page,'Lưu project').click()
  await expect(page.locator('.lesson-file-menu')).toContainText('Đã lưu bản sao')
  const originalKeys=await keys(page)
  expect(originalKeys).toHaveLength(1)
  await page.goto(projectsRoute)
  await expect(list(page).filter({hasText:'Nguồn V5 0,8 Hz'})).toContainText('4 dây')
  await upload(page,exported.name,exported.raw)
  await expect(page.getByText('Xem trước trước khi lưu',{exact:true})).toBeVisible()
  await expect(page.locator('.saved-project-import-preview')).toContainText(/V5 .*4 dây/)
  expect(await keys(page)).toEqual(originalKeys)
  expect(await snapshot(page)).toEqual(prior)
  await page.getByRole('textbox',{name:'Tên project',exact:true}).fill('Bản nhập LED V5')
  if(process.env.MM_V5_SHOTS==='1') await page.screenshot({path:'.tmp/agent-checks/project-v5/V5-xem-truoc-4-day.png'})
  await button(page,'Lưu vào thư viện').click()
  await expect(page.getByText(/Đã nhập “Bản nhập LED V5”/)).toBeVisible()
  const allKeys=await keys(page)
  expect(allKeys).toHaveLength(2)
  const copyKey=allKeys.find(key=>!originalKeys.includes(key))
  const storedCopy=await page.evaluate(id=>JSON.parse(localStorage.getItem(id)),copyKey)
  expect(storedCopy).toEqual({...native,name:'Bản nhập LED V5'})
  const copyCard=list(page).filter({hasText:'Bản nhập LED V5'})
  await button(copyCard,'Mở bản sao').click()
  await expect(page).toHaveURL(/v5Copy=/)
  const copyUrl=page.url()
  await expect(builderCode(page)).toHaveValue(code)
  await expect(mainWireList(page)).toContainText('4 dây')
  await expect(button(page,'Tạm dừng mô phỏng')).toHaveCount(0)
  await page.reload()
  await expect(builderCode(page)).toHaveValue(code)
  await expect(mainWireList(page)).toContainText('4 dây')
  await button(page,'Chạy thử').click()
  await button(page,'▶ Chạy mô phỏng').click()
  await expect(page.locator('.tw-guided-gpio-readout')).toContainText('0,8 Hz · HIGH 750 ms · LOW 500 ms')
  if(process.env.MM_V5_SHOTS==='1') await page.screenshot({path:'.tmp/agent-checks/project-v5/V5-ban-nhap-08Hz.png'})
  const opened=await page.evaluate(()=>{
    const id = new URLSearchParams(location.search).get('v5Copy')
    return JSON.parse(sessionStorage.getItem('machmo-project-v5-copy-v1-'+id))
  })
  expect(opened.circuit).toEqual(native.workspace.circuit)
  expect(opened.layout).toEqual(native.workspace.layout)
  expect(opened.workspaceFields.code).toBe(code)
  await page.goto(copyUrl.replace('board=esp32-devkit','board=arduino-uno-r3'))
  await expect(page.getByRole('heading',{name:'Không mở được bản sao V5 trong tab này'})).toBeVisible()
  await expect(page.locator('.builder-workbench')).toHaveCount(0)
  await page.goto(projectsRoute)
  page.once('dialog',dialog=>dialog.accept('Đã đổi tên LED V5'))
  await button(copyCard,'Đổi tên').click()
  const renamed=list(page).filter({hasText:'Đã đổi tên LED V5'})
  await expect(renamed).toBeVisible()
  const roundtrip=await file(page,button(renamed,'Xuất tệp V5'))
  expect(JSON.parse(roundtrip.raw)).toEqual({...native,name:'Đã đổi tên LED V5'})
  page.once('dialog',dialog=>dialog.accept())
  await button(renamed,'Xóa').click()
  await expect(renamed).toHaveCount(0)
  expect(await keys(page)).toEqual(originalKeys)
  expect(await snapshot(page)).toEqual(prior)
  console.log('V5 browser proof:',native.workspace.circuit.wires.map(w=>[w.id,w.from,w.to]),'T=1.25s; 0.8Hz')
})

test('V4 still exports and imports without loss; future and malformed V5 cannot write a snapshot',async({page})=>{
  await page.goto(projectsRoute)
  const prior = await snapshot(page)
  const v4={format:'mach-mo-project',version:1,exportedAt:'2026-12-14T00:00:00.000Z',workspace:{
    schemaVersion:4,placed:[{id:'board-1',type:'board',x:20,y:25}],wires:[],simBoard:'esp32-devkit',lesson:'blink',code:'// V4 preserved',
  },lessonDrafts:{blink:{'esp32-devkit':'// V4 preserved'}},branchSession:{},branchDrafts:{}}
  for(const [fileName,raw] of [
    ['future.machmo-v5.json','{"format":"mach-mo-project-v5","version":42,"workspace":{}}'],
    ['malformed.machmo-v5.json','{"format":"mach-mo-project-v5","version":1,"__proto__":{},"workspace":{}}'],
    ['invalid-utf8.machmo-v5.json',Buffer.from([0xc3,0x28])],
  ]){
    await upload(page,fileName,raw)
    await expect(page.locator('.saved-project-import-preview')).toContainText('Tệp chưa thể nhập')
    await expect(button(page,'Lưu vào thư viện')).toHaveCount(0)
    expect(await keys(page)).toEqual([])
    expect(await snapshot(page)).toEqual(prior)
    if(fileName.startsWith('future')){
      const original=await file(page,button(page,'Tải bản gốc '+fileName))
      expect(original.raw).toBe(raw)
    }
    await button(page,'Hủy').click()
  }
  await upload(page,'v4-fixture.machmo.json',JSON.stringify(v4))
  await expect(page.getByText('Xem trước trước khi lưu',{exact:true})).toBeVisible()
  await button(page,'Lưu vào thư viện').click()
  const card=list(page).filter({hasText:'v4 fixture'})
  const exported=await file(page,button(card,'Xuất tệp'))
  expect(exported.name).toMatch(/\.machmo\.json$/)
  expect(JSON.parse(exported.raw)).toEqual(v4)
  expect(await keys(page)).toEqual([])
  const end=await snapshot(page)
  expect({...end,v4Library:prior.v4Library}).toEqual(prior)
})
