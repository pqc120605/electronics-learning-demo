import {test,expect} from '@playwright/test'
import fs from 'node:fs'
const data=JSON.parse(fs.readFileSync('src/data/featherOnboardPadLookupR17.json','utf8'))
test.beforeEach(async({page,context})=>{
 await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort())
 await page.route('**/api/local-tools/**',r=>r.fulfill({status:404}))
 await page.addInitScript(()=>localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1})))
})
async function checkTable(host,record){
 const d=host.locator('[data-cad-pad-lookup-r17]');await expect(d).toHaveAttribute('data-reference',record.reference)
 await expect(d).not.toHaveAttribute('open','');await d.locator('summary').click();await expect(d).toHaveAttribute('open','')
 await expect(d).not.toContainText('không thêm chân nối dây');await expect(d.locator('tbody tr')).toHaveCount(record.pads.length)
 const bounds=await d.evaluate(el=>({left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right,viewport:innerWidth,notes:[...el.querySelectorAll('p')].map(p=>({client:p.clientWidth,scroll:p.scrollWidth,right:p.getBoundingClientRect().right}))}))
 expect(bounds.left).toBeGreaterThanOrEqual(0);expect(bounds.right).toBeLessThanOrEqual(bounds.viewport+1)
 for(const note of bounds.notes){expect(note.scroll).toBeLessThanOrEqual(note.client+1);expect(note.right).toBeLessThanOrEqual(bounds.right+1)}
 for(let i=0;i<record.pads.length;i++){const row=d.locator('tbody tr').nth(i),pad=record.pads[i];await expect(row).toContainText(pad.number);await expect(row).toContainText(pad.net??'Không có net trong hai nguồn');await expect(row).toContainText(pad.padKind)}
 return d
}
for(const width of [375,1440])for(const model of data.models)test(`R17 catalog2D ${model.boardId} at${width}`,async({page},info)=>{
 await page.setViewportSize({width,height:1000});await page.goto(`/boards?board=${model.boardId}&view=top`)
 const top=page.getByRole('region',{name:'Mặt board 2D'}),parts=top.getByRole('combobox',{name:'Linh kiện trên board',exact:true}),part=model.records.find(r=>r.reference==='CONN1')
 await expect(parts).toBeVisible({timeout:25000});await parts.selectOption(part.featureId);await checkTable(top,part)
 const next=model.records.find(r=>r.pads.some(p=>p.net===null));await parts.selectOption(next.featureId);await checkTable(top,next)
 const graphic=model.records.find(r=>!r.pads.length);await parts.selectOption(graphic.featureId);const d=await checkTable(top,graphic);await expect(d).toContainText('Dấu in CAD không có pad')
 // TFT CONN1's rectangular envelope is occluded by Q3; test a real exposed
 // Q3 hit instead of forcing a pointer through that other component.
 const hoverPart=model.records.find(r=>r.reference===(model.boardId.includes('tft')?'Q3':'CONN1'))
 const target=top.locator(`[data-board-feature-id="${hoverPart.featureId}"]`)
 const preview=top.locator('[data-cad-pad-lookup-r17]')
 await target.hover()
 await expect(preview).toHaveAttribute('data-reference',hoverPart.reference)
 await preview.locator('summary').click()
 await expect(preview).toHaveAttribute('data-reference',hoverPart.reference)
 await expect(preview).toHaveAttribute('open','')
 await expect(preview.locator('tbody tr')).toHaveCount(hoverPart.pads.length)
 await page.getByRole('heading',{level:1}).hover()
 await expect(preview).toHaveAttribute('data-reference',graphic.reference)
 expect(await page.locator('body').evaluate(b=>b.scrollWidth>innerWidth+1)).toBe(false);await top.locator('.top-board-inspector').screenshot({path:info.outputPath('r17-catalog-2d.png')})
})

