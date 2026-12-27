import {test,expect} from '@playwright/test'
import {readFile} from 'node:fs/promises'
const openContactNotes=page=>page.locator('.bench-board-notes').first().evaluate(notes=>{notes.open=true})
test.beforeEach(async({page})=>{await page.addInitScript(()=>localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1})));await page.route('**/api/local-tools/**',r=>r.fulfill({status:404}))})
async function seed(page,{seated=false,legacy=false,led=false}={}){
 await page.goto('/build/freestyle')
 return page.evaluate(async({seated,legacy,led})=>{
  const f=await import('/src/lib/freestyle/freestyleCircuit.ts'),mount=await import('/src/lib/c49BoardMount.ts');let w=f.workspaceWithFreestyleBoard(f.blankFreestyleWorkspace(),'seeed-xiao-esp32-s3')
  if(seated){w.doc=f.withFreestyleBreadboard(w.doc,mount.C49_SPEC);const result=f.changeC49BoardSeat(w,8);if(result.error)throw Error(result.error);w={...w,...result}}
  if(led){const r=f.placePart(w.doc,'resistor',{col:39,row:2}),l=f.placePart(r.doc,'led',{col:49,row:2});if(!r.partId||!l.partId)throw Error('Missing LED fixture');w.doc=l.doc;w.doc.parts.find(p=>p.id===r.partId).value={ohm:470};const pin=(partId,pinId)=>({kind:'pin',partId,pinId}),hole=holeId=>({kind:'hole',holeId});for(const [a,b]of [[hole('bb1:13b'),pin(r.partId,'a')],[pin(r.partId,'b'),pin(l.partId,'anode')],[pin(l.partId,'cathode'),hole('bb1:9h')]])w.doc=f.addFreestyleWire(w.doc,a,b);w.code='void setup(){pinMode(6,OUTPUT);} void loop(){digitalWrite(6,HIGH);delay(100);}'}
  if(legacy){const board=w.doc.parts.find(p=>p.type==='board');delete board.boardProfile.mappingRevision;delete board.boardProfile.mappingSha256;if(board.boardSeat)board.boardSeat={...board.boardSeat,profile:mount.C49_R2};if(board.boardSeat)delete board.boardSeat.mappingSha256;w.identity={id:'legacy-s3-browser',revision:3}}
  const raw='\n'+JSON.stringify(w,null,2)+'\n';if(!f.parseFreestyleWorkspace(raw))throw Error('Invalid R13 fixture');localStorage.setItem('machmo-freestyle-v1',raw);return raw
 },{seated,legacy,led})
}
for(const width of [375,1440])for(const seated of [false,true])test(`R13 all14 2D3D selection and stable endpoints seated=${seated} width=${width}`,async({page},info)=>{
 test.setTimeout(120000);await page.setViewportSize({width,height:900});const raw=await seed(page,{seated});await page.goto('/build/freestyle?resume=1')
 const rows=await page.evaluate(async()=> (await import('/src/data/xiaoS3PinCorrectionR13.json')).default.assignments)
 const svg=page.locator('.breadboard-diagram-svg');await expect(svg.locator('.diagram-board-pin-hit-target')).toHaveCount(14)
 const cancelWire = page.getByRole('button', { name: /^Hủy (nối|đầu) dây$/ })
 for (const row of rows) {
   const marker = svg.locator(`[data-diagram-endpoint="board:${row.pinId}"]`)
   await marker.focus()
   await expect(page.locator(`[data-board-pin-info="${row.pinId}"]`)).toContainText(row.pinId.slice('xiao-s3-'.length).toUpperCase())
   await marker.press('Enter')
   await expect(marker).toHaveAttribute('aria-pressed', 'true')
   if (seated) {
     await expect(marker).toHaveAttribute('data-seated-hole', `bb1:${8 + row.columnOffset}${row.occupiedRow}`)
   } else {
     // Enter starts a wire on a loose board. Cancel the pending end so the
     // following Enter only tests selection and never covers the anchors.
     await expect(cancelWire).toBeVisible()
     await marker.press('Escape')
     await expect(cancelWire).toHaveCount(0)
   }
 }
 expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
 await page.evaluate(async()=>{const {AssemblyScene}=await import('/src/components/builder/AssemblyScene.ts'),update=AssemblyScene.prototype.update;AssemblyScene.prototype.update=function(...args){window.__r13Scene=this;return update.apply(this,args)}})
 await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click();const scene=page.getByRole('region',{name:'Lắp mạch 3D'});await expect(scene.locator('canvas')).toBeVisible({timeout:25000});await expect(scene.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model',{timeout:30000});await scene.getByRole('button',{name:'Nhìn từ trên',exact:true}).click();await scene.locator('.freestyle-pin-list summary').click();const choices=scene.getByRole('group',{name:'Tất cả chân trong 3D',exact:true});await expect(choices.getByRole('button')).toHaveCount(14)
 for(const row of rows){const button=choices.locator(`[data-pin-key="board:${row.pinId}"]`);await button.focus();await button.press('Enter');await expect(button).toHaveAttribute('aria-pressed','true');await expect(scene.locator(`.freestyle-assembly-pin[data-pin-key="board:${row.pinId}"]`)).toBeVisible()}
 await scene.getByRole('button',{name:'Nhìn từ dưới',exact:true}).click();await expect(scene.locator('.freestyle-assembly-pin')).toHaveCount(0)
 await scene.getByRole('button',{name:'Nhìn từ trên',exact:true}).click();await choices.locator('[data-pin-key="board:xiao-s3-d0"]').click();await page.getByRole('button',{name:/^Nối dây tại/}).click();await choices.locator('[data-pin-key="board:xiao-s3-d1"]').click();await page.getByRole('button',{name:/^Nối dây tại/}).click();await expect(page.locator('.freestyle-notice')).toContainText('Đã nối')
 const saved=await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1')),w=JSON.parse(saved);const expected=id=>{const row=rows.find(r=>r.pinId===id);return seated?{kind:'hole',holeId:`bb1:${8+row.columnOffset}${row.freeSameStripRow}`}:{kind:'pin',partId:'board',pinId:id}};expect(w.doc.wires).toHaveLength(1);expect(w.doc.wires[0].from).toEqual(expected('xiao-s3-d0'));expect(w.doc.wires[0].to).toEqual(expected('xiao-s3-d1'));expect(w.doc.parts.find(p=>p.type==='board').boardProfile.mappingRevision).toBe('MM-XIAO-S3-HEADER-REGISTRATION-R13');expect(saved).not.toBe(raw)
 await page.goto('/build/freestyle?resume=1');await expect(page.locator('.diagram-board-pin-hit-target')).toHaveCount(14);expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(saved);await page.screenshot({path:info.outputPath(`r13-${width}-${seated}.png`)})
})
for (const width of [375, 1440]) test(`R13 explains a hidden 3D pin marker without disabling selection at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 })
  await seed(page)
  await page.goto('/build/freestyle?resume=1')
  const diagram = page.locator('.breadboard-diagram-svg')
  for (const pin of ['d0', 'd1']) await diagram.locator(`[data-diagram-endpoint="board:xiao-s3-${pin}"]`).press('Enter')
  await expect(diagram.getByRole('button', { name: /board:xiao-s3-d0 nối board:xiao-s3-d1/ })).toBeVisible()
  const saved = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  expect(JSON.parse(saved).doc.wires).toHaveLength(1)

  await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo', { timeout: 30_000 })
  await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
  await scene.locator('.freestyle-pin-list summary').click()
  const hiddenNote = scene.getByText('Dấu chân đang khuất hoặc nằm ngoài khung 3D.', { exact: false })
  const choosePin = async pin => {
    const button = scene.locator(`button[data-pin-key="board:xiao-s3-${pin}"]`)
    await button.press('Enter')
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(scene.getByRole('button', { name: new RegExp(`Nối dây tại .*${pin.toUpperCase()}$`) })).toBeEnabled()
  }

  await choosePin('d0')
  await expect(scene.locator('.freestyle-assembly-pin[data-pin-key="board:xiao-s3-d0"]')).toHaveCount(0)
  await expect(hiddenNote).toBeVisible()
  await choosePin('d5')
  await expect(scene.locator('.freestyle-assembly-pin[data-pin-key="board:xiao-s3-d5"]')).toBeVisible()
  await expect(hiddenNote).toHaveCount(0)
  await scene.getByRole('button', { name: 'Nhìn từ dưới', exact: true }).click()
  await expect(hiddenNote).toBeVisible()
  await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
  await expect(hiddenNote).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(saved)
})

for(const width of [375,1440])test('R13 legacy preview cancel adopt LED and exact recovery at '+width,async({page},info)=>{
 test.setTimeout(120000);await page.setViewportSize({width,height:900});const raw=await seed(page,{seated:true,legacy:true,led:true});await page.goto('/build/freestyle?resume=1');const review=page.getByRole('region',{name:'Rà soát ánh xạ XIAO S3 R13'}),run=page.locator('.freestyle-work-actions').getByRole('button',{name:'▶ Chạy',exact:true}),saved=()=>page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))
 await expect(run).toBeDisabled();expect(await saved()).toBe(raw);await review.getByRole('button',{name:'Tạo bản sao R13 để rà soát'}).click();await expect(review.locator('tbody tr')).toHaveCount(14);await expect(run).toBeDisabled();expect(await saved()).toBe(raw);await review.getByRole('button',{name:'Hủy bản sao R13'}).click();expect(await saved()).toBe(raw);await openContactNotes(page)
 await review.getByRole('button',{name:'Tạo bản sao R13 để rà soát'}).click();await expect(review.getByRole('button',{name:'Chấp nhận và lưu bản sao R13'})).toBeDisabled();await review.getByRole('checkbox').check();await review.getByRole('button',{name:'Chấp nhận và lưu bản sao R13'}).click();await openContactNotes(page);await expect(review).toContainText('đã chấp nhận');const adopted=JSON.parse(await saved());expect(adopted.xiaoS3Upgrade.originalRaw).toBe(raw);expect(adopted.identity.id).not.toBe('legacy-s3-browser');expect(adopted.doc.wires).toEqual(JSON.parse(raw).doc.wires);await run.click();await expect(page.locator('[data-diagram-part="led1"]')).toHaveClass(/is-lit/);await page.locator('.freestyle-work-actions').getByRole('button',{name:'■ Dừng',exact:true}).click()
 const pending=page.waitForEvent('download');await review.getByRole('button',{name:'Tải dữ liệu gốc R13'}).click();expect(await readFile(await(await pending).path(),'utf8')).toBe(raw);await page.goto('/build/freestyle?resume=1');await openContactNotes(page);await expect(review).toContainText('đã chấp nhận');expect(JSON.parse(await saved()).identity).toEqual(adopted.identity);await page.screenshot({path:info.outputPath('r13-adopted-'+width+'.png')})
})

test('R13 quota and changed-tab adoption preserve original and recoverable review',async({page})=>{
 const raw=await seed(page,{legacy:true});await page.goto('/build/freestyle?resume=1');const review=page.getByRole('region',{name:'Rà soát ánh xạ XIAO S3 R13'});await review.getByRole('button',{name:'Tạo bản sao R13 để rà soát'}).click();await review.getByRole('checkbox').check()
 await page.evaluate(()=>{window.__r13SetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='machmo-freestyle-v1')throw new DOMException('quota','QuotaExceededError');return window.__r13SetItem.call(this,k,v)}})
 await review.getByRole('button',{name:'Chấp nhận và lưu bản sao R13'}).click();await expect(review).toContainText('đang rà soát');expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
 await page.evaluate(()=>{Storage.prototype.setItem=window.__r13SetItem;localStorage.setItem('machmo-freestyle-v1','other-tab-data')});await review.getByRole('button',{name:'Chấp nhận và lưu bản sao R13'}).click();await expect(page.getByRole('status').filter({hasText:'tab khác'}).first()).toBeVisible();expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe('other-tab-data')
})

for(const width of [375,1440])test('R13 catalog14 source-reference markers 2D3D and underside at '+width,async({page},info)=>{
 test.setTimeout(120000);await page.setViewportSize({width,height:900});await page.goto('/boards?board=seeed-xiao-esp32-s3&view=top');const top=page.getByRole('region',{name:'Mặt board 2D',exact:true});await expect(top.locator('[data-board-pad]')).toHaveCount(14)
 const rows=await page.evaluate(async()=> (await import('/src/data/xiaoS3PinCorrectionR13.json')).default.assignments)
 for(const row of rows){const marker=top.locator(`[data-board-pad="${row.pinId}"]`);await marker.focus();await marker.press('Enter');await expect(page).toHaveURL(new RegExp('pin='+row.pinId));await expect(top.locator('.top-board-inspector')).toContainText(row.pinId.slice('xiao-s3-'.length).toUpperCase())}
 await page.evaluate(async()=>{const{BoardScene}=await import('/src/components/board/BoardScene.ts'),create=BoardScene.create;BoardScene.create=function(...args){const s=create.apply(this,args);window.__r13Catalog=s;return s}})
 await page.getByRole('button',{name:'PCB 3D',exact:true}).click();const canvas=page.locator('.board-viewer-canvas');await canvas.scrollIntoViewIfNeeded();await expect(canvas).toBeVisible();await expect(page.locator('.board-viewer-overlay')).toHaveCount(0,{timeout:30000})
 for(const row of rows){await canvas.scrollIntoViewIfNeeded();const point=await page.evaluate(id=>window.__r13Catalog.projectPin(id),row.pinId);expect(point?.visible,row.pinId+' projection').toBe(true);expect(await page.evaluate(p=>window.__r13Catalog.pickPin(p.x,p.y),point)).toBe(row.pinId);await page.mouse.move(point.x,point.y);await expect(page.locator(`[data-board-contact-hover="${row.pinId}"]`)).toContainText('Mặt trên');await page.mouse.click(point.x,point.y);await expect(page).toHaveURL(new RegExp('pin='+row.pinId))}
 await page.evaluate(()=>window.__r13Catalog.rotate(0,-3));expect(await page.evaluate(()=>window.__r13Catalog.pins.every(p=>!window.__r13Catalog.projectPin(p.id)?.visible))).toBe(true);await canvas.screenshot({path:info.outputPath('r13-catalog-underside-'+width+'.png')})
})

test('R13 empty-space pointer skips contact rays while nearby contact keeps occlusion checks',async({page})=>{
 test.setTimeout(90000);await page.setViewportSize({width:1440,height:900});await seed(page);await page.goto('/build/freestyle?resume=1')
 await page.evaluate(async()=>{const{AssemblyScene}=await import('/src/components/builder/AssemblyScene.ts'),update=AssemblyScene.prototype.update;AssemblyScene.prototype.update=function(...args){window.__r13Perf=this;return update.apply(this,args)}})
 await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click();const scene=page.getByRole('region',{name:'Lắp mạch 3D'}),canvas=scene.locator('canvas');await expect(canvas).toBeVisible();await expect(scene.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model',{timeout:30000});await scene.getByRole('button',{name:'Nhìn từ trên',exact:true}).click();await canvas.scrollIntoViewIfNeeded()
 const far=await page.evaluate(()=>{const s=window.__r13Perf,r=s.canvas.getBoundingClientRect(),original=s.isPointVisible.bind(s);window.__r13PerfCounts={rays:0,events:0};s.isPointVisible=(...args)=>{window.__r13PerfCounts.rays++;return original(...args)};s.canvas.addEventListener('pointermove',()=>window.__r13PerfCounts.events++);return{x:r.left+5,y:r.top+5}})
 await page.mouse.move(0,0);await page.evaluate(()=>{window.__r13PerfCounts.rays=0;window.__r13PerfCounts.events=0});await page.mouse.move(far.x,far.y);await expect.poll(()=>page.evaluate(()=>window.__r13PerfCounts.events)).toBeGreaterThan(0);expect(await page.evaluate(()=>window.__r13PerfCounts.rays)).toBe(0)
 const near=await page.evaluate(async()=>{const f=await import('/src/lib/freestyle/freestyleCircuit.ts'),a=await import('/src/lib/freestyle/freestyleAssembly.ts'),w=f.parseFreestyleWorkspace(localStorage.getItem('machmo-freestyle-v1')),s=window.__r13Perf,r=s.canvas.getBoundingClientRect(),p=s.project(a.freestyleAssembly(w.doc,w.boardId,w.pinMap).pinPoints['board:xiao-s3-d5'].map(v=>v/1000));window.__r13PerfCounts.rays=0;return{x:r.left+p.x,y:r.top+p.y}})
 await page.mouse.move(near.x,near.y);await expect.poll(()=>page.evaluate(()=>window.__r13PerfCounts.rays)).toBeGreaterThan(0);expect(await page.evaluate(()=>window.__r13PerfCounts.rays)).toBeLessThan(4);await expect(scene.locator('.freestyle-inspection-info strong')).toContainText('D5 · J2.6/18')
})
