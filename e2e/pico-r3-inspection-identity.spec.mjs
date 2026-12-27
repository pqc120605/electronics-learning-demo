import {test,expect} from '@playwright/test'
const groups=[['D1','component-pico-ref-onsemi','PICO_REF_ONSEMI','MBR120VLSFT1G'],['L1','component-pico-bourns','PICO_BOURNS','SRN2512-2R2M'],['C1','pico-r3-source-c1','INSPECT_R16_C1','GRM21BR60J476ME01L'],['C2','pico-r3-source-c2','INSPECT_R16_C2','GRM21BR60J476ME01L'],['U2','component-pico-richtek','PICO_RICHTEK','RT6150B-33GQW'],['Q1','component-pico-diodes','PICO_DIODES','DMG1012T'],['X1','component-pico-ael','PICO_AEL','X12M000000S096'],['U3','component-pico-winbond','PICO_WINBOND','W25Q16JVUXIQ']]
for(let i=2;i<=6;i++)groups.push(['J1',`component-cad-geometry-00${i}`,`CAD_GEOMETRY_00${i}`,'690-005-298-486',i===4?'Nhìn từ dưới':'Nhìn từ trên'])
test.beforeEach(async({page,context})=>{
 await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort())
 await page.route('**/api/local-tools/**',r=>r.fulfill({status:404}))
 await page.addInitScript(()=>localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1})))
})

async function r16BodyHit(page,node){return page.evaluate(node=>{
 const s=window.__picoScene,i=s.instances.find(i=>i.placement.type==='board'),n=i.asset.nodes.find(n=>n.nodeName===node),m=i.model,r=s.canvas.getBoundingClientRect(),points=[]
 if(!n)throw Error('Missing exact R16 source node '+node)
 for(const x of [n.min[0],n.max[0]])for(const y of [n.min[1],n.max[1]])for(const z of [n.min[2],n.max[2]])points.push(s.project([m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]]))
 const left=Math.min(...points.map(p=>p.x)),right=Math.max(...points.map(p=>p.x)),top=Math.min(...points.map(p=>p.y)),bottom=Math.max(...points.map(p=>p.y))
 for(const u of [.5,.25,.75,.1,.9])for(const v of [.5,.25,.75,.1,.9]){const x=r.x+left+(right-left)*u,y=r.y+top+(bottom-top)*v;if(x<r.x||x>r.right||y<r.y||y>r.bottom||y<0||y>innerHeight)continue;const hit=s.pick(x,y);if(hit?.partId===i.placement.partId&&hit.nodeName===node)return{x,y}}
 return null
},node)}

