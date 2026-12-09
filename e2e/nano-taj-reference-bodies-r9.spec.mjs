import {test,expect} from '@playwright/test'
const refs=['C2','C5']
async function projection(scope,ref){
 const body=scope.locator('[data-reference-body-r9="component-'+ref+'"]');await expect(body).toHaveCount(1)
 await expect(body.locator('rect')).toHaveCount(2)
 await expect(body.locator('rect').nth(0)).toHaveCSS('fill','rgb(196, 135, 41)')
 await expect(body.locator('rect').nth(1)).toHaveCSS('fill','rgb(115, 59, 15)')
}
// Actual triangle ray against every source batch, not just an overlay bounding box.
async function catalogHit(page,ref){return page.evaluate(async ref=>{
 const {makeCamera,normalize,rayTriangle}=await import('/src/components/board/sceneMath.ts'),s=window.__r9Catalog,r=s.canvas.getBoundingClientRect(),c=makeCamera(s.azimuth,s.elevation,s.distance,s.target),tan=Math.tan(Math.PI/7)
 for(const u of [.5,.35,.65,.2,.8,.1,.9])for(const v of [.5,.35,.65,.2,.8,.1,.9]){
  const x=r.x+r.width*u,y=r.y+r.height*v;if(y<=0||y>=innerHeight||s.pick(x,y)!=='component-'+ref||s.pickPin(x,y))continue
  const direction=normalize([0,1,2].map(a=>c.forward[a]+c.right[a]*(u*2-1)*tan*r.width/r.height+c.up[a]*(1-v*2)*tan));let distance=Infinity,node=''
  for(const b of s.batches){const p=b.positions,idx=b.indices;for(let i=0;i+2<idx.length;i+=3){const a=idx[i]*3,d=idx[i+1]*3,e=idx[i+2]*3,t=rayTriangle(c.eye,direction,[p[a],p[a+1],p[a+2]],[p[d],p[d+1],p[d+2]],[p[e],p[e+1],p[e+2]]);if(t!==null&&t<distance){distance=t;node=b.nodeName}}}
  if(node==='REFERENCE_R9_'+ref)return{x,y}
 }return null
},ref)}
async function benchHit(page,ref){return page.evaluate(ref=>{
 const s=window.__r9Bench,i=s.instances.find(i=>i.placement.type==='board'),node=i?.asset.nodes.find(n=>n.nodeName==='REFERENCE_R9_'+ref);if(!node)return null
 const m=i.model,r=s.canvas.getBoundingClientRect(),pts=[]
 for(const x of [node.min[0],node.max[0]])for(const y of [node.min[1],node.max[1]])for(const z of [node.min[2],node.max[2]])pts.push(s.project([m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]]))
 const minX=Math.min(...pts.map(p=>p.x)),maxX=Math.max(...pts.map(p=>p.x)),minY=Math.min(...pts.map(p=>p.y)),maxY=Math.max(...pts.map(p=>p.y))
 for(const u of [.5,.25,.75,.1,.9])for(const v of [.5,.25,.75,.1,.9]){const x=r.x+minX+(maxX-minX)*u,y=r.y+minY+(maxY-minY)*v;if(y<0||y>innerHeight||x<r.x||x>r.right||y<r.y||y>r.bottom)continue;const hit=s.pick(x,y);if(hit?.partId===i.placement.partId&&hit.nodeName==='REFERENCE_R9_'+ref)return{x,y}}
 return null
},ref)}
test.beforeEach(async({page})=>{await page.addInitScript(()=>localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1})));await page.route('**/api/local-tools/**',route=>route.fulfill({status:404}))})
for(const width of [375,1440]){
 test('Nano R9 bottom catalog hover/select source orientation at '+width,async({page},info)=>{
  test.setTimeout(150000);await page.setViewportSize({width,height:900});await page.goto('/boards?board=arduino-nano-classic&view=top')
  const top=page.getByRole('region',{name:'Mặt board 2D'});await expect(top).toBeVisible({timeout:25000})
  await expect(top.locator('[data-reference-body-r9]')).toHaveCount(0)
  await top.getByRole('button',{name:'Mặt sau',exact:true}).click()
  for(const ref of refs){
   await projection(top,ref);const target=top.locator('[data-board-part-ref="'+ref+'"]');await target.locator(':scope > rect').hover()
   await expect(top.locator('[data-reference-body-info="component-'+ref+'"]')).toContainText('3,20 × 1,60 × 1,60 mm')
   await expect(top.locator('.top-board-inspector')).toContainText('TAJA475MO16RNJ')
   await target.focus();await target.press('Enter');await expect(page).toHaveURL(new RegExp('part='+ref))
  }
  await page.screenshot({path:info.outputPath('r9-bottom-2d-'+width+'.png'),fullPage:true})
  await page.evaluate(async()=>{const {BoardScene}=await import('/src/components/board/BoardScene.ts'),create=BoardScene.create;BoardScene.create=function(...args){const s=create.apply(this,args);window.__r9Catalog=s;return s}})
  await page.getByRole('button',{name:'PCB 3D',exact:true}).click();const canvas=page.locator('.board-viewer-canvas');await canvas.scrollIntoViewIfNeeded();await expect(page.locator('.board-viewer-overlay')).toHaveCount(0,{timeout:30000})
  const choices=page.getByRole('group',{name:'Chọn linh kiện để xem thông tin'})
  for(const ref of refs){
   await choices.getByRole('button',{name:new RegExp('^'+ref+' · TAJ')}).click();await page.getByRole('button',{name:'Tập trung vào linh kiện đang chọn',exact:true}).click();await canvas.scrollIntoViewIfNeeded()
   let hit=null;for(let i=0;i<4&&!hit;i++){hit=await catalogHit(page,ref);if(!hit)await page.getByRole('button',{name:'Xoay phải 90 độ',exact:true}).click()}
   expect(hit,'nearest actual source-body triangle '+ref).toBeTruthy();await page.mouse.move(hit.x,hit.y);await page.mouse.click(hit.x,hit.y)
   await expect(page.locator('.board-cad-details')).toContainText('TAJ');await expect(page.locator('.board-cad-details')).toContainText('Chưa kiểm chứng board thật')
   await canvas.screenshot({path:info.outputPath('r9-'+ref+'-actual-bottom-3d-'+width+'.png')})
   await page.getByRole('button',{name:'Đặt lại góc nhìn',exact:true}).click()
   expect(await catalogHit(page,ref),'hidden bottom body must not be picked through source PCB').toBeNull()
  }
  await expect(page.locator('.board-viewer-error')).toHaveCount(0);await page.screenshot({path:info.outputPath('r9-catalog-3d-'+width+'.png'),fullPage:true})
 })
 test('Nano R9 bench bottom 2D/3D preserves contacts and raw draft at '+width,async({page},info)=>{
  test.setTimeout(150000);await page.setViewportSize({width,height:900});await page.goto('/build/freestyle?board=arduino-nano-classic')
  const svg=page.locator('.breadboard-diagram-svg');await expect(svg).toBeVisible({timeout:25000});await expect(svg.locator('[data-reference-body-r9]')).toHaveCount(0)
  await expect.poll(()=>page.evaluate(()=>!!localStorage.getItem('machmo-freestyle-v1'))).toBeTruthy()
  const before=await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))
  await page.getByRole('button',{name:'Hiện 2 tiếp điểm mặt dưới R8',exact:true}).click()
  for(const ref of refs){
   await projection(svg,ref);const target=svg.locator('[data-board-feature-2d="component-'+ref+'"]');await expect(target).toHaveCount(1);await target.hover()
   const panel=page.getByRole('status',{name:'Thông tin linh kiện trên board'});await expect(panel).toContainText('TAJ');await target.focus();await target.press('Enter');await expect(panel).toContainText('Chưa kiểm chứng board thật');await panel.getByRole('button',{name:'Đóng thông tin trên board',exact:true}).click()
  }
  await page.getByRole('button',{name:'Vừa khung 2D',exact:true}).click()
  await page.screenshot({path:info.outputPath('r9-bench-2d-'+width+'.png'),fullPage:true})
  await page.evaluate(async()=>{const {AssemblyScene}=await import('/src/components/builder/AssemblyScene.ts'),update=AssemblyScene.prototype.update;AssemblyScene.prototype.update=function(...args){window.__r9Bench=this;return update.apply(this,args)}})
  await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click();const scene=page.getByRole('region',{name:'Lắp mạch 3D'}),canvas=scene.locator('canvas')
  await expect(canvas).toBeVisible({timeout:25000});await expect(scene.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model',{timeout:30000})
  await scene.locator('.freestyle-feature-list summary').click();const selector=scene.getByRole('combobox',{name:'Chọn linh kiện hoặc nhóm CAD3D',exact:true})
  for(const ref of refs){
   await selector.selectOption('component-'+ref);await expect(scene.locator('[data-board-feature-3d]')).toContainText('danh định');await selector.selectOption('')
   await scene.getByRole('button',{name:'Nhìn từ dưới',exact:true}).click();await canvas.scrollIntoViewIfNeeded()
   let hit=null;for(let i=0;i<6&&!hit;i++){hit=await benchHit(page,ref);if(!hit)await scene.getByRole('button',{name:'Xoay phải 3D',exact:true}).click()}
   expect(hit,'actual bench underside surface '+ref).toBeTruthy();await page.mouse.move(hit.x,hit.y);await expect(scene.locator('[data-board-feature-3d]')).toHaveAttribute('data-board-feature-3d','component-'+ref)
   await page.mouse.click(hit.x,hit.y);await expect(selector).toHaveValue('component-'+ref)
   await canvas.screenshot({path:info.outputPath('r9-'+ref+'-bench-bottom-3d-'+width+'.png')})
  }
  expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(before)
  await page.goto('/build/freestyle?resume=1');await expect(page.locator('[data-board-art]')).toHaveAttribute('data-board-art',JSON.parse(before).boardId)
  expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(before)
  await page.screenshot({path:info.outputPath('r9-bench-'+width+'.png'),fullPage:true})
 })
}
