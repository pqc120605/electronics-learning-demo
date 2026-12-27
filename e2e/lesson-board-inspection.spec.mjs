import {test,expect} from '@playwright/test'
import fs from 'node:fs'
test.beforeEach(async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort())
 await page.addInitScript(()=>localStorage.setItem('machmo-freestyle-v1','{"preserve":"existing user draft bytes"}'))
})
const panel=page=>page.locator('#lesson-board')
async function open(page,path='/learn/esp32-led'){
 await page.goto(path+'?board=esp32-devkit')
 await page.getByRole('tab',{name:'Board và pinout',exact:true}).click()
 return page.getByLabel('BOARD ĐANG KHÁM PHÁ',{exact:true})
}
async function expectedPins(page,id){return page.evaluate(async id=>{
 const {loadBoardCatalogModel}=await import('/src/lib/boardCatalogModels.ts'),{getAnchoredAuxPins}=await import('/src/lib/boardAuxConnectors.ts'),{boardFeatureUsefulText}=await import('/src/lib/boardInspectionPresentation.ts')
 const key=id==='esp32-devkit-v1-30pin'?'esp32-devkit':id,m=await loadBoardCatalogModel(key)
 return [...m.pins,...getAnchoredAuxPins(key,m.audit?.revision??'')].map(p=>({id:p.id,label:p.label,technicalRole:boardFeatureUsefulText(p.technicalRole),inspectionOnly:p.inspectionOnly,status:p.catalog?.status}))
},id)}
async function exactList(page,pins){
 const list=panel(page).locator('[data-board-pin-id]')
 await expect.poll(()=>list.evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-board-pin-id')).sort())).toEqual(pins.map(p=>p.id).sort())
 return list
}
for(const width of [375,1440])test('all14 lesson reference boards expose exact approved IDs at '+width,async({page},info)=>{
 test.setTimeout(240000);await page.setViewportSize({width,height:900})
 const selector=await open(page,width===375?'/app/learn/esp32-led':'/learn/esp32-led'),ids=await selector.locator('option').evaluateAll(options=>options.map(o=>o.value))
 expect(ids).toHaveLength(14)
 await page.getByRole('tab',{name:'Code',exact:true}).click();await page.getByRole('button',{name:'Tự viết code C++',exact:true}).click()
 const editor=page.getByRole('textbox',{name:'Code Arduino C++',exact:true}),code=await editor.inputValue()+'\n// keep this learner edit'
 await editor.fill(code);await page.getByRole('tab',{name:'Board và pinout',exact:true}).click()
 const observations=[]
 for(const id of ids){
  await selector.selectOption(id);const pins=await expectedPins(page,id);await exactList(page,pins)
  const chosen=pins.find(p=>p.id.startsWith('aux-'))??pins.at(-1)
  await panel(page).locator('[data-board-pin-id="'+chosen.id+'"]').click()
  await expect(panel(page).locator('.component-details h3')).toHaveText(chosen.label)
  await expect(panel(page).locator('.component-details')).toContainText(chosen.technicalRole)
  await expect(selector).toHaveValue(id);expect(new URL(page.url()).searchParams.get('referenceBoard')).toBe(id)
  if(chosen.inspectionOnly||chosen.status!=='named')await expect(panel(page).locator('.component-details')).toContainText('Chỉ tra cứu')
  const layout=await panel(page).locator('.pinout-card').evaluate(card=>({pageWidth:document.documentElement.scrollWidth,viewport:innerWidth,cardWidth:card.clientWidth,cardScrollWidth:card.scrollWidth,maxButtonHeight:Math.max(...[...card.querySelectorAll('button')].map(button=>button.getBoundingClientRect().height))}))
  expect(layout.pageWidth,'page must fit viewport for '+id).toBeLessThanOrEqual(layout.viewport+2)
  expect(layout.cardScrollWidth,'pin list must fit card for '+id).toBeLessThanOrEqual(layout.cardWidth+2)
  observations.push({id,pins:pins.map(p=>p.id),selected:chosen.id,layout})
 }
 await page.getByRole('tab',{name:'Code',exact:true}).click();await expect(editor).toHaveValue(code)
 expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe('{"preserve":"existing user draft bytes"}')
 fs.writeFileSync(info.outputPath('lesson-reference-pin-ids.json'),JSON.stringify({width,observations,codePreserved:true,existingRawDraftPreserved:true},null,2)+'\n')
})
for(const width of [375,1440])test('lesson selected pin permits feature preview and exact R22 source caveat at '+width,async({page},info)=>{
 await page.setViewportSize({width,height:900});await open(page)
 const pins=await expectedPins(page,'esp32-devkit-v1-30pin');await exactList(page,pins)
 const pin=pins.find(p=>p.label==='D23');expect(pin).toBeTruthy()
 await panel(page).locator('[data-board-pin-id="'+pin.id+'"]').click()
 await expect(panel(page).locator('.component-details h3')).toHaveText(pin.label)
 const feature=panel(page).getByRole('button',{name:/^Giao tiếp USB–UART/})
 await feature.focus();await expect(panel(page).locator('.component-details h3')).toHaveText('Giao tiếp USB–UART')
 await expect(panel(page).locator('.component-details')).toContainText('Nếu /5v được cấp 5 V')
 await expect(panel(page).locator('[data-source-caveat-r22="usb-uart"] a')).toHaveAttribute('href','https://www.silabs.com/documents/public/data-sheets/CP2102-9.pdf')
 await feature.click();await expect(feature).toHaveAttribute('aria-pressed','true')
 await panel(page).locator('.component-details').screenshot({path:info.outputPath('lesson-r22-'+width+'.png')})
})
test('catalog network failure keeps lesson and draft available with an explicit retry',async({page})=>{
 const catalog='**/src/lib/boardCatalogModels.ts*'
 await page.route(catalog,route=>route.abort('failed'))
 await open(page)
 await expect(panel(page).getByRole('alert')).toContainText('Chưa tải được dữ liệu đúng phiên bản board')
 await expect(panel(page).getByRole('button',{name:'Thử lại dữ liệu board',exact:true})).toBeVisible()
 await expect(panel(page).locator('.pin-flow-explorer')).toHaveCount(0)
 await page.getByRole('tab',{name:'Code',exact:true}).click();await expect(page.locator('#lesson-code')).toContainText('Chương trình làm đèn nhấp nháy')
 await page.getByRole('button',{name:'Tự viết code C++',exact:true}).click()
 const editor=page.getByRole('textbox',{name:'Code Arduino C++',exact:true})
 const edited=await editor.inputValue()+'\n// keep this text after reconnecting'
 await editor.fill(edited)
 await page.getByRole('tab',{name:'Board và pinout',exact:true}).click()
 await page.unroute(catalog)
 await panel(page).getByRole('button',{name:'Thử lại dữ liệu board',exact:true}).click()
 await expect(panel(page).locator('[data-board-pin-id]')).toHaveCount(30,{timeout:10000})
 await page.getByRole('tab',{name:'Code',exact:true}).click();await expect(editor).toHaveValue(edited)
 expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe('{"preserve":"existing user draft bytes"}')
})
test('delayed old inspection cannot overwrite the newly selected board',async({page})=>{
 let release;const gate=new Promise(resolve=>release=resolve)
 await page.route('**/src/lib/boardCatalogModels.ts*',async route=>{await gate;await route.continue()})
 const selector=await open(page)
 await selector.selectOption('raspberry-pi-pico-2-h');await selector.selectOption('arduino-uno-r3');release()
 const pins=await expectedPins(page,'arduino-uno-r3');await exactList(page,pins)
 await expect(selector).toHaveValue('arduino-uno-r3');expect(new URL(page.url()).searchParams.get('referenceBoard')).toBe('arduino-uno-r3')
 await expect(panel(page).locator('[data-board-pin-id="'+pins.at(-1).id+'"]').first()).toBeVisible()
})

test('canvas pin selection survives header hover, keyboard orbit and wheel zoom',async({page})=>{
 test.setTimeout(90000);await page.setViewportSize({width:1440,height:1000})
 await page.goto('/learn/esp32-led?board=esp32-devkit')
 await page.evaluate(async()=>{
  const source=await fetch('/src/components/board/BoardViewer.tsx').then(r=>r.text()),url=[...source.matchAll(/import\(["']([^"']+)["']\)/g)].map(m=>m[1]).find(url=>/\/BoardScene\.ts(?:\?|$)/.test(url))
  if(!url)throw Error('Actual scene module missing')
  const{BoardScene}=await import(url),create=BoardScene.create;BoardScene.create=function(...args){const scene=create.apply(this,args);window.__lessonPinScene=scene;return scene}
 })
 await page.getByRole('tab',{name:'Board và pinout',exact:true}).click()
 await panel(page).getByRole('button',{name:'PCB tham chiếu',exact:true}).click()
 const canvas=panel(page).locator('canvas');await expect(canvas).toBeVisible();await canvas.scrollIntoViewIfNeeded()
 await expect.poll(()=>page.evaluate(()=>Boolean(window.__lessonPinScene?.batches?.length))).toBe(true)
 const hit=await page.evaluate(()=>{
  const s=window.__lessonPinScene,r=s.canvas.getBoundingClientRect()
  for(const pin of s.pins){const p=s.projectPin(pin.id);if(!p?.visible)continue
   for(const dx of [0,-3,3])for(const dy of [0,-3,3]){const x=p.x+dx,y=p.y+dy;if(x<r.x||x>r.right||y<r.y||y>r.bottom||y<0||y>innerHeight)continue
    const feature=s.pick(x,y);if(s.pickPin(x,y)===pin.id&&feature)return{x,y,pinId:pin.id,pinLabel:pin.label,feature}
   }
  }return null
 })
 expect(hit,'actual header surface with both feature hover and physical pin pick').not.toBeNull()
 await page.mouse.move(hit.x,hit.y)
 await expect(panel(page).locator('.component-details h3')).not.toHaveText(hit.pinLabel)
 await page.mouse.click(hit.x,hit.y)
 await expect(panel(page).locator('[data-board-pin-id="'+hit.pinId+'"]').first()).toHaveAttribute('aria-pressed','true')
 await expect(panel(page).locator('.component-details h3')).toHaveText(hit.pinLabel)

 await canvas.focus()
 await page.mouse.move(hit.x+1,hit.y)
 await page.mouse.move(hit.x,hit.y)
 const heading=panel(page).locator('.component-details h3')
 await expect(heading).not.toHaveText(hit.pinLabel)
 for(let turn=0;turn<10;turn++){
  await page.keyboard.press('ArrowDown')
  if(await page.evaluate(({x,y,feature})=>window.__lessonPinScene.pick(x,y)!==feature,hit))break
 }
 expect(await page.evaluate(({x,y})=>window.__lessonPinScene.pick(x,y),hit),'camera no longer shows the same feature under the pointer').not.toBe(hit.feature)
 await expect(heading).toHaveText(hit.pinLabel,{timeout:6000})
 await page.keyboard.press('Home')
 await page.mouse.move(hit.x+1,hit.y)
 await page.mouse.move(hit.x,hit.y)
 await expect(heading).not.toHaveText(hit.pinLabel)
 await page.mouse.wheel(0,-80)
 await expect(heading).toHaveText(hit.pinLabel)
 await expect(panel(page).locator('[data-board-pin-id="'+hit.pinId+'"]').first()).toHaveAttribute('aria-pressed','true')
})