for(const width of [375,1440])for(const model of data.models)test(`R17 catalog3D ${model.boardId} at${width}`,async({page},info)=>{
 await page.setViewportSize({width,height:1000});const part=model.records.find(r=>r.reference==='CONN1'),next=model.records.find(r=>r.reference==='C6')
 await page.goto(`/boards?board=${model.boardId}&view=3d&feature=${part.featureId}`)
 const host=page.locator('.board-cad-interactive');await expect(host.locator('canvas')).toBeVisible({timeout:25000});await checkTable(host,part)
 const target=host.locator('.board-feature-list button').filter({hasText:/C6 ·/});await target.click();await checkTable(host,next)
 // Keyboard preview must survive moving focus from the feature list to its table.
 const connector=host.locator('.board-feature-list button').filter({hasText:/CONN1/});await connector.focus();await host.locator('[data-cad-pad-lookup-r17] summary').focus();await page.keyboard.press('Enter')
 await expect(host.locator('[data-cad-pad-lookup-r17]')).toHaveAttribute('data-reference','CONN1');await expect(host.locator('[data-cad-pad-lookup-r17]')).toHaveAttribute('open','')
 expect(await page.locator('body').evaluate(b=>b.scrollWidth>innerWidth+1)).toBe(false);await host.locator('[data-cad-pad-lookup-r17]').screenshot({path:info.outputPath('r17-catalog-3d.png')})
})

for(const width of [375,1440])for(const model of data.models)test(`R17 bench2D3D ${model.boardId} at${width}`,async({page},info)=>{
 test.setTimeout(90000);await page.setViewportSize({width,height:1000});await page.goto(`/build/freestyle?board=${model.boardId}`)
 await expect(page.locator('[data-board-art]')).toHaveAttribute('data-board-art',model.boardId,{timeout:25000});const before=await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))
 const part=model.records.find(r=>r.reference==='CONN1'),next=model.records.find(r=>r.reference==='C6'),target=page.locator(`[data-board-feature-2d="${part.featureId}"]`).first()
 const backConnector=model.boardId==='adafruit-feather-esp32-s3-tft-5483'
 const lowerFace=page.getByRole('button',{name:'Mặt dưới board',exact:true})
 if(backConnector) await lowerFace.click()
 await expect(target).toBeVisible({timeout:25000})
 await target.focus();const panel=page.locator('[data-board-feature-info]');await checkTable(panel,part)
 if(backConnector) await lowerFace.click()
 await page.locator(`[data-board-feature-2d="${next.featureId}"]`).first().focus();await checkTable(panel,next)
 await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click();const scene=page.getByRole('region',{name:'Lắp mạch 3D'})
 await expect(scene.locator('canvas')).toBeVisible();await expect(scene.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model',{timeout:30000})
 await scene.locator('.freestyle-feature-list summary').click();const picker=scene.getByRole('combobox',{name:'Chọn linh kiện hoặc nhóm CAD3D',exact:true})
 await picker.selectOption(part.featureId);await checkTable(scene,part);await picker.selectOption(next.featureId);await checkTable(scene,next)
 const visibleInfo=scene.locator('[data-board-feature-3d]'),lastNote=visibleInfo.locator('.board-pad-net-note').last();await lastNote.scrollIntoViewIfNeeded();await expect(lastNote).toBeInViewport()
 expect(await lastNote.evaluate(note=>{const n=note.getBoundingClientRect(),a=note.closest('aside').getBoundingClientRect(),x=Math.max(n.left,a.left)+Math.min(n.width,a.width)/2,y=(Math.max(n.top,a.top,0)+Math.min(n.bottom,a.bottom,innerHeight))/2;return note.contains(document.elementFromPoint(x,y))})).toBe(true)
 await visibleInfo.screenshot({path:info.outputPath('r17-bench-3d.png')});expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(before)
 expect(await page.locator('body').evaluate(b=>b.scrollWidth>innerWidth+1)).toBe(false)
})

