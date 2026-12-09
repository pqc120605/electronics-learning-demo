import {test,expect} from '@playwright/test'
const boards=['arduino-uno-r3','arduino-mega-2560-r3']
async function expectReferenceProjection(scope,ref){
 const body=scope.locator('[data-reference-body-r7="component-'+ref+'"]')
 await expect(body).toHaveCount(1)
 const rectangles=body.locator('rect');await expect(rectangles).toHaveCount(2)
 await expect(rectangles.nth(0)).toHaveCSS('fill','rgb(166, 171, 179)')
 await expect(rectangles.nth(1)).toHaveCSS('fill','rgb(46, 31, 26)')
 const outer=Number(await rectangles.nth(0).getAttribute('width')),core=Number(await rectangles.nth(1).getAttribute('width'))
 expect(outer).toBeGreaterThan(0);expect(core/outer).toBeCloseTo(1/1.6,6)
}
test.use({actionTimeout:10000})
test.beforeEach(async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1})))
 await page.route('**/api/local-tools/**',route=>route.fulfill({status:404}))
})
for(const width of [375,1440])for(const board of boards){
 test(board+' R7 nominal bodies catalog2D3D at '+width,async({page},info)=>{
  test.setTimeout(120000);await page.setViewportSize({width,height:900})
  await page.goto('/boards?board='+board+'&view=top')
  const top=page.getByRole('region',{name:'Mặt board 2D'});await expect(top).toBeVisible({timeout:20000})
  for(const ref of ['Z1','Z2']){
   const target=top.locator('[data-board-part-ref="'+ref+'"]')
   // The group also includes its label/pin-one circle; hover the painted land rectangle.
   await expect(target).toHaveCount(1);await target.locator(':scope > rect').hover();await target.focus();await target.press('Enter')
   await expectReferenceProjection(top,ref)
   await expect(top.locator('[data-reference-body-info="component-'+ref+'"]')).toContainText('1,60 × 0,85 × 0,51 mm')
   await expect(top.locator('.top-board-inspector')).toContainText(ref)
   await expect(top.locator('.top-board-inspector')).toContainText(/tham chiếu|danh định/i)
   await expect(top.locator('.top-board-inspector')).toContainText(/1[,.]6|0[,.]51|Bourns/)
  }
  await page.evaluate(async()=>{const {BoardScene}=await import('/src/components/board/BoardScene.ts'),create=BoardScene.create;BoardScene.create=function(...args){const scene=create.apply(this,args);window.__r7CatalogScene=scene;return scene}})
  await page.getByRole('button',{name:'PCB 3D',exact:true}).click()
  const canvas=page.locator('.board-viewer-canvas');await canvas.scrollIntoViewIfNeeded();await expect(page.locator('.board-viewer-overlay')).toHaveCount(0,{timeout:30000})
  for(const ref of ['Z1','Z2']){
   const id='component-'+ref,choices=page.getByRole('group',{name:'Chọn linh kiện để xem thông tin'})
   await choices.getByRole('button',{name:new RegExp('^'+ref+' · Bourns')}).click()
   const focus=page.getByRole('button',{name:'Tập trung vào linh kiện đang chọn',exact:true});await expect(focus).toBeEnabled();await focus.click();await canvas.scrollIntoViewIfNeeded()
   let hit=null
   for(let angle=0;angle<4&&!hit;angle++){
    hit=await page.evaluate(async id=>{
     const {makeCamera,normalize,rayTriangle}=await import('/src/components/board/sceneMath.ts')
     const scene=window.__r7CatalogScene,r=scene.canvas.getBoundingClientRect(),camera=makeCamera(scene.azimuth,scene.elevation,scene.distance,scene.target),tan=Math.tan(Math.PI/7),aspect=r.width/r.height
     for(const u of [.5,.35,.65,.2,.8,.1,.9])for(const v of [.5,.35,.65,.2,.8,.1,.9]){
      const x=r.x+r.width*u,y=r.y+r.height*v
      if(y<=0||y>=innerHeight||scene.pick(x,y)!==id||scene.pickPin(x,y))continue
      const nx=u*2-1,ny=1-v*2,direction=normalize([0,1,2].map(axis=>camera.forward[axis]+camera.right[axis]*nx*tan*aspect+camera.up[axis]*ny*tan))
      let nearest=Infinity,nodeName=''
      for(const batch of scene.batches){const p=batch.positions,indices=batch.indices;for(let i=0;i+2<indices.length;i+=3){const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3,hit=rayTriangle(camera.eye,direction,[p[a],p[a+1],p[a+2]],[p[b],p[b+1],p[b+2]],[p[c],p[c+1],p[c+2]]);if(hit!==null&&hit<nearest){nearest=hit;nodeName=batch.nodeName}}}
      if(nodeName==='REFERENCE_R7_'+id.slice('component-'.length))return{x,y}
     }
     return null
    },id)
    if(!hit)await page.getByRole('button',{name:'Xoay phải 90 độ',exact:true}).click()
   }
   expect(hit,'real nominalbody ray '+board+':'+ref).toBeTruthy();await page.mouse.move(hit.x,hit.y);await page.mouse.click(hit.x,hit.y)
   await expect(page.locator('.board-cad-details')).toContainText('Bourns');await expect(page.locator('.board-cad-details')).toContainText('danh định');await expect(page.locator('.board-cad-details')).toContainText('Chưa kiểm chứng board thật')
   await expect(choices.locator('[aria-pressed="true"]')).toHaveCount(1);await page.getByRole('button',{name:'Đặt lại góc nhìn',exact:true}).click()
  }
  await expect(page.locator('.board-viewer-error')).toHaveCount(0);await page.screenshot({path:info.outputPath('r7-catalog-'+board+'-'+width+'.png'),fullPage:true})
 })
 test(board+' R7 bodies bench2D3D preserve pins and draft at '+width,async({page},info)=>{
  test.setTimeout(120000);await page.setViewportSize({width,height:900});await page.goto('/build/freestyle?board='+board)
  for(const ref of ['Z1','Z2']){
   await expectReferenceProjection(page.locator('.breadboard-diagram-svg'),ref)
   const target=page.locator('[data-board-feature-2d="component-'+ref+'"]').first();await expect(target).toBeVisible({timeout:25000});await target.hover()
   const panel=page.getByRole('status',{name:'Thông tin linh kiện trên board'})
   if(await panel.getAttribute('data-board-feature-info')==='overlap')await panel.getByRole('button',{name:new RegExp('^'+ref+' · Bourns')}).click()
   await target.focus();await target.press('Enter');await expect(panel).toContainText('danh định');await expect(panel).toContainText('Chưa kiểm chứng board thật');await panel.getByRole('button',{name:'Đóng thông tin trên board',exact:true}).click()
  }
  const pins=page.locator('.breadboard-diagram-svg .diagram-board-pin-hit-target');expect(await pins.count()).toBeGreaterThan(20);await pins.first().focus();await expect(page.locator('[data-board-pin-info]')).toBeVisible()
  const before=await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))
  await page.evaluate(async()=>{const {AssemblyScene}=await import('/src/components/builder/AssemblyScene.ts'),update=AssemblyScene.prototype.update;AssemblyScene.prototype.update=function(...args){window.__r7BenchScene=this;return update.apply(this,args)}})
  await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click()
  const scene=page.getByRole('region',{name:'Lắp mạch 3D'}),canvas=scene.locator('canvas');await expect(canvas).toBeVisible({timeout:20000});await expect(scene.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model',{timeout:30000})
  await scene.locator('.freestyle-feature-list summary').click();const selector=scene.getByRole('combobox',{name:'Chọn linh kiện hoặc nhóm CAD3D',exact:true})
  for(const ref of ['Z1','Z2']){
   await selector.selectOption('component-'+ref);await expect(scene.locator('[data-board-feature-3d="component-'+ref+'"]')).toContainText('danh định')
   await selector.selectOption('');await scene.getByRole('button',{name:'Nhìn từ trên',exact:true}).click();await canvas.scrollIntoViewIfNeeded()
   const canvasBounds=await canvas.boundingBox()
   expect(canvasBounds.x,'3D canvas must remain inside the viewport').toBeGreaterThanOrEqual(0)
   expect(canvasBounds.x+canvasBounds.width,'3D canvas must fit after opening the component list').toBeLessThanOrEqual(width+1)
   let hit=null
   for(let angle=0;angle<4&&!hit;angle++){
    hit=await page.evaluate(ref=>{
     const scene=window.__r7BenchScene,instance=scene?.instances.find(i=>i.placement.type==='board'),node=instance?.asset.nodes.find(n=>n.nodeName==='REFERENCE_R7_'+ref);if(!node)return null
     const m=instance.model,r=scene.canvas.getBoundingClientRect(),points=[]
     for(const x of [node.min[0],node.max[0]])for(const y of [node.min[1],node.max[1]])for(const z of [node.min[2],node.max[2]])points.push(scene.project([m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]]))
     const minX=Math.min(...points.map(p=>p.x)),maxX=Math.max(...points.map(p=>p.x)),minY=Math.min(...points.map(p=>p.y)),maxY=Math.max(...points.map(p=>p.y))
     for(const u of [.5,.25,.75,.1,.9])for(const v of [.5,.25,.75,.1,.9]){const x=r.x+minX+(maxX-minX)*u,y=r.y+minY+(maxY-minY)*v;if(y<=r.top||y>=Math.min(r.bottom,innerHeight)||x<=r.left||x>=r.right)continue;const pick=scene.pick(x,y);if(pick?.partId===instance.placement.partId&&pick.nodeName==='REFERENCE_R7_'+ref)return{x,y}}return null
    },ref)
    if(!hit)await scene.getByRole('button',{name:'Xoay phải 3D',exact:true}).click()
   }
   expect(hit,'realbench R7body ray '+board+':'+ref).toBeTruthy();await page.mouse.move(hit.x,hit.y)
   const pointerEvidence=await page.evaluate(async hit=>{
    const s=window.__r7BenchScene,element=document.elementFromPoint(hit.x,hit.y),r=s.canvas.getBoundingClientRect()
    const fs=await import('/src/lib/freestyle/freestyleCircuit.ts'),a=await import('/src/lib/freestyle/freestyleAssembly.ts')
    const state=fs.parseFreestyleWorkspace(localStorage.getItem('machmo-freestyle-v1')),plan=a.freestyleAssembly(state.doc,state.boardId,state.pinMap)
    const near=Object.entries(plan.pinPoints).filter(([key])=>key.startsWith('board:')).map(([key,point])=>{const p=s.project(point.map(v=>v/1000));return{key,distance:Math.hypot(r.x+p.x-hit.x,r.y+p.y-hit.y)}}).sort((a,b)=>a.distance-b.distance).slice(0,3)
    return{hit,element:element?.outerHTML.slice(0,300),pick:s.pick(hit.x,hit.y),near}
   },hit)
   await info.attach('pointer-'+ref,{body:JSON.stringify(pointerEvidence,null,2),contentType:'application/json'})
   await expect(scene.locator('[data-board-feature-3d]')).toHaveAttribute('data-board-feature-3d','component-'+ref)
   await page.mouse.click(hit.x,hit.y);await expect(selector).toHaveValue('component-'+ref);await expect(scene.locator('[data-board-feature-3d]')).toContainText('Chưa kiểm chứng board thật')
  }
  const savedBoard=JSON.parse(before).boardId
  expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(before);await page.goto('/build/freestyle?resume=1');await expect(page.locator('[data-board-art]')).toHaveAttribute('data-board-art',savedBoard)
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1')).boardId)).toBe(savedBoard);await page.screenshot({path:info.outputPath('r7-bench-'+board+'-'+width+'.png'),fullPage:true})
 })
}