for(const width of [375,1440])test('R16 individual source capacitors keep rotated breadboard pose and occlusion at'+width,async({page},info)=>{
 test.setTimeout(120000);await page.setViewportSize({width,height:1000});await page.goto('/build/freestyle')
 const fixture=await page.evaluate(async()=>{const f=await import('/src/lib/freestyle/freestyleCircuit.ts'),c=await import('/src/lib/c49BoardMount.ts'),profile=c.getC49R2Profile('raspberry-pi-pico');let w=f.workspaceWithFreestyleBoard(f.blankFreestyleWorkspace(),'raspberry-pi-pico');w={...w,doc:f.withFreestyleBreadboard(w.doc,'adafruit-239-r2c-1')};const seated=f.changeC49BoardSeat(w,profile.placement.defaultColumn);if(seated.error)throw Error(seated.error);w={...w,...seated};const raw=JSON.stringify(w,null,2);if(!f.parseFreestyleWorkspace(raw))throw Error('Invalid approved seat fixture');localStorage.setItem('machmo-freestyle-v1',raw);return{raw,rotation:profile.placement.rotationDeg}})
 await page.goto('/build/freestyle?resume=1');await expect(page.locator('[data-diagram-part="board"]')).toHaveAttribute('data-board-seated','true')
 for(const ref of ['c1','c2']){const target=page.locator(`[data-board-feature-2d="pico-r3-source-${ref}"]`);await expect(target).toBeVisible({timeout:20000});await target.focus();await expect(page.locator('[data-board-feature-info]')).toContainText(ref.toUpperCase());await expect(page.locator('[data-board-feature-info]')).toContainText('GRM21BR60J476ME01L')}
 await page.locator('[data-board-feature-2d="component-pico-murata"]').first().focus();await expect(page.locator('[data-board-feature-info]')).toContainText('Nhóm C1/C2 gốc được giữ')
 await page.evaluate(async()=>{const text=await fetch('/src/components/freestyle/FreestyleAssemblyView.tsx').then(r=>r.text()),url=[...text.matchAll(/from ["']([^"']+)["']/g)].map(m=>m[1]).find(url=>/\/AssemblyScene\.ts(?:\?|$)/.test(url));if(!url)throw Error('Actual scene dependency missing');const {AssemblyScene}=await import(url),create=AssemblyScene.create;AssemblyScene.create=function(...args){const s=create.apply(this,args);window.__picoScene=s;return s}})
 await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click();const scene=page.getByRole('region',{name:'Lắp mạch 3D'}),canvas=scene.locator('canvas');await expect(canvas).toBeVisible();await expect(scene.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model',{timeout:30000});await scene.locator('.freestyle-feature-list summary').click();const picker=scene.getByRole('combobox',{name:'Chọn linh kiện hoặc nhóm CAD3D',exact:true})
 for(const ref of ['C1','C2']){const id='pico-r3-source-'+ref.toLowerCase(),node='INSPECT_R16_'+ref;await picker.selectOption(id);await scene.getByRole('button',{name:'Nhìn từ trên',exact:true}).click();await scene.getByRole('button',{name:'Phóng gần linh kiện',exact:true}).click();await scene.getByRole('button',{name:'Đóng thông tin linh kiện3D',exact:true}).click();await canvas.scrollIntoViewIfNeeded();const hit=await r16BodyHit(page,node);expect(hit,ref+' actual mounted nearest triangle').toBeTruthy();await page.mouse.move(hit.x,hit.y);await expect(scene.locator('[data-board-feature-3d]')).toHaveAttribute('data-board-feature-3d',id);await page.mouse.click(hit.x,hit.y);await expect(picker).toHaveValue(id)}
 await picker.selectOption('component-pico-murata');await expect(scene.getByRole('group',{name:'Thao tác linh kiện đang chọn',exact:true})).toHaveAttribute('data-selected-feature-actions','component-pico-murata');await scene.getByRole('button',{name:'Phóng gần linh kiện',exact:true}).click();await expect(picker).toHaveValue('component-pico-murata')
 await canvas.scrollIntoViewIfNeeded();expect(await r16BodyHit(page,'INSPECT_R16_C1')).toBeTruthy();expect(await r16BodyHit(page,'INSPECT_R16_C2')).toBeTruthy()
 const pose=await page.evaluate(()=>window.__picoScene.instances.find(i=>i.placement.type==='board').placement);expect(pose.mount).toBe('breadboard');expect(pose.rotationDeg).toBe(fixture.rotation);expect(pose.rotationDeg).not.toBe(0)
 await picker.selectOption('pico-r3-source-c1');await scene.getByRole('button',{name:'Nhìn từ dưới',exact:true}).click();await scene.getByRole('button',{name:'Phóng gần linh kiện',exact:true}).click();await scene.getByRole('button',{name:'Đóng thông tin linh kiện3D',exact:true}).click();await canvas.scrollIntoViewIfNeeded();expect(await r16BodyHit(page,'INSPECT_R16_C1'),'board must occlude top capacitor').toBeNull()
 expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(fixture.raw);await canvas.screenshot({path:info.outputPath('R16-mounted-source-underside.png')})
})

test.describe('R16 real touch',()=>{test.use({hasTouch:true});test('R16 C1 and C2 touch selects source bodies and preserves group lookup at375',async({page})=>{
 await page.setViewportSize({width:375,height:1000});await page.goto('/boards?board=raspberry-pi-pico&view=top');const top=page.getByRole('region',{name:'Mặt board 2D'}),picker=top.getByRole('combobox',{name:'Linh kiện trên board',exact:true})
 for(const ref of ['C1','C2']){const target=top.locator(`[data-board-part-ref="${ref}"] > rect`);await expect(target).toBeVisible({timeout:25000});await target.scrollIntoViewIfNeeded();const r=await target.boundingBox();await page.touchscreen.tap(r.x+r.width/2,r.y+r.height/2);await expect(picker).toHaveValue(ref);await expect(top.locator('[data-source-role-info]')).toContainText(ref+' · GRM21BR60J476ME01L')}
 await picker.selectOption('component-pico-murata');await expect(top.locator('.top-board-inspector')).toContainText('Nhóm C1/C2 gốc được giữ')
})})
for(const width of [375,1440])test('Pico R3 source identities by actual2D hover and3D mesh hover at '+width,async({page},info)=>{
 test.setTimeout(180000);await page.setViewportSize({width,height:1000})
 await page.goto('/boards?board=raspberry-pi-pico&view=top')
 const top=page.getByRole('region',{name:'Mặt board 2D'})
 const references=[...new Map([...groups,['C2','','','GRM21BR60J476ME01L']].map(group=>[group[0],group])).values()]
 for(const [reference,,,mpn] of references){
  const marker=top.locator(`[data-board-part-ref="${reference}"]`)
  await expect(marker).toBeVisible({timeout:25000});await marker.hover()
  const details=top.locator('.top-board-inspector')
  await expect(details).toContainText(mpn)
  await expect(details).not.toContainText('Vai trò có nguồn đối chiếu')
  await expect(details).toContainText('Raspberry Pi Pico R3a')
 }
 await top.locator('[data-board-part-ref="C2"]').click()
 await expect(top.getByRole('combobox',{name:'Linh kiện trên board',exact:true})).toHaveValue('C2')
 await page.mouse.move(0,0)
 await expect(top.locator('[data-source-role-info]')).toContainText('GRM21BR60J476ME01L')
 await top.locator('[data-source-role-info]').screenshot({path:info.outputPath('pico-r3-source-details-2d-'+width+'.png')})
 await top.getByRole('combobox',{name:'Linh kiện trên board',exact:true}).selectOption('component-pico-murata')
 await expect(top.locator('.top-board-inspector')).toContainText('Nhóm C1/C2 gốc được giữ')
 await expect(top.locator('[data-board-part-ref="C1"]')).toHaveClass(/top-board-part-selected/)
 await expect(top.locator('[data-board-part-ref="C2"]')).toHaveClass(/top-board-part-selected/)
 await page.goto('/build/freestyle?board=raspberry-pi-pico')
 await expect(page.locator('[data-board-art]')).toHaveAttribute('data-board-art','raspberry-pi-pico')
 for(const [,feature,,mpn]of groups){
  const target=page.locator(`[data-board-feature-2d="${feature}"]`)
  // The source bounds can overlap. Keyboard focus names the exact existing
  // group and exercises the same accessible information without inventing a hit.
  await target.first().focus()
  await expect(page.locator('[data-board-feature-info]')).toContainText(mpn)
 }
 await page.evaluate(async()=>{const source=await fetch('/src/components/freestyle/FreestyleAssemblyView.tsx').then(r=>r.text()),url=[...source.matchAll(/from ["']([^"']+)["']/g)].map(m=>m[1]).find(url=>/\/AssemblyScene\.ts(?:\?|$)/.test(url));if(!url)throw Error('Actual scene URL missing');const{AssemblyScene}=await import(url),create=AssemblyScene.create;AssemblyScene.create=function(...args){const s=create.apply(this,args);window.__picoScene=s;return s}})
 await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click()
 const scene=page.getByRole('region',{name:'Lắp mạch 3D'}),canvas=scene.locator('canvas')
 await expect(canvas).toBeVisible();await expect(scene.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model',{timeout:30000})
 await scene.locator('.freestyle-feature-list summary').click()
 const picker=scene.getByRole('combobox',{name:'Chọn linh kiện hoặc nhóm CAD3D',exact:true})
 for(const [,,node,mpn,side='Nhìn từ trên']of groups){
  const feature=groups.find(g=>g[2]===node)[1]
  await picker.selectOption(feature);await scene.getByRole('button',{name:side,exact:true}).click()
  await scene.getByRole('button',{name:'Phóng gần linh kiện',exact:true}).click();await scene.getByRole('button',{name:'Đóng thông tin linh kiện3D',exact:true}).click();await expect(scene.locator('[data-board-feature-3d]')).toHaveCount(0);await canvas.scrollIntoViewIfNeeded()
  const hit=await page.evaluate(node=>{
   const s=window.__picoScene,i=s.instances.find(i=>i.placement.type==='board'),n=i.asset.nodes.find(n=>n.nodeName===node),m=i.model,r=s.canvas.getBoundingClientRect()
   const points=[];for(const x of [n.min[0],n.max[0]])for(const y of [n.min[1],n.max[1]])for(const z of [n.min[2],n.max[2]])points.push(s.project([m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]]))
   const xs=points.map(p=>p.x),ys=points.map(p=>p.y),left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys)
   for(const u of [.5,.25,.75,.1,.9])for(const v of [.5,.25,.75,.1,.9]){const x=r.x+left+(right-left)*u,y=r.y+top+(bottom-top)*v;if(x<r.x||x>r.right||y<r.y||y>r.bottom||y<0||y>innerHeight)continue;const p=s.pick(x,y);if(p?.partId===i.placement.partId&&p.nodeName===node)return{x,y}}
   return null
  },node)
  expect(hit,'actual source triangle for '+node).toBeTruthy()
  await page.mouse.move(0,0);await page.mouse.move(hit.x,hit.y)
  await expect(scene.locator('[data-board-feature-3d]')).toHaveAttribute('data-board-feature-3d',feature)
  await expect(scene.locator('[data-board-feature-3d]')).toContainText(mpn)
  await expect(scene.locator('[data-board-feature-3d]')).not.toContainText('Vai trò có nguồn đối chiếu')
  await page.mouse.click(hit.x,hit.y);await expect(picker).toHaveValue(feature)
 }
 await scene.locator('[data-board-feature-3d]').screenshot({path:info.outputPath('pico-r3-source-details-3d-'+width+'.png')})
 await canvas.screenshot({path:info.outputPath('pico-r3-source-inspection-'+width+'.png')})
})
