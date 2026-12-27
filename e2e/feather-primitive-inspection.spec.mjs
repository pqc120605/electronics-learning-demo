import {expect,test} from '@playwright/test'

const boards=[
 {id:'adafruit-feather-esp32-s3-5323',refs:['x1','conn1','u1']},
 {id:'adafruit-feather-esp32-s3-tft-5483',refs:['x1','conn1','u6']},
]
test.use({actionTimeout:8000})
test.beforeEach(async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1})))
 await page.route('**/api/local-tools/**',route=>route.fulfill({status:404}))
})

for(const width of [375,1440])for(const board of boards){
 test(`${board.id} six-source-body catalog inspection at ${width}`,async({page},info)=>{
  test.setTimeout(90000)
  await page.setViewportSize({width,height:900})
  await page.goto(`/boards?board=${board.id}&view=top`)
  const top=page.getByRole('region',{name:'Mặt board 2D'})
  const selector=top.getByRole('combobox',{name:'Linh kiện trên board',exact:true})
  await expect(selector).toBeVisible({timeout:20000})
  for(const ref of board.refs){
   const id='cad-'+ref,target=top.locator(`[data-board-feature-id="${id}"]`)
   // Some connectors sit on the underside, which has its own view.
   if(!await target.count())await top.getByRole('button',{name:'Mặt sau',exact:true}).click()
   await expect(target).toHaveCount(1)
   await target.focus()
   await expect(top.locator('.top-board-inspector')).not.toContainText('STEP')
   await expect(top.locator('.top-board-inspector')).toContainText(ref.toUpperCase())
   await target.press('Enter')
   await expect(selector).toHaveValue(id)
  }
  const names=await page.evaluate(async id=>{
   const {loadBoardCatalogModel}=await import('/src/lib/boardCatalogModels.ts')
   const model=await loadBoardCatalogModel(id)
   const {BoardScene}=await import('/src/components/board/BoardScene.ts'),create=BoardScene.create
   BoardScene.create=function(...args){const scene=create.apply(this,args);window.__featherCatalogScene=scene;return scene}
   return Object.fromEntries(model.features.map(f=>[f.id,f.name]))
  },board.id)
  await page.getByRole('button',{name:'PCB 3D',exact:true}).click()
  const canvas=page.locator('.board-viewer-canvas')
  await canvas.scrollIntoViewIfNeeded()
  await expect(page.locator('.board-viewer-overlay')).toHaveCount(0,{timeout:25000})
  for(const ref of board.refs){
   const choices=page.getByRole('group',{name:'Chọn linh kiện để xem thông tin'})
   // Evidence badges are part of the accessible button name.
   await choices.getByRole('button',{name:new RegExp('^'+names['cad-'+ref].replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?: |$)')}).click()
   const focus=page.getByRole('button',{name:'Tập trung vào linh kiện đang chọn',exact:true})
   await expect(focus).toBeEnabled({timeout:20000});await focus.click()
   await canvas.scrollIntoViewIfNeeded()
   if(board.id.includes('tft')&&ref!=='u6')await page.getByRole('button',{name:'Lật sang mặt đối diện',exact:true}).click()
   const hit=await page.evaluate(id=>{
    const scene=window.__featherCatalogScene,rect=scene.canvas.getBoundingClientRect()
    for(const u of [.5,.35,.65,.2,.8])for(const v of [.5,.35,.65,.2,.8]){
     const x=rect.x+rect.width*u,y=rect.y+rect.height*v
     if(y<innerHeight&&scene.pick(x,y)===id&&!scene.pickPin(x,y))return{x,y}
    }
    return null
   },'cad-'+ref)
   expect(hit,'Real catalog ray for '+ref).toBeTruthy()
   await page.mouse.move(hit.x,hit.y);await page.mouse.click(hit.x,hit.y)
   // The licence line may name the STEP source; the description may not.
   await expect(page.locator('.board-cad-details')).not.toContainText(/STEP(?! nguồn: MIT)/)
   await expect(page.locator('.board-cad-details')).toContainText(ref.toUpperCase())
   await expect(choices.locator('[aria-pressed="true"]')).toHaveCount(1)
   await expect(page.locator('.board-viewer-error')).toHaveCount(0)
   await page.getByRole('button',{name:'Đặt lại góc nhìn',exact:true}).click()
  }
  await page.screenshot({path:info.outputPath('feather-catalog-'+width+'.png'),fullPage:true})
 })

 test(`${board.id} exact source bodies hover and select in bench2D3D at ${width}`,async({page},info)=>{
  test.setTimeout(120000)
  await page.setViewportSize({width,height:900})
  await page.goto('/build/freestyle?board='+board.id)
  await expect(page.locator('[data-board-feature-2d]').first()).toBeAttached({timeout:20000})
  for(const ref of board.refs){
   const target=page.locator(`[data-board-feature-2d="cad-${ref}"]`).first()
   if(!await target.count())await page.getByRole('button',{name:/^Mặt dưới (board|pad)/}).click()
   await expect(target).toBeVisible({timeout:20000})
   const name=(await target.getAttribute('aria-label')).replace(/^Xem /,'')
   // Top and underside bodies can share the same projected area. Use an actual
   // pointer at that area; the hit target may be a front-side body, and the
   // inspector must offer the exact source component among overlapping items.
   await target.scrollIntoViewIfNeeded()
   const area=await target.boundingBox()
   await page.mouse.move(area.x+area.width/2,area.y+area.height/2)
   const info=page.getByRole('status',{name:'Thông tin linh kiện trên board'})
   await expect(info).toContainText(ref.toUpperCase())
   if(await info.getAttribute('data-board-feature-info')==='overlap')await info.getByRole('button',{name,exact:true}).click()
   await expect(info).toHaveAttribute('data-board-feature-info','cad-'+ref)
   await expect(info).not.toContainText('Đã ghép thân CAD tham chiếu')
   await page.mouse.move(0,0)
   await target.focus();await target.press('Enter')
   await page.getByRole('button',{name:'Lắp mạch 2D',exact:true}).focus()
   await expect(page.getByRole('status',{name:'Thông tin linh kiện trên board'})).toContainText(ref.toUpperCase())
  }
  // Observe the real scene for coordinate discovery only. Rendering, picking,
  // hover handlers and selection state run unchanged and receive real events.
  await page.evaluate(async id=>{
   const {AssemblyScene}=await import('/src/components/builder/AssemblyScene.ts')
   const {getBenchBoardProfile}=await import('/src/lib/boardCircuitPins.ts')
   window.__featherRealPinIds=new Set(getBenchBoardProfile(id).pins.map(pin=>pin.id))
   const update=AssemblyScene.prototype.update
   AssemblyScene.prototype.update=function(...args){window.__featherScene=this;return update.apply(this,args)}
  },board.id)
  await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click()
  const canvas=page.locator('.freestyle-assembly canvas')
  await expect(canvas).toBeVisible()
  await expect(page.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model',{timeout:20000})
  await page.locator('.freestyle-feature-list summary').click()
  const choices=page.getByRole('combobox',{name:'Chọn linh kiện hoặc nhóm CAD3D',exact:true})
  for(const ref of board.refs){
   await choices.selectOption('cad-'+ref)
   await expect(page.locator(`[data-board-feature-3d="cad-${ref}"]`)).not.toContainText('Đã ghép thân CAD tham chiếu')
   await expect(page.locator(`[data-board-feature-3d="cad-${ref}"]`)).not.toContainText('Chỉ tra cứu theo danh sách')
   await choices.selectOption('')
   await canvas.scrollIntoViewIfNeeded()
   const node='CAD_PART_'+ref.toUpperCase()
   let hit=null
   // Both surfaces are real source geometry; turn over using actual pointer
   // drag when bottom-side connectors are hidden by the PCB.
   for(let attempt=0;attempt<4&&!hit;attempt++){
    await canvas.scrollIntoViewIfNeeded()
    hit=await page.evaluate(node=>{
     const scene=window.__featherScene,instance=scene?.instances.find(i=>i.placement.type==='board')
     const box=instance?.asset.nodes.find(n=>n.nodeName===node)
     if(!box)return null
     const m=instance.model,rect=scene.canvas.getBoundingClientRect(),points=[]
     for(const x of [box.min[0],box.max[0]])for(const y of [box.min[1],box.max[1]])for(const z of [box.min[2],box.max[2]])points.push(scene.project([m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]]))
     const minX=Math.min(...points.map(p=>p.x)),maxX=Math.max(...points.map(p=>p.x)),minY=Math.min(...points.map(p=>p.y)),maxY=Math.max(...points.map(p=>p.y))
     for(const u of [.5,.25,.75,.1,.9])for(const v of [.5,.25,.75,.1,.9]){
      const x=rect.x+minX+(maxX-minX)*u,y=rect.y+minY+(maxY-minY)*v
      if(y<=rect.y||y>=Math.min(rect.bottom,innerHeight)||x<=rect.x||x>=rect.right)continue
      // The real UI gives pin targets priority within8px. Test the component
      // body away from solder contacts rather than expecting that priority off.
      const nearPin=Object.entries(scene.plan.pinPoints).some(([key,point])=>{
       if(!key.startsWith(instance.placement.partId+':')||!window.__featherRealPinIds.has(key.slice(key.lastIndexOf(':')+1)))return false
       const p=scene.project(point.map(value=>value/1000))
       return p.visible&&Math.hypot(rect.x+p.x-x,rect.y+p.y-y)<=9
      })
      if(nearPin)continue
      const pick=scene.pick(x,y)
      if(pick?.partId===instance.placement.partId&&pick.nodeName===node)return{x,y}
     }
     return null
    },node)
    if(!hit){
     if(attempt%2===0){
      await page.getByRole('button',{name:'Phóng to 3D',exact:true}).click()
      await page.getByRole('button',{name:'Phóng to 3D',exact:true}).click()
      continue
     }
     const rect=await canvas.boundingBox(),dy=await page.evaluate(()=>window.__featherScene.elevation>=0?-450:450)
     await page.mouse.move(rect.x+rect.width*.5,rect.y+rect.height*.5);await page.mouse.down()
     await page.mouse.move(rect.x+rect.width*.5,rect.y+rect.height*.5+dy,{steps:8});await page.mouse.up()
    }
   }
   expect(hit,'Visible triangles for '+node).toBeTruthy()
   const frameBefore=await canvas.boundingBox()
   await page.mouse.move(hit.x,hit.y)
   await expect(page.locator('[data-board-feature-3d]')).toHaveAttribute('data-board-feature-3d','cad-'+ref)
   const frameAfter=await canvas.boundingBox()
   expect(Math.abs(frameAfter.width-frameBefore.width),'Hover information must not resize the picking surface').toBeLessThan(1)
   expect(Math.abs(frameAfter.height-frameBefore.height),'Hover information must not move the model under the pointer').toBeLessThan(1)
   await page.mouse.click(hit.x,hit.y)
   await canvas.hover({position:{x:2,y:2}})
   await expect(choices).toHaveValue('cad-'+ref)
   await expect(page.locator(`[data-board-feature-3d="cad-${ref}"]`)).toContainText(ref.toUpperCase())
  }
  expect(await page.locator('body').evaluate(body=>body.scrollWidth>innerWidth+1)).toBe(false)
  await page.screenshot({path:info.outputPath('feather-bench-'+width+'.png'),fullPage:true})
 })
}
