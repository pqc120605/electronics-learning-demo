import {test,expect} from '@playwright/test'
import {readFileSync} from 'node:fs'
const config=JSON.parse(readFileSync('docs/software/2026-12-01-named-pin-inspection-roles-r14-1-proposal.json'))
const ids=[...new Set(config.assignments.map(a=>a.boardId))]
test.beforeEach(async({page,context})=>{
 await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort())
 await page.route('**/api/local-tools/**',route=>route.fulfill({status:404}))
 await page.addInitScript(()=>localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1})))
})
for(const width of [375,1440])for(const id of ids)test(`R14.1 source roles in2D3D ${id} at${width}`,async({page},testInfo)=>{
 test.setTimeout(120000)
 await page.setViewportSize({width,height:width===375?812:1000})
 await page.goto('/build/freestyle?board='+id)
 const workspaceId=({'arduino-nano-classic':'arduino-nano','arduino-mega-2560-r3':'arduino-mega-2560'})[id]??id
 await expect(page.locator('[data-board-art]')).toHaveAttribute('data-board-art',workspaceId,{timeout:30000})
 const raw=await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))
 const assignments=config.assignments.filter(a=>a.boardId===id)
 for(const a of assignments){
  const pin=page.locator(`[data-diagram-endpoint="board:${a.pinId}"]`)
  await expect(pin).toHaveCount(1);await pin.focus();await expect(pin).toBeFocused()
  const info=page.locator('[data-board-pin-info]')
  await expect(info).toHaveAttribute('data-board-pin-info',a.pinId)
  await expect(info).not.toContainText(/không thêm số GPIO|không hợp nhất net|nhóm thông tin tham chiếu/)
  await expect(info).toContainText(a.expected.label)
 }
 const info2D=page.locator('[data-board-pin-info]')
 await info2D.scrollIntoViewIfNeeded()
 await info2D.screenshot({path:testInfo.outputPath('r14-1-2d-role.png')})
 await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click()
 await expect(page.locator('.freestyle-assembly canvas')).toBeVisible()
 await expect(page.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model',{timeout:30000})
 await expect(page.locator('.freestyle-assembly-meta')).not.toContainText(/Một model chưa tải được|3D không khả dụng/)
 await page.locator('.freestyle-pin-list summary').click()
 const picker=page.getByRole('group',{name:'Tất cả chân trong 3D',exact:true})
 for(const a of assignments){
  const pin=picker.locator(`[data-pin-key="board:${a.pinId}"]`)
  await pin.click();await expect(pin).toHaveAttribute('aria-pressed','true')
  await expect(page.locator('.freestyle-assembly .freestyle-inspection-info').last()).not.toContainText(/không thêm số GPIO|không hợp nhất net|nhóm thông tin tham chiếu/)
 }
 expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
 const info3D=page.locator('.freestyle-assembly .freestyle-inspection-info').last()
 await info3D.scrollIntoViewIfNeeded()
 await info3D.screenshot({path:testInfo.outputPath('r14-1-3d-role.png')})
})

for(const width of [375,1440])for(const id of ['arduino-uno-r3','arduino-nano-esp32','raspberry-pi-pico-2-h'])test(`R14.1 catalog inspection ${id} at${width}`,async({page},testInfo)=>{
 test.setTimeout(120000)
 await page.setViewportSize({width,height:width===375?812:1000})
 await page.goto('/boards?board='+id+'&view=top')
 const top=page.getByRole('region',{name:'Mặt board 2D',exact:true})
 await expect(top).toBeVisible({timeout:30000})
 const assignments=config.assignments.filter(a=>a.boardId===id)
 for(const a of assignments){
  const pin=top.locator(`[data-board-pad="${a.pinId}"]`)
  await pin.focus();await pin.press('Enter')
  await expect(top.locator('.top-board-inspector')).not.toContainText(/không thêm số GPIO|không hợp nhất net|nhóm thông tin tham chiếu/)
 }
 await page.getByRole('button',{name:'PCB 3D',exact:true}).click()
 await expect(page.locator('.board-cad-interactive canvas')).toBeVisible({timeout:30000})
 for(const a of assignments){
  const group=page.getByRole('group',{name:'Chọn nhóm chân '+a.expected.header,exact:true})
  const pin=group.getByRole('button').filter({hasText:new RegExp(a.expected.header+' chân '+a.expected.pad+'$')})
  await pin.click();await expect(pin).toHaveAttribute('aria-pressed','true')
  await expect(page.locator('.board-selected-pin-details')).not.toContainText(/không thêm số GPIO|không hợp nhất net|nhóm thông tin tham chiếu/)
 }
 await page.screenshot({path:testInfo.outputPath('r14-1-catalog.png')})
})
