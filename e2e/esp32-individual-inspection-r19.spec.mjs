import {test,expect} from '@playwright/test'
import fs from 'node:fs'
const board=JSON.parse(fs.readFileSync('src/data/esp32IndividualInspectionR19.json','utf8')).board
test.beforeEach(async({page,context})=>{
 await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort())
 await page.route('**/api/local-tools/**',r=>r.fulfill({status:404}))
 await page.addInitScript(()=>localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1})))
})

test('R19 actual child mesh hover takes precedence over preserved passive group',async({page},info)=>{
 test.setTimeout(90000);await page.setViewportSize({width:1440,height:1000});await page.goto('/boards?board=esp32-devkit&view=top')
 await page.evaluate(async()=>{const source=await fetch('/src/components/board/BoardViewer.tsx').then(r=>r.text()),url=[...source.matchAll(/import\(["']([^"']+)["']\)/g)].map(m=>m[1]).find(u=>/\/BoardScene\.ts(?:\?|$)/.test(u));if(!url)throw Error('Actual scene module URL missing');const {BoardScene}=await import(url),create=BoardScene.create;BoardScene.create=function(...args){const scene=create.apply(this,args);window.__r19Scene=scene;return scene}})
 await page.evaluate(()=>{history.pushState({},'','/boards?board=esp32-devkit&view=3d&feature=esp32-r19-source-c1');dispatchEvent(new PopStateEvent('popstate'))})
 const host=page.locator('.board-cad-interactive'),canvas=host.locator('canvas');await expect(canvas).toBeVisible();await canvas.scrollIntoViewIfNeeded();await expect.poll(()=>page.evaluate(()=>Boolean(window.__r19Scene?.batches?.length))).toBe(true)
 await host.getByRole('button',{name:'Tập trung vào linh kiện đang chọn',exact:true}).click();await canvas.scrollIntoViewIfNeeded()
 const probe=await page.evaluate(()=>{const s=window.__r19Scene,r=s.canvas.getBoundingClientRect(),hits=[];let hit=null;for(const u of [.5,.4,.6,.3,.7,.2,.8])for(const v of [.5,.4,.6,.3,.7,.2,.8]){const x=r.x+r.width*u,y=r.y+r.height*v,id=s.pick(x,y);hits.push({u,v,id,y});if(y>0&&y<innerHeight&&id==='esp32-r19-source-c1')hit={x,y}}return{hit,hits,rect:{x:r.x,y:r.y,width:r.width,height:r.height},target:s.target,distance:s.distance,featureNodes:[...s.featureNodes],selected:s.selectedFeatureId}});fs.writeFileSync(info.outputPath('actual-mesh-probe.json'),JSON.stringify(probe,null,2));const hit=probe.hit;expect(hit).not.toBeNull();await page.mouse.move(hit.x,hit.y)
 const d=host.locator('[data-cad-pad-lookup-r19]');await expect(d).toHaveAttribute('data-reference','C1');await d.locator('summary').click();await expect(d.locator('tbody tr')).toHaveCount(2);await expect(d).toContainText('Net PCB')
})

test('R19 load failure preserves clone base scene and exact30header contacts; unrelated board never loads payload',async({page})=>{
 const requested=[];page.on('request',r=>requested.push(r.url()));await page.goto('/boards?board=adafruit-qtpy-esp32-c3-5405&view=top');await expect(page.locator('[data-board-feature-id="cad-c8"]')).toBeVisible({timeout:25000});expect(requested.some(u=>u.includes('esp32IndividualInspectionR19.json'))).toBe(false)
 await page.route('**/esp32IndividualInspectionR19.json*',r=>r.fulfill({status:503,body:'unavailable'}));await page.goto('/boards?board=esp32-devkit&view=3d&feature=wroom-module');const host=page.locator('.board-cad-interactive');await expect(host.locator('canvas')).toBeVisible({timeout:25000});await expect(host).toContainText('Không tải được bảng pad/net R19.1');await expect(host.locator('[data-cad-pad-lookup-r19]')).toHaveCount(0)
 const contacts=host.locator('.board-pinout-header-groups button');await expect(contacts).toHaveCount(30);await contacts.last().click();await expect(contacts.last()).toHaveAttribute('aria-pressed','true')
})

