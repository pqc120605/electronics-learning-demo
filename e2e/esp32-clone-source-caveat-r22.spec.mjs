import {test,expect} from '@playwright/test'
const fields=[['usb-uart','U3'],['usb-connector','J1'],['boot-button','SW1'],['reset-button','SW2'],['boot-reset-control','boot-reset-control']]
const source='https://www.silabs.com/documents/public/data-sheets/CP2102-9.pdf'
async function check(locator){
 await expect(locator).toContainText('Nếu /5v được cấp 5 V')
 await expect(locator).toContainText('3,0–3,6 V');await expect(locator).toContainText('4,2 V')
 await expect(locator).toContainText('Brij Modi');await expect(locator).toContainText('Chưa đo board thật')
 await expect(locator.getByRole('link',{name:/Nguồn giới hạn VDD/})).toHaveAttribute('href',source)
}
test.beforeEach(async({page,context})=>{
 await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort())
 await page.route('**/api/local-tools/**',r=>r.fulfill({status:404}))
 await page.addInitScript(()=>localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1})))
})
for(const width of [375,1440])test(`R22 five source caveats on bench2D3D at${width}`,async({page},info)=>{
 test.setTimeout(90000);await page.setViewportSize({width,height:1000})
 await page.goto('/build/freestyle?board=esp32-devkit')
 const target=page.locator('[data-board-feature-2d="usb-uart"]').first();await expect(target).toBeAttached({timeout:30000})
 const raw=await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))
 for(const[id]of fields){
  const node=page.locator(`[data-board-feature-2d="${id}"]`).first();await node.focus();await node.press('Enter')
  await check(page.locator('[data-board-feature-info]'))
 }
 await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click()
 const host=page.getByRole('region',{name:'Lắp mạch 3D',exact:true})
 await expect(host.locator('canvas')).toBeVisible();await expect(host.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model',{timeout:30000})
 await host.locator('.freestyle-feature-list summary').click()
 const picker=host.getByRole('combobox',{name:'Chọn linh kiện hoặc nhóm CAD3D',exact:true})
 for(const[id]of fields){await picker.selectOption(id);await check(host.locator(`[data-board-feature-3d="${id}"]`))}
 expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
 const detail=host.locator('[data-board-feature-3d="boot-reset-control"]');await detail.scrollIntoViewIfNeeded();await detail.screenshot({path:info.outputPath('r22-bench-source.png')})
})
for(const width of [375,1440])test(`R22 five source caveats in catalog2D3D at${width}`,async({page},info)=>{
 test.setTimeout(90000);await page.setViewportSize({width,height:1000});await page.goto('/boards?board=esp32-devkit&view=top')
 const top=page.getByRole('region',{name:'Mặt board 2D',exact:true}),picker=top.getByRole('combobox',{name:'Linh kiện trên board',exact:true})
 await expect(picker).toBeVisible({timeout:30000})
 for(const[,reference]of fields){await picker.selectOption(reference);await check(top.locator('.top-board-inspector'))}
 for(const[id]of fields){await page.goto('/boards?board=esp32-devkit&view=3d&feature='+id);const host=page.locator('.board-cad-interactive');await expect(host.locator('canvas')).toBeVisible({timeout:30000});await check(host.locator('.board-cad-details'))}
 const detail=page.locator('.board-cad-details');await detail.scrollIntoViewIfNeeded();await detail.screenshot({path:info.outputPath('r22-catalog-source.png')})
})
test('R22 actual U3 mesh hover shows exact conditional power caveat',async({page},info)=>{
 test.setTimeout(90000);await page.setViewportSize({width:1440,height:1000});await page.goto('/boards?board=esp32-devkit&view=top')
 await page.evaluate(async()=>{const source=await fetch('/src/components/board/BoardViewer.tsx').then(r=>r.text()),url=[...source.matchAll(/import\(["']([^"']+)["']\)/g)].map(m=>m[1]).find(u=>/\/BoardScene\.ts(?:\?|$)/.test(u));if(!url)throw Error('Scene module missing');const{BoardScene}=await import(url),create=BoardScene.create;BoardScene.create=function(...args){const scene=create.apply(this,args);window.__r22Scene=scene;return scene}})
 await page.getByRole('button',{name:'PCB 3D',exact:true}).click()
 await page.evaluate(()=>{history.pushState({},'','/boards?board=esp32-devkit&view=3d&feature=usb-uart');dispatchEvent(new PopStateEvent('popstate'))})
 const host=page.locator('.board-cad-interactive'),canvas=host.locator('canvas');await expect(canvas).toBeVisible();await expect.poll(()=>page.evaluate(()=>Boolean(window.__r22Scene?.batches?.length))).toBe(true)
 await host.getByRole('button',{name:'Tập trung vào linh kiện đang chọn',exact:true}).click();await canvas.scrollIntoViewIfNeeded()
 const hit=await page.evaluate(()=>{const s=window.__r22Scene,r=s.canvas.getBoundingClientRect();for(const u of [.5,.4,.6,.3,.7])for(const v of [.5,.4,.6,.3,.7]){const x=r.x+r.width*u,y=r.y+r.height*v;if(y>0&&y<innerHeight&&s.pick(x,y)==='usb-uart')return{x,y}}return null})
 expect(hit).not.toBeNull();await page.mouse.move(hit.x,hit.y);await check(host.locator('.board-cad-details'));await host.locator('.board-cad-details').screenshot({path:info.outputPath('r22-u3-hover.png')})
})
