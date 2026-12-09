import{test,expect}from'@playwright/test'
import fs from'node:fs'
const id='esp32-s2-devkitc-1',proposal=JSON.parse(fs.readFileSync(new URL('../docs/software/2026-12-01-s2-switch-inspection-r20-proposal.json',import.meta.url)))
const seatConfig=JSON.parse(fs.readFileSync(new URL('../docs/research/2026-11-29-c49-direct-board-mount-r2-proposal.json',import.meta.url)))
test.beforeEach(async({context,page})=>{
 await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort())
 await page.route('**/api/local-tools/**',r=>r.fulfill({status:404}))
 await page.addInitScript(()=>localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1})))
})
for(const width of[375,1440])test(`R20 catalog2D and actual3D hover retains four source identities at${width}`,async({page},info)=>{
 test.setTimeout(150000);await page.setViewportSize({width,height:1000});await page.goto(`/boards?board=${id}&view=top`)
 const top=page.getByRole('region',{name:'Mặt board 2D'}),picker=top.getByRole('combobox',{name:'Linh kiện trên board',exact:true})
 await expect(picker).toBeVisible({timeout:25000})
 for(const c of proposal.featureTextChanges){await picker.selectOption(c.featureId);await expect(top.locator(`[data-board-feature-id="${c.featureId}"]`)).toBeVisible();await expect(top).toContainText(c.after)}
 await page.evaluate(async()=>{const source=await fetch('/src/components/board/BoardViewer.tsx').then(r=>r.text()),url=[...source.matchAll(/import\(["']([^"']+)["']\)/g)].map(m=>m[1]).find(u=>/\/BoardScene\.ts(?:\?|$)/.test(u));if(!url)throw Error('Scene import missing');const{BoardScene}=await import(url),create=BoardScene.create;BoardScene.create=function(...args){const s=create.apply(this,args);window.__r20Scene=s;return s}})
 await page.evaluate(board=>{history.pushState({},'',`/boards?board=${board}&view=3d&feature=model-sw1`);dispatchEvent(new PopStateEvent('popstate'))},id)
 const host=page.locator('.board-cad-interactive'),canvas=host.locator('canvas')
 await expect(canvas).toBeVisible();await expect.poll(()=>page.evaluate(()=>Boolean(window.__r20Scene?.batches?.length))).toBe(true)
 const hits=[]
 for(const c of proposal.featureTextChanges){
  await host.locator('.board-feature-list').getByRole('button',{name:new RegExp('^'+c.after.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))}).click()
  await host.getByRole('button',{name:'Tập trung vào linh kiện đang chọn',exact:true}).click();await canvas.scrollIntoViewIfNeeded()
  const hit=await page.evaluate(fid=>{const s=window.__r20Scene,r=s.canvas.getBoundingClientRect();for(const u of[.5,.4,.6,.3,.7,.2,.8])for(const v of[.5,.4,.6,.3,.7,.2,.8]){const x=r.x+u*r.width,y=r.y+v*r.height;if(y>0&&y<innerHeight&&s.pick(x,y)===fid)return{x,y}}return null},c.featureId)
  expect(hit,c.featureId).not.toBeNull();await page.mouse.move(hit.x,hit.y)
  await expect(host.locator('.board-cad-details > .eyebrow')).toHaveText('ĐANG DI CHUỘT LÊN')
  await expect(host.locator('.board-cad-details > h3')).toHaveText(c.after)
  hits.push({id:c.featureId,...hit})
 }
 const disclosure=page.locator('details').filter({has:page.locator('summary',{hasText:'SWD, debug và đầu cắm phụ'})})
 await disclosure.locator('summary').first().click()
 for(const c of proposal.logicalLookupTextChanges){const section=disclosure.getByRole('region',{name:c.title});await expect(section).toContainText(c.note);await expect(section.getByRole('button')).toHaveCount(0)}
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)
 await info.attach('actual-mesh-hover',{body:Buffer.from(JSON.stringify({width,hits})),contentType:'application/json'})
})
for(const width of[375,1440])test(`R20 mounted bench2D3D inspection keeps exact draft at${width}`,async({page},info)=>{
 test.setTimeout(120000);await page.setViewportSize({width,height:1000});await page.goto(`/build/freestyle?board=${id}`)
 await expect(page.locator('[data-board-feature-2d="model-sw1"]').first()).toBeAttached({timeout:25000})
 await page.getByRole('tab',{name:/^(?:\d+\s+)?Thêm linh kiện$/}).click()
 await page.getByLabel('Mẫu breadboard').selectOption(seatConfig.breadboard.spec)
 const seat=page.locator('[aria-label^="Cắm "][aria-label$=" lên Adafruit #239"]')
 await seat.getByRole('button',{name:'Cắm lên breadboard',exact:true}).click()
 await seat.getByRole('button',{name:/^Xác nhận cắm /}).click()
 await expect(page.locator('[data-diagram-part="board"]')).toHaveAttribute('data-board-seated','true')
 // Wait for the explicit seat operation to autosave; subsequent inspection is read-only.
 await expect.poll(()=>page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).not.toBeNull()
 const before=await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))
 for(const c of proposal.featureTextChanges){await page.locator(`[data-board-feature-2d="${c.featureId}"]`).first().focus();await expect(page.locator('[data-board-feature-info]')).toContainText(c.after)}
 await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click()
 const host=page.getByRole('region',{name:'Lắp mạch 3D'})
 await expect(host.locator('canvas')).toBeVisible();await expect(host.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model',{timeout:30000})
 await host.locator('.freestyle-feature-list summary').click();const pick=host.getByRole('combobox',{name:'Chọn linh kiện hoặc nhóm CAD3D',exact:true})
 for(const c of proposal.featureTextChanges){await pick.selectOption(c.featureId);await expect(host.locator('[data-selected-feature-actions]')).toHaveAttribute('data-selected-feature-actions',c.featureId);await expect(host.locator('[data-selected-feature-actions]')).toContainText(c.after);await expect(host.getByRole('button',{name:'Phóng gần linh kiện',exact:true})).toBeEnabled()}
 await page.getByRole('button',{name:'Lắp mạch 2D',exact:true}).click()
 await expect(page.locator('[data-diagram-part="board"]')).toHaveAttribute('data-board-seated','true')
 expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(before)
 await page.screenshot({path:info.outputPath('s2-mounted-labels.png'),fullPage:true})
})
