import {test,expect} from '@playwright/test'
import fs from 'node:fs'
const board=JSON.parse(fs.readFileSync('src/data/qtPyOnboardPadLookupR18.json','utf8')).board
test.beforeEach(async({page,context})=>{
 await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort())
 await page.route('**/api/local-tools/**',r=>r.fulfill({status:404}))
 await page.addInitScript(()=>localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1})))
})

test('R18 actual3D mesh hover opens current-source disclosure',async({page})=>{
 test.setTimeout(90000);await page.setViewportSize({width:1440,height:1000});await page.goto(`/boards?board=${board.boardId}&view=top`)
 await page.evaluate(async()=>{const source=await fetch('/src/components/board/BoardViewer.tsx').then(r=>r.text()),url=[...source.matchAll(/import\(["']([^"']+)["']\)/g)].map(m=>m[1]).find(u=>/\/BoardScene\.ts(?:\?|$)/.test(u));if(!url)throw Error('Actual scene module URL missing');const {BoardScene}=await import(url),create=BoardScene.create;BoardScene.create=function(...args){const scene=create.apply(this,args);window.__r18Scene=scene;return scene}})
 await page.evaluate(id=>{history.pushState({},'',`/boards?board=${id}&view=3d&feature=cad-c8`);dispatchEvent(new PopStateEvent('popstate'))},board.boardId)
 const host=page.locator('.board-cad-interactive'),canvas=host.locator('canvas');await expect(canvas).toBeVisible();await canvas.scrollIntoViewIfNeeded();await expect.poll(()=>page.evaluate(()=>Boolean(window.__r18Scene?.batches?.length))).toBe(true)
 await host.getByRole('button',{name:'Tập trung vào linh kiện đang chọn',exact:true}).click();await canvas.scrollIntoViewIfNeeded()
 const hit=await page.evaluate(()=>{const s=window.__r18Scene,r=s.canvas.getBoundingClientRect();for(const u of [.5,.4,.6,.3,.7,.2,.8])for(const v of [.5,.4,.6,.3,.7,.2,.8]){const x=r.x+r.width*u,y=r.y+r.height*v;if(y>0&&y<innerHeight&&s.pick(x,y)==='cad-c8')return{x,y}}return null});expect(hit).not.toBeNull();await page.mouse.move(hit.x,hit.y)
 const d=host.locator('[data-cad-pad-lookup-r18]');await expect(d).toHaveAttribute('data-reference','C8');await d.locator('summary').click();await expect(d).toHaveAttribute('open','');await expect(d.locator('tbody tr')).toHaveCount(2)
})

test('R18 load failure preserves existing board and registered contacts',async({page})=>{
 await page.route(/\/qtPyOnboardPadLookupR18(?:-[^/?]+)?\.json(?:\?.*)?$/,r=>r.request().resourceType()==='fetch'?r.fulfill({status:503,body:'unavailable'}):r.continue());await page.goto(`/boards?board=${board.boardId}&view=top`)
 const host=page.getByRole('region',{name:'Mặt board 2D'}),picker=host.getByRole('combobox',{name:'Linh kiện trên board',exact:true});await expect(picker).toBeVisible({timeout:25000});await picker.selectOption('cad-c8');await expect(host).toContainText('Không tải được bảng pad/net R18');await expect(host.locator('[data-cad-pad-lookup-r18]')).toHaveCount(0);await expect(host.locator('[data-board-feature-id="cad-c8"]')).toBeVisible()
 const pins=host.getByRole('combobox',{name:'Chân header',exact:true}),pin=await pins.locator('option').nth(1).getAttribute('value');await pins.selectOption(pin);await expect(host.locator(`[data-board-pad="${pin}"]`)).toHaveAttribute('aria-pressed','true')
})