test('R17 failed lookup preserves geometry and target contact selection; unrelated boards do not load dataset',async({page})=>{
 const records=/\/featherOnboardPadLookupR17(?:-[^/?]+)?\.json(?:\?.*)?$/
 const requested=[];page.on('request',r=>{if(r.resourceType()==='fetch' && records.test(r.url()))requested.push(r.url())})
 await page.goto('/boards?board=adafruit-qtpy-esp32-c3-5405&view=top');await expect(page.locator('[data-board-feature-id="cad-c8"]')).toBeVisible({timeout:25000})
 expect(requested).toEqual([])
 await page.route(records,r=>r.request().resourceType()==='fetch'?r.fulfill({status:503,body:'unavailable'}):r.continue())
 await page.goto('/boards?board=adafruit-feather-esp32-s3-5323&view=top');const top=page.getByRole('region',{name:'Mặt board 2D'}),parts=top.getByRole('combobox',{name:'Linh kiện trên board',exact:true})
 await expect(parts).toBeVisible({timeout:25000});await parts.selectOption('cad-conn1');await expect(top).toContainText('Không tải được bảng pad/net R17');await expect(top.locator('[data-cad-pad-lookup-r17]')).toHaveCount(0);await expect(top.locator('[data-board-feature-id="cad-c6"]')).toBeVisible()
 const pins=top.getByRole('combobox',{name:'Chân header',exact:true}),pin=await pins.locator('option').nth(1).getAttribute('value');await pins.selectOption(pin);await expect(pins).toHaveValue(pin);await expect(top.locator(`[data-board-pad="${pin}"]`)).toHaveAttribute('aria-pressed','true')
})