test.describe('R19 touch disclosure',()=>{
 test.use({hasTouch:true,viewport:{width:375,height:900}})
 test('PCB-only table opens by touch and keyboard with source row occurrence and no stale board data',async({page})=>{
  await page.goto('/boards?board=esp32-devkit&view=3d&feature=wroom-module');const d=page.locator('[data-cad-pad-lookup-r19]');await expect(d).toBeAttached({timeout:25000});const summary=d.locator('summary');await summary.tap();await expect(d.locator('tbody tr')).toHaveCount(60);await summary.focus();await page.keyboard.press('Space');await expect(d).not.toHaveAttribute('open','');await page.keyboard.press('Enter');await expect(d).toHaveAttribute('open','')
  expect(await page.locator('body').evaluate(b=>b.scrollWidth>innerWidth+1)).toBe(false)
  await page.evaluate(()=>{history.pushState({},'','/boards?board=adafruit-qtpy-esp32-c3-5405&view=top');dispatchEvent(new PopStateEvent('popstate'))});await expect(page.locator('[data-board-feature-id="cad-c8"]')).toBeVisible({timeout:25000});await expect(page.locator('[data-cad-pad-lookup-r19]')).toHaveCount(0)
 })
})
for(const width of [375,1440])test(`R19 all26catalog CAD identities and retained groups at${width}`,async({page})=>{
 test.setTimeout(90000);await page.setViewportSize({width,height:1000});await page.goto('/boards?board=esp32-devkit&view=top')
 const host=page.getByRole('region',{name:'Mặt board 2D'}),picker=host.getByRole('combobox',{name:'Linh kiện trên board',exact:true});await expect(picker).toBeVisible({timeout:25000})
 for(const record of board.records){const back=host.getByRole('button',{name:'Mặt sau',exact:true});if((await back.getAttribute('aria-pressed')==='true')!==(record.sourcePcbPlacement.side==='back'))await back.click();await picker.selectOption(record.reference);const info=host.locator('[data-source-role-info]');await expect(info).toHaveAttribute('data-source-role-info',record.featureId);await expect(host.locator('.top-board-inspector h3')).toContainText(record.reference);await expect(host.locator('[data-cad-pad-lookup-r19]')).toHaveCount(0)}
 for(const id of ['pin-headers','board-passives','boot-reset-control']){await picker.selectOption(id);await expect(host.locator('[data-source-group-info]')).toHaveAttribute('data-source-group-info',id)}
 expect(await page.locator('body').evaluate(b=>b.scrollWidth>innerWidth+1)).toBe(false)
})
for(const width of [375,1440])test(`R19 all24bodies and2drawings bench3D source rows at${width}`,async({page},info)=>{
 test.setTimeout(120000);await page.setViewportSize({width,height:1000});await page.goto('/build/freestyle?board=esp32-devkit');await expect(page.locator('[data-board-art]')).toHaveAttribute('data-board-art','esp32-devkit',{timeout:25000})
 const before=await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))
 // Parts on the underside only have a marker while the bench shows that side.
 const children=board.records.filter(r=>r.recordMode==='new-child-of-existing-group'),back=r=>r.sourcePcbPlacement.side==='back'
 for(const record of [...children.filter(r=>!back(r)),...children.filter(back)]){if(back(record)){const lower=page.getByRole('button',{name:'Mặt dưới board',exact:true});if(await lower.getAttribute('aria-pressed')!=='true')await lower.click()}const target=page.locator(`[data-board-feature-2d="${record.featureId}"]`).first();await target.focus();await expect(page.locator('[data-board-feature-info] [data-cad-pad-lookup-r19]')).toHaveAttribute('data-reference',record.reference)}
 await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click();const host=page.getByRole('region',{name:'Lắp mạch 3D'});await expect(host.locator('canvas')).toBeVisible();await expect(host.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model',{timeout:30000});await host.locator('.freestyle-feature-list summary').click();const picker=host.getByRole('combobox',{name:'Chọn linh kiện hoặc nhóm CAD3D',exact:true});let total=0
 for(const record of board.records){await picker.selectOption(record.featureId);const d=host.locator('[data-cad-pad-lookup-r19]');await expect(d).toHaveAttribute('data-reference',record.reference);await expect(d).not.toHaveAttribute('open','');await d.locator('summary').click();await expect(d).toContainText(record.sourcePads.length?'Net PCB':'Không có pad điện');await expect(d.locator('tbody tr')).toHaveCount(record.sourcePads.length);expect(await d.locator('tbody tr').evaluateAll(rows=>rows.map(r=>[...r.querySelectorAll('th,td')].map(c=>c.textContent)))).toEqual(record.sourcePads.map(p=>[p.number,String(p.sourceRow),p.net??'Không có net trong PCB']));total+=record.sourcePads.length}
 expect(total).toBe(172);await host.locator('[data-cad-pad-lookup-r19]').screenshot({path:info.outputPath('r19-source.png')});expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(before)
})
