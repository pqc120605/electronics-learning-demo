import{test,expect}from'@playwright/test'
import{readFileSync,writeFileSync}from'node:fs'
const plan=JSON.parse(readFileSync('docs/software/2026-11-30-pico-r3-passive-bodies-r15-proposal.json'))
test.beforeEach(async({page,context})=>{await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await page.route('**/api/local-tools/**',r=>r.fulfill({status:404}));await page.addInitScript(()=>localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1})))})
for(const width of [375,1440])test('R15 all29catalog2D bodies hover/select with exact footprint data at '+width,async({page},info)=>{
 test.setTimeout(180000);await page.setViewportSize({width,height:1000});await page.goto('/boards?board=raspberry-pi-pico&view=top')
 const top=page.getByRole('region',{name:'Mặt board 2D'}),picker=top.getByRole('combobox',{name:'Linh kiện trên board',exact:true})
 await expect(top.locator('[data-reference-body-r15]')).toHaveCount(29,{timeout:25000})
 for(const p of plan.bodies){const marker=top.locator(`[data-board-part-ref="${p.reference}"] [data-reference-body-r15] polygon`);await marker.hover();const details=top.locator('.top-board-inspector');await expect(details).toContainText(p.mpn);await expect(details).toContainText(p.inspectionRole);await expect(details).not.toContainText('tham chiếu');await expect(details).toContainText('Pad và net CAD');await picker.selectOption(p.reference);await page.mouse.move(0,0);await expect(details).toContainText(p.mpn)}
 await picker.selectOption('C6');await top.locator('[data-source-role-info]').screenshot({path:info.outputPath('R15-C6-info-'+width+'.png')})
 await expect(top.locator('[data-board-part-ref="R4"] [data-reference-body-r15]')).toHaveCount(0);await expect(top.locator('[data-board-part-ref="R15"] [data-reference-body-r15]')).toHaveCount(0)
 expect(await page.locator('body').evaluate(body=>body.scrollWidth>innerWidth+1)).toBe(false)
})
async function actualBodyHit(page,node){return page.evaluate(node=>{
 const s=window.__r15Scene,i=s.instances.find(i=>i.placement.type==='board'),n=i.asset.nodes.find(n=>n.nodeName===node),m=i.model,r=s.canvas.getBoundingClientRect(),points=[]
 for(const x of [n.min[0],n.max[0]])for(const y of [n.min[1],n.max[1]])for(const z of [n.min[2],n.max[2]])points.push(s.project([m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]]))
 const left=Math.min(...points.map(p=>p.x)),right=Math.max(...points.map(p=>p.x)),top=Math.min(...points.map(p=>p.y)),bottom=Math.max(...points.map(p=>p.y))
 for(const u of [.5,.25,.75,.1,.9])for(const v of [.5,.25,.75,.1,.9]){const x=r.x+left+(right-left)*u,y=r.y+top+(bottom-top)*v;if(x<r.x||x>r.right||y<r.y||y>r.bottom||y<0||y>innerHeight)continue;const hit=s.pick(x,y);if(hit?.partId===i.placement.partId&&hit.nodeName===node)return{x,y}}
 return null
},node)}
for(const width of [375,1440])test('R15 all29bench2D and actual3D mesh hover/click preserve raw draft at '+width,async({page},info)=>{
 test.setTimeout(300000);await page.setViewportSize({width,height:1000});await page.goto('/build/freestyle')
 const raw=await page.evaluate(async()=>{const f=await import('/src/lib/freestyle/freestyleCircuit.ts'),w=f.workspaceWithFreestyleBoard(f.blankFreestyleWorkspace(),'raspberry-pi-pico'),raw=JSON.stringify(w,null,2);if(!f.parseFreestyleWorkspace(raw))throw Error('Invalid R15 fixture');localStorage.setItem('machmo-freestyle-v1',raw);return raw})
 await page.goto('/build/freestyle?resume=1');await expect(page.locator('[data-reference-body-r15]')).toHaveCount(29,{timeout:25000})
 const checked={width,selected2D:[],hovered3D:[],clicked3D:[]}
 for(const p of plan.bodies){const target=page.locator(`[data-board-feature-2d="${p.featureId}"]`);await target.hover();const details=page.locator('[data-board-feature-info]'),choice=details.getByRole('button',{name:`${p.reference} · ${p.mpn} · thân tham chiếu R15`,exact:true});if(await choice.count())await choice.click();await expect(details).toContainText(p.inspectionRole);await target.focus();await expect(details).toContainText(p.mpn);checked.selected2D.push(p.reference)}
 // A focused component survives pointer entry into the structural PCB layer;
 // an explicit click still lets the user inspect that background itself.
 const focused=plan.bodies.find(p=>p.reference==='C8');await page.locator(`[data-board-feature-2d="${focused.featureId}"]`).focus();await expect(page.locator('[data-board-feature-info]')).toContainText(focused.mpn)
 const bare=await page.evaluate(()=>{const node=document.querySelector('[data-board-feature-2d="component-pico-ref-board"]'),r=node.getBoundingClientRect();for(let x=Math.max(r.left+4,1);x<Math.min(r.right-4,innerWidth);x+=8)for(let y=Math.max(r.top+4,1);y<Math.min(r.bottom-4,innerHeight);y+=8)if(document.elementFromPoint(x,y)?.getAttribute('data-board-feature-2d')==='component-pico-ref-board')return{x,y};return null});expect(bare).toBeTruthy();await page.mouse.move(bare.x,bare.y);await expect(page.locator('[data-board-feature-info]')).toContainText(focused.mpn);await page.mouse.click(bare.x,bare.y);await expect(page.locator('[data-board-feature-info]')).toHaveAttribute('data-board-feature-info','component-pico-ref-board')
 await page.evaluate(async()=>{
  // Reuse the dependency URL actually transformed for this view, including a
  // possible HMR timestamp. A second module instance would never see creation.
  const source=await fetch('/src/components/freestyle/FreestyleAssemblyView.tsx').then(r=>r.text()),url=[...source.matchAll(/from ["']([^"']+)["']/g)].map(m=>m[1]).find(url=>/\/AssemblyScene\.ts(?:\?|$)/.test(url))
  if(!url)throw Error('Actual scene dependency URL missing')
  const{AssemblyScene}=await import(url),create=AssemblyScene.create
  AssemblyScene.create=function(...args){const scene=create.apply(this,args);window.__r15Scene=scene;return scene}
 })
 await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click();const scene=page.getByRole('region',{name:'Lắp mạch 3D'}),canvas=scene.locator('canvas');await expect(canvas).toBeVisible();await expect(scene.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model',{timeout:30000});await expect(scene.locator('.freestyle-assembly-meta')).not.toContainText('Một model chưa tải được')
 await scene.locator('.freestyle-feature-list summary').click();const picker=scene.getByRole('combobox',{name:'Chọn linh kiện hoặc nhóm CAD3D',exact:true})
 await expect.poll(()=>page.evaluate(()=>Boolean(window.__r15Scene))).toBe(true)
 await expect.poll(()=>page.evaluate(()=>window.__r15Scene.instances.find(i=>i.placement.type==='board')?.asset.nodes.filter(n=>n.nodeName.startsWith('REFERENCE_R15_')).length)).toBe(29)
 await canvas.screenshot({path:info.outputPath('R15-whole-board-'+width+'.png')})
 try{for(const p of plan.bodies){
  await picker.selectOption(p.featureId);await scene.getByRole('button',{name:'Nhìn từ trên',exact:true}).click();await scene.getByRole('button',{name:'Phóng gần linh kiện',exact:true}).click()
  // Clear selection AFTER camera focus. Hover must now populate the information
  // by itself, rather than inheriting the feature already selected in the list.
  await scene.getByRole('button',{name:'Đóng thông tin linh kiện3D',exact:true}).click();await expect(scene.locator('[data-board-feature-3d]')).toHaveCount(0);await canvas.scrollIntoViewIfNeeded()
  const hit=await actualBodyHit(page,p.nodeName);expect(hit,p.reference+' nearest source triangle').toBeTruthy();await page.mouse.move(0,0);await page.mouse.move(hit.x,hit.y)
  await expect(scene.locator('[data-board-feature-3d]')).toHaveAttribute('data-board-feature-3d',p.featureId);await expect(scene.locator('[data-board-feature-3d]')).toContainText(p.mpn);checked.hovered3D.push(p.reference)
  await page.mouse.click(hit.x,hit.y);await expect(picker).toHaveValue(p.featureId);checked.clicked3D.push(p.reference)
 }
 expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
 await scene.locator('[data-board-feature-3d]').screenshot({path:info.outputPath('R15-source-info-'+width+'.png')})
 }finally{writeFileSync(info.outputPath('R15-interactions.json'),JSON.stringify(checked,null,2)+'\n')}
})
test('R15 source bodies keep approved breadboard pose, rotation and underside occlusion',async({page},info)=>{
 test.setTimeout(120000);await page.setViewportSize({width:1440,height:1000});await page.goto('/build/freestyle')
 const fixture=await page.evaluate(async()=>{const f=await import('/src/lib/freestyle/freestyleCircuit.ts'),c=await import('/src/lib/c49BoardMount.ts'),profile=c.getC49R2Profile('raspberry-pi-pico');let w=f.workspaceWithFreestyleBoard(f.blankFreestyleWorkspace(),'raspberry-pi-pico');w={...w,doc:f.withFreestyleBreadboard(w.doc,'adafruit-239-r2c-1')};const seated=f.changeC49BoardSeat(w,profile.placement.defaultColumn);if(seated.error)throw Error(seated.error);w={...w,...seated};const raw=JSON.stringify(w,null,2);if(!f.parseFreestyleWorkspace(raw))throw Error('Invalid seated fixture');localStorage.setItem('machmo-freestyle-v1',raw);return{raw,rotation:profile.placement.rotationDeg}})
 await page.goto('/build/freestyle?resume=1');await expect(page.locator('[data-diagram-part="board"]')).toHaveAttribute('data-board-seated','true');await expect(page.locator('[data-reference-body-r15]')).toHaveCount(29)
 await page.evaluate(async()=>{const source=await fetch('/src/components/freestyle/FreestyleAssemblyView.tsx').then(r=>r.text()),url=[...source.matchAll(/from ["']([^"']+)["']/g)].map(m=>m[1]).find(url=>/\/AssemblyScene\.ts(?:\?|$)/.test(url));if(!url)throw Error('Actual scene URL missing');const{AssemblyScene}=await import(url),create=AssemblyScene.create;AssemblyScene.create=function(...args){const s=create.apply(this,args);window.__r15Scene=s;return s}})
 await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click();const scene=page.getByRole('region',{name:'Lắp mạch 3D'}),canvas=scene.locator('canvas');await expect(canvas).toBeVisible();await expect(scene.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model',{timeout:30000});await scene.locator('.freestyle-feature-list summary').click();const picker=scene.getByRole('combobox',{name:'Chọn linh kiện hoặc nhóm CAD3D',exact:true})
 for(const ref of ['C6','C13','R10']){const p=plan.bodies.find(p=>p.reference===ref);await picker.selectOption(p.featureId);await scene.getByRole('button',{name:'Nhìn từ trên',exact:true}).click();await scene.getByRole('button',{name:'Phóng gần linh kiện',exact:true}).click();await scene.getByRole('button',{name:'Đóng thông tin linh kiện3D',exact:true}).click();await canvas.scrollIntoViewIfNeeded();const hit=await actualBodyHit(page,p.nodeName);expect(hit,ref+' in real mounted pose').toBeTruthy();await page.mouse.move(hit.x,hit.y);await expect(scene.locator('[data-board-feature-3d]')).toHaveAttribute('data-board-feature-3d',p.featureId);await page.mouse.click(hit.x,hit.y)}
 const pose=await page.evaluate(()=>window.__r15Scene.instances.find(i=>i.placement.type==='board').placement);expect(pose.mount).toBe('breadboard');expect(pose.rotationDeg).toBe(fixture.rotation);expect(pose.rotationDeg).not.toBe(0)
 const c6=plan.bodies.find(p=>p.reference==='C6');await picker.selectOption(c6.featureId);await scene.getByRole('button',{name:'Nhìn từ dưới',exact:true}).click();await scene.getByRole('button',{name:'Phóng gần linh kiện',exact:true}).click();await scene.getByRole('button',{name:'Đóng thông tin linh kiện3D',exact:true}).click();await canvas.scrollIntoViewIfNeeded();expect(await actualBodyHit(page,c6.nodeName),'source PCB/breadboard must occlude the top component').toBeNull()
 expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(fixture.raw);await canvas.screenshot({path:info.outputPath('R15-mounted-underside.png')})
})
test.describe('R15 touch input',()=>{test.use({hasTouch:true});test('catalog body taps select exact rotated and source-reference parts at375',async({page})=>{
 await page.setViewportSize({width:375,height:1000});await page.goto('/boards?board=raspberry-pi-pico&view=top');const top=page.getByRole('region',{name:'Mặt board 2D'});await expect(top.locator('[data-reference-body-r15]')).toHaveCount(29,{timeout:25000})
 for(const ref of ['C6','C13','R10']){const p=plan.bodies.find(p=>p.reference===ref),surface=top.locator(`[data-reference-body-r15="${p.featureId}"] polygon`);await surface.scrollIntoViewIfNeeded();const rect=await surface.boundingBox();await page.touchscreen.tap(rect.x+rect.width/2,rect.y+rect.height/2);await expect(top.getByRole('combobox',{name:'Linh kiện trên board',exact:true})).toHaveValue(ref);await expect(top.locator('[data-source-role-info]')).toContainText(p.mpn)}
})})