for(const model of data.models)test(`R17 actual mesh hover to disclosure ${model.boardId}`,async({page})=>{
 test.setTimeout(90000);await page.setViewportSize({width:1440,height:1000});await page.goto(`/boards?board=${model.boardId}&view=top`)
 await page.evaluate(async()=>{const source=await fetch('/src/components/board/BoardViewer.tsx').then(r=>r.text()),url=[...source.matchAll(/import\(["']([^"']+)["']\)/g)].map(m=>m[1]).find(u=>/\/BoardScene\.ts(?:\?|$)/.test(u));if(!url)throw Error('Actual catalog scene URL missing');const {BoardScene}=await import(url),create=BoardScene.create;BoardScene.create=function(...args){const scene=create.apply(this,args);window.__r17Catalog=scene;return scene}})
 await page.evaluate(id=>{history.pushState({},'',`/boards?board=${id}&view=3d`);dispatchEvent(new PopStateEvent('popstate'))},model.boardId)
 const host=page.locator('.board-cad-interactive'),canvas=host.locator('canvas');await expect(canvas).toBeVisible();await canvas.scrollIntoViewIfNeeded();await expect.poll(()=>page.evaluate(()=>Boolean(window.__r17Catalog?.batches?.length))).toBe(true)
 const hit=await page.evaluate(ids=>{const s=window.__r17Catalog,r=s.canvas.getBoundingClientRect();for(const u of [.5,.4,.6,.3,.7,.2,.8])for(const v of [.5,.4,.6,.3,.7,.2,.8]){const x=r.x+r.width*u,y=r.y+r.height*v,id=s.pick(x,y);if(y>0&&y<innerHeight&&ids.includes(id))return{x,y,id}}return null},model.records.filter(r=>r.pads.length).map(r=>r.featureId));expect(hit).not.toBeNull()
 await page.mouse.move(hit.x,hit.y);const record=model.records.find(r=>r.featureId===hit.id);await expect(host.locator('[data-cad-pad-lookup-r17]')).toHaveAttribute('data-reference',record.reference);await checkTable(host,record)
 await page.goto(`/build/freestyle?board=${model.boardId}`);await expect(page.locator('[data-board-art]')).toHaveAttribute('data-board-art',model.boardId)
 await page.evaluate(async()=>{const text=await fetch('/src/components/freestyle/FreestyleAssemblyView.tsx').then(r=>r.text()),url=[...text.matchAll(/from ["']([^"']+)["']/g)].map(m=>m[1]).find(u=>/\/AssemblyScene\.ts(?:\?|$)/.test(u));const{AssemblyScene}=await import(url),create=AssemblyScene.create;AssemblyScene.create=function(...args){const scene=create.apply(this,args);window.__r17Bench=scene;return scene}})
 await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click();const bench=page.getByRole('region',{name:'Lắp mạch 3D'}),bc=bench.locator('canvas');await expect(bc).toBeVisible();await expect(bench.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model',{timeout:30000});await bc.scrollIntoViewIfNeeded()
 const bh=await page.evaluate(async({boardId,ids})=>{const {loadBoardCatalogModel}=await import('/src/lib/boardCatalogModels.ts'),{boardFeatureAtNode}=await import('/src/lib/boardInspection.ts'),m=await loadBoardCatalogModel(boardId),s=window.__r17Bench,r=s.canvas.getBoundingClientRect();for(const u of [.5,.4,.6,.3,.7,.2,.8])for(const v of [.5,.4,.6,.3,.7,.2,.8]){const x=r.x+r.width*u,y=r.y+r.height*v,p=s.pick(x,y),id=p?.partId==='board'?boardFeatureAtNode(m,p.nodeName)?.id:undefined;if(y>0&&y<innerHeight&&ids.includes(id))return{x,y,id}}return null},{boardId:model.boardId,ids:model.records.filter(r=>r.pads.length).map(r=>r.featureId)});expect(bh).not.toBeNull()
 await page.mouse.move(bh.x,bh.y);await expect(bench.locator('[data-cad-pad-lookup-r17]')).toHaveAttribute('data-reference',model.records.find(r=>r.featureId===bh.id).reference);await checkTable(bench,model.records.find(r=>r.featureId===bh.id))
})

for(const model of data.models)test(`R17 all source rows ${model.boardId}`,async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:1000});await page.goto(`/boards?board=${model.boardId}&view=top`)
 const top=page.getByRole('region',{name:'Mặt board 2D'}),parts=top.getByRole('combobox',{name:'Linh kiện trên board',exact:true});await expect(parts).toBeVisible({timeout:25000})
 let total=0
 for(const record of model.records){
  await parts.selectOption(record.featureId);const d=top.locator('[data-cad-pad-lookup-r17]');await expect(d).toHaveAttribute('data-reference',record.reference);await expect(d).not.toHaveAttribute('open','');await d.locator('summary').click()
  const rows=await d.locator('tbody tr').evaluateAll(rows=>rows.map(row=>[...row.querySelectorAll('th,td')].map(cell=>cell.textContent)))
  expect(rows).toEqual(record.pads.map(p=>[p.number,p.padKind,p.net??'Không có net trong hai nguồn',p.schematicPins.length?p.schematicPins.map(s=>`${s.gate}.${s.pin}`).join(', '):'Không có pin schematic được gán']))
  total+=rows.length
 }
 expect(total).toBe(model.records.reduce((sum,r)=>sum+r.pads.length,0))
 // Switch the real route without reloading this tab; no old table or expanded state.
 await page.evaluate(()=>{history.pushState({},'', '/boards?board=adafruit-qtpy-esp32-c3-5405&view=top');dispatchEvent(new PopStateEvent('popstate'))})
 await expect(page.locator('[data-board-feature-id="cad-c8"]')).toBeVisible({timeout:25000});await expect(page.locator('[data-cad-pad-lookup-r17]')).toHaveCount(0)
})

test.describe('R17 touch and keyboard disclosure',()=>{
 test.use({hasTouch:true,viewport:{width:375,height:900}})
 test('native summary opens by touch and keyboard, horizontal overflow is locally scrollable',async({page})=>{
  await page.goto('/boards?board=adafruit-feather-esp32-s3-5323&view=top');const top=page.getByRole('region',{name:'Mặt board 2D'}),parts=top.getByRole('combobox',{name:'Linh kiện trên board',exact:true});await expect(parts).toBeVisible({timeout:25000});await parts.selectOption('cad-u1')
  const d=top.locator('[data-cad-pad-lookup-r17]'),summary=d.locator('summary');await summary.tap();await expect(d).toHaveAttribute('open','');await summary.focus();await page.keyboard.press('Space');await expect(d).not.toHaveAttribute('open','');await page.keyboard.press('Enter');await expect(d).toHaveAttribute('open','')
  const scroll=d.getByRole('region');await scroll.focus();await page.keyboard.press('ArrowRight');await expect.poll(()=>scroll.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0)
  expect(await page.locator('body').evaluate(b=>b.scrollWidth>innerWidth+1)).toBe(false)
 })
})