test.describe('R18 touch disclosure',()=>{
 test.use({hasTouch:true,viewport:{width:375,height:900}})
 test('source table opens by touch and keyboard and stays within narrow viewport',async({page})=>{
  await page.goto(`/boards?board=${board.boardId}&view=3d&feature=cad-u1`);const d=page.locator('[data-cad-pad-lookup-r18]');await expect(d).toBeAttached({timeout:25000});const summary=d.locator('summary');await summary.tap();await expect(d).toHaveAttribute('open','');await summary.focus();await page.keyboard.press('Space');await expect(d).not.toHaveAttribute('open','');await page.keyboard.press('Enter');await expect(d).toHaveAttribute('open','')
  const scroll=d.getByRole('region');await scroll.focus();await page.keyboard.press('ArrowRight');await expect.poll(()=>scroll.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0);const b=await d.boundingBox();expect(b.x+b.width).toBeLessThanOrEqual(376);expect(await page.locator('body').evaluate(b=>b.scrollWidth>innerWidth+1)).toBe(false)
 })
})
for(const width of [375,1440])test(`R18 all46source records in catalog2D at${width}`,async({page},info)=>{
 test.setTimeout(120000);await page.setViewportSize({width,height:1000});await page.goto(`/boards?board=${board.boardId}&view=top`)
 const host=page.getByRole('region',{name:'Mặt board 2D'}),picker=host.getByRole('combobox',{name:'Linh kiện trên board',exact:true})
 await expect(picker).toBeVisible({timeout:25000});let total=0
 for(const record of board.records){await picker.selectOption(record.featureId);const d=host.locator('[data-cad-pad-lookup-r18]');await expect(d).toHaveAttribute('data-reference',record.reference);await expect(d).not.toHaveAttribute('open','');await d.locator('summary').click()
  const rows=await d.locator('tbody tr').evaluateAll(rows=>rows.map(r=>[...r.querySelectorAll('th,td')].map(c=>c.textContent)))
  expect(rows).toEqual(record.pads.map(p=>[p.number,p.padKind,p.net??'Không có net trong hai nguồn',p.schematicPins.length?p.schematicPins.map(s=>`${s.gate}.${s.pin}`).join(', '):'Không có pin schematic được gán']));total+=rows.length
  if(!record.existingFeature)await expect(host.locator(`[data-board-feature-id="${record.featureId}"]`)).toHaveCount(0)
 }
 expect(total).toBe(164);await picker.selectOption('cad-u-12');await expect(host).toContainText(/Mặt\s*Dưới/);await expect(host).toContainText('U$12')
 await host.locator('[data-cad-pad-lookup-r18] summary').click();const d=host.locator('[data-cad-pad-lookup-r18]'),b=await d.boundingBox();expect(b.x+b.width).toBeLessThanOrEqual(width+1)
 expect(await page.locator('body').evaluate(b=>b.scrollWidth>innerWidth+1)).toBe(false);await d.screenshot({path:info.outputPath('r18-source.png')})
})
for(const width of [375,1440])test(`R18 bench2D3D source and list-only selection at${width}`,async({page})=>{
 test.setTimeout(90000);await page.setViewportSize({width,height:1000});await page.goto(`/build/freestyle?board=${board.boardId}`)
 const target=page.locator('[data-board-feature-2d="cad-c8"]').first();await expect(target).toBeAttached({timeout:25000});const before=await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'));await target.focus()
 const d=page.locator('[data-board-feature-info] [data-cad-pad-lookup-r18]');await expect(d).toHaveAttribute('data-reference','C8');await d.locator('summary').click();await expect(d.locator('tbody tr')).toHaveCount(2)
 await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click();const host=page.getByRole('region',{name:'Lắp mạch 3D'});await expect(host.locator('canvas')).toBeVisible();await expect(host.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model',{timeout:30000});await host.locator('.freestyle-feature-list summary').click()
 const picker=host.getByRole('combobox',{name:'Chọn linh kiện hoặc nhóm CAD3D',exact:true});await picker.selectOption('cad-u-3');const lookup=host.locator('[data-cad-pad-lookup-r18]');await expect(lookup).toHaveAttribute('data-reference','U$3');await lookup.locator('summary').click();await expect(lookup).toContainText('Không có pad điện');await expect(lookup.locator('tbody tr')).toHaveCount(0)
 expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(before)
})
