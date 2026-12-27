import {test,expect} from '@playwright/test'
import {readFile} from 'node:fs/promises'
const key='machmo-freestyle-v1'
// Contact-revision notes stay folded until the learner opens them.
const openContactNotes=page=>page.locator('.bench-board-notes').first().evaluate(notes=>{notes.open=true})
test.use({actionTimeout:10000})

test('R6 catalog 2D exposes source bottom contacts without a component JSON dataset',async({page})=>{
 await page.goto('/boards?board=seeed-xiao-esp32c3&view=top')
 const top=page.getByRole('region',{name:'Mặt board 2D'})
 await expect(top.locator('[data-board-pad]')).toHaveCount(14,{timeout:20000})
 await top.getByRole('button',{name:'Mặt sau',exact:true}).click()
 await expect(top.locator('[data-board-pad]')).toHaveCount(22)
 await expect(top.locator('svg image')).toHaveCount(0)
 await expect(top.getByRole('note').filter({hasText:'không phải ảnh chụp mặt dưới'})).toHaveCount(0)
 await top.getByRole('button',{name:'Mặt sau',exact:true}).click()
 await expect(top.locator('[data-board-pad]')).toHaveCount(14)
 await expect(top.locator('svg image')).toHaveCount(1)
})
test.beforeEach(async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1})))
 await page.route('**/api/local-tools/**',route=>route.fulfill({status:404}))
})
test('R6 catalog 3D bottom contacts expose hover details on actual geometry',async({page})=>{
 test.setTimeout(90000)
 await page.goto('/boards?board=seeed-xiao-esp32c3&view=top')
 const sites=await page.evaluate(async()=>{
  const {BoardScene}=await import('/src/components/board/BoardScene.ts'),create=BoardScene.create
  BoardScene.create=function(...args){const scene=create.apply(this,args);window.__r6Catalog=scene;return scene}
  return (await import('/src/lib/xiaoC3AuxRevision.ts')).xiaoC3Bottom.contacts
 })
 await page.getByRole('button',{name:'PCB 3D',exact:true}).click()
 const canvas=page.locator('.board-viewer-canvas')
 await expect(canvas).toBeVisible({timeout:20000})
 await expect(page.locator('.board-viewer-overlay')).toHaveCount(0,{timeout:25000})
 await page.locator('summary').filter({hasText:'SWD, debug và đầu cắm phụ'}).click()
 for(const site of sites){
  await page.getByRole('button',{name:site.reference+'.'+site.pad+' · '+site.sourceNet,exact:true}).click()
  await canvas.scrollIntoViewIfNeeded()
  // React commits the chosen pin before BoardViewer's effect flips to its side.
  // Wait for the rendered marker, not an arbitrary delay or a relaxed ray check.
  await expect(page.locator('.board-pin-target-marker')).toBeVisible()
  await expect.poll(()=>page.evaluate(id=>window.__r6Catalog.projectPin(id)?.visible,site.id)).toBe(true)
  const point=await page.evaluate(id=>window.__r6Catalog.projectPin(id),site.id)
  expect(point?.visible,site.id+' '+JSON.stringify(await page.evaluate(id=>{const s=window.__r6Catalog,p=s.pins.find(p=>p.id===id);return{model:s.modelId,azimuth:s.azimuth,elevation:s.elevation,distance:s.distance,target:s.target,anchor:p?.anchor,side:p?.surfaceSide,visible:p&&s.bottomSurfaceVisible(p)}},site.id))).toBe(true)
  await page.mouse.move(point.x,point.y)
  await expect(page.locator('[data-bottom-contact-hover="'+site.id+'"]')).toContainText(site.sourceNet)
 }
 await page.mouse.move(0,0)
 await expect(page.locator('[data-bottom-contact-hover]')).toHaveCount(0)
})
async function seedR5(page){
 await page.goto('/build/freestyle')
 const raw=await page.evaluate(async()=>{
  const fs=await import('/src/lib/freestyle/freestyleCircuit.ts')
  const state=fs.defaultFreestyleWorkspace('seeed-xiao-esp32c3')
  delete state.doc.parts[0].boardProfile.auxiliaryRevision;delete state.doc.parts[0].boardProfile.auxiliarySha256
  state.code+='\n// user retained';state.doc.parts.find(p=>p.type==='resistor').value={ohm:470};state.wireLayout={w2:{x:400,y:240}}
  const raw=JSON.stringify(state,null,2);if(!fs.parseFreestyleWorkspace(raw))throw Error('R5 seed invalid');localStorage.setItem('machmo-freestyle-v1',raw);return raw
 })
 await page.goto('/build/freestyle?resume=1');await openContactNotes(page);return raw
}
for(const width of [375,1440])test('R6 22 stablecontacts, honestbottomoverlay and actualundersiderays at '+width,async({page},info)=>{
 test.setTimeout(120000);await page.setViewportSize({width,height:900})
 await page.addInitScript(()=>performance.setResourceTimingBufferSize(5000))
 await page.goto('/build/freestyle?board=seeed-xiao-esp32c3')
 await expect(page.locator('.diagram-board-pin-hit-target')).toHaveCount(14)
 const expected=await page.evaluate(async()=> (await import('/src/lib/xiaoC3AuxRevision.ts')).xiaoC3Bottom.contacts)
 await page.getByRole('button',{name:'Hiện 8 tiếp điểm mặt dưới',exact:true}).click()
 const svg=page.locator('.breadboard-diagram-svg')
 await expect(svg.locator('.diagram-board-pin-hit-target')).toHaveCount(22)
 await expect(svg.locator('[data-board-art] image')).toHaveCount(0)
 await expect(page.getByText('Lớp tiếp điểm mặt dưới theo tọa độ CAD v1.3;',{exact:false})).toBeVisible()
 for(const site of expected){
  const target=svg.locator('[data-diagram-endpoint="board:'+site.id+'"]');await target.focus();await target.press('Enter')
  await expect(target).toHaveAttribute('aria-pressed','true')
  await expect(page.locator('[data-board-pin-info="'+site.id+'"]')).toContainText(site.sourceNet)
  await expect(page.locator('[data-board-pin-info="'+site.id+'"]')).toContainText('Mặt dưới')
  await expect(target).not.toHaveAttribute('data-seated-hole',/.+/)
  await target.press('Escape')
 }
 const positions=await page.evaluate(async()=>{
  const fs=await import('/src/lib/freestyle/freestyleCircuit.ts'),v=await import('/src/lib/freestyle/freestylePresentation.ts'),d=await import('/src/lib/breadboardDiagram.ts')
  const state=fs.parseFreestyleWorkspace(localStorage.getItem('machmo-freestyle-v1'))
  return d.buildBreadboardDiagram(state.doc,v.freestylePresentation(state.boardId,state.pinMap,state.doc)).boardPins
 })
 for(const site of expected){const point=positions.find(p=>p.pinId===site.id),target=svg.locator('[data-diagram-endpoint="board:'+site.id+'"]');expect(Number(await target.getAttribute('cx'))).toBeCloseTo(point.x,6);expect(Number(await target.getAttribute('cy'))).toBeCloseTo(point.y,6)}
 // Observe scene coordinates to discover real source contact rays, then use normal pointer events.
 // Capture the module instance actually used by the mounted app, including a Vite HMR query.
 await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click()
 const scene=page.getByRole('region',{name:'Lắp mạch 3D'}),canvas=scene.locator('canvas')
 await expect(canvas).toBeVisible({timeout:20000});await expect(scene.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model',{timeout:20000})
 await page.evaluate(async()=>{const resource=performance.getEntriesByType('resource').filter(r=>/\/src\/components\/builder\/AssemblyScene\.ts(?:\?|$)/.test(new URL(r.name).pathname+new URL(r.name).search)).at(-1);if(!resource)throw Error('Actual app AssemblyScene module was not observed');const {AssemblyScene}=await import(resource.name);for(const method of ['update','setPreset']){const original=AssemblyScene.prototype[method];AssemblyScene.prototype[method]=function(...args){window.__r6Scene=this;return original.apply(this,args)}}})
 await scene.locator('.freestyle-pin-list summary').click()
 const picker=scene.getByRole('group',{name:'Tất cả chân trong 3D',exact:true})
 await expect(picker.getByRole('button')).toHaveCount(22)
 for(const point of positions){const button=picker.locator('[data-pin-key="board:'+point.pinId+'"]');await button.focus();await button.press('Enter');await expect(button).toHaveAttribute('aria-pressed','true')}
 await scene.getByRole('button',{name:'Nhìn từ trên',exact:true}).click();await canvas.scrollIntoViewIfNeeded()
 const top=await page.evaluate(()=>{const s=window.__r6Scene;return {under:s.isUnderneath(),rect:s.canvas.getBoundingClientRect().toJSON()}});expect(top.under).toBe(false)
 for(const site of expected){
  const screen=await page.evaluate(async site=>{const fs=await import('/src/lib/freestyle/freestyleCircuit.ts'),a=await import('/src/lib/freestyle/freestyleAssembly.ts');const state=fs.parseFreestyleWorkspace(localStorage.getItem('machmo-freestyle-v1')),point=a.freestyleAssembly(state.doc,state.boardId,state.pinMap).pinPoints['board:'+site.id],s=window.__r6Scene,p=s.project(point.map(v=>v/1000)),r=s.canvas.getBoundingClientRect();return {x:r.x+p.x,y:r.y+p.y}},site)
  await page.mouse.move(screen.x,screen.y);await page.mouse.click(screen.x,screen.y)
  await expect(picker.locator('[data-pin-key="board:'+site.id+'"]')).not.toHaveAttribute('aria-pressed','true')
 }
 await scene.getByRole('button',{name:'Nhìn từ dưới',exact:true}).click();await canvas.scrollIntoViewIfNeeded()
 for(const site of expected){
  const hit=await page.evaluate(async site=>{
   const fs=await import('/src/lib/freestyle/freestyleCircuit.ts'),a=await import('/src/lib/freestyle/freestyleAssembly.ts'),rev=await import('/src/lib/xiaoC3AuxRevision.ts');const state=fs.parseFreestyleWorkspace(localStorage.getItem('machmo-freestyle-v1')),s=window.__r6Scene,point=a.freestyleAssembly(state.doc,state.boardId,state.pinMap).pinPoints['board:'+site.id],p=s.project(point.map(v=>v/1000)),r=s.canvas.getBoundingClientRect(),hit=s.pick(r.x+p.x,r.y+p.y);return {x:r.x+p.x,y:r.y+p.y,valid:hit?.partId==='board'&&rev.matchesBottomContactHit(site.id,hit.pointMm,point)}
  },site)
  expect(hit.valid,site.id+' exactsourcebottomray').toBe(true)
  await page.mouse.move(hit.x,hit.y);await expect(scene.locator('.freestyle-inspection-info').filter({hasText:site.reference+'.'+site.pad})).toContainText(site.sourceNet)
  await page.mouse.click(hit.x,hit.y);await expect(picker.locator('[data-pin-key="board:'+site.id+'"]')).toHaveAttribute('aria-pressed','true')
 }
 await page.screenshot({path:info.outputPath('r6-bottom-'+width+'.png'),fullPage:true})
})
for(const width of [375,1440])test('R5 explicitly reviewedR6 copy cancel/adopt/reload/rawrecovery at '+width,async({page})=>{
 await page.setViewportSize({width,height:900});const original=await seedR5(page)
 const panel=page.getByRole('region',{name:'Tiếp điểm mặt dưới XIAO C3 R6'})
 await expect(page.locator('.diagram-board-pin-hit-target')).toHaveCount(14)
 expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(original)
 await panel.getByRole('button',{name:'Tạo bản sao R6 để rà soát 8 tiếp điểm'}).click()
 await expect(panel.locator('tbody tr')).toHaveCount(8)
 await expect(page.locator('.freestyle-work-actions').getByRole('button',{name:'▶ Chạy',exact:true})).toBeDisabled()
 expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(original)
 await panel.getByRole('button',{name:'Hủy bản sao R6',exact:true}).click()
 expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(original)
 await openContactNotes(page);await panel.getByRole('button',{name:'Tạo bản sao R6 để rà soát 8 tiếp điểm'}).click();await panel.getByRole('checkbox').check();await panel.getByRole('button',{name:'Chấp nhận và lưu bản sao R6'}).click()
 const adopted=await page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1')))
 expect(adopted.xiaoC3AuxUpgrade.originalRaw).toBe(original);expect(adopted.identity.revision).toBe(2);expect(adopted.xiaoC3AuxUpgrade.state).toBe('adopted')
 expect(adopted.wireLayout.w2).toEqual({x:400,y:240});expect(adopted.code).toBe(JSON.parse(original).code)
 await page.goto('/build/freestyle?resume=1');await openContactNotes(page);await expect(panel).toContainText('R6 · 22')
 const pending=page.waitForEvent('download');await panel.getByRole('button',{name:'Tải dữ liệu gốc R6',exact:true}).click();expect(await readFile(await (await pending).path(),'utf8')).toBe(original)
})
test('R6 quota, stale-tab and blockedstorage retain original and reviewcopy',async({page})=>{
 const original=await seedR5(page),panel=page.getByRole('region',{name:'Tiếp điểm mặt dưới XIAO C3 R6'})
 await panel.getByRole('button',{name:'Tạo bản sao R6 để rà soát 8 tiếp điểm'}).click();await panel.getByRole('checkbox').check()
 await page.evaluate(()=>{window.__r6Set=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key==='machmo-freestyle-v1')throw new DOMException('quota','QuotaExceededError');return window.__r6Set.call(this,key,value)}})
 await panel.getByRole('button',{name:'Chấp nhận và lưu bản sao R6'}).click();await expect(panel.getByRole('heading')).toHaveText('Rà soát bản sao R6');expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(original)
 await page.evaluate(()=>{Storage.prototype.setItem=window.__r6Set;localStorage.setItem('machmo-freestyle-v1','other tab')})
 await panel.getByRole('button',{name:'Chấp nhận và lưu bản sao R6'}).click();await expect(page.getByRole('status').filter({hasText:/tab khác|chặn lưu dữ liệu/})).toContainText('tab khác')
 await page.evaluate(()=>Object.defineProperty(window,'localStorage',{configurable:true,get(){throw new DOMException('blocked','SecurityError')}}))
 await panel.getByRole('button',{name:'Chấp nhận và lưu bản sao R6'}).click();await expect(panel.getByRole('heading')).toHaveText('Rà soát bản sao R6');await expect(page.getByRole('status').filter({hasText:/tab khác|chặn lưu dữ liệu/})).toContainText('chặn lưu dữ liệu')
})
