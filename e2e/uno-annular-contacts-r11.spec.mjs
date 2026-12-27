import {test,expect} from '@playwright/test'
import {readFileSync} from 'node:fs'
const plan=JSON.parse(readFileSync('docs/software/2026-11-30-uno-annular-passive-contacts-r11-proposal.json'))
const targets=[{boardId:plan.boardId,contacts:plan.contacts.map(c=>({...c,pinId:c.id,sourceReference:c.canonicalReference+'.'+c.canonicalPad}))}]
const alias=id=>id==='arduino-nano-classic'?'arduino-nano':id==='arduino-mega-2560-r3'?'arduino-mega-2560':id

async function catalogProbe(page,c){return page.evaluate(async c=>{
 const math=await import('/src/components/board/sceneMath.ts'),rev=await import('/src/lib/unoAnnularContactsR11.ts'),s=window.__r11Catalog,rect=s.canvas.getBoundingClientRect(),camera=math.makeCamera(s.azimuth,s.elevation,s.distance,s.target),vp=math.multiply(math.perspective(Math.PI/3.5,rect.width/rect.height,.001,2),math.viewMatrix(camera))
 const project=p=>{const [x,y,z]=p.map(v=>v/1000),w=vp[3]*x+vp[7]*y+vp[11]*z+vp[15];return{x:rect.left+((vp[0]*x+vp[4]*y+vp[8]*z+vp[12])/w+1)*rect.width/2,y:rect.top+(1-(vp[1]*x+vp[5]*y+vp[9]*z+vp[13])/w)*rect.height/2}}
 const center=project(c.anchorMm),centerPick=s.pickPin(center.x,center.y)
 if(centerPick===c.pinId)throw Error('Hole centre incorrectly picked as R11 copper '+c.pinId)
 const radius=(c.interactionRegion.innerRadiusMm+c.interactionRegion.outerRadiusMm)/2
 for(let i=0;i<16;i++){
  const p=[c.anchorMm[0]+radius*Math.cos(i*Math.PI/8),c.anchorMm[1],c.anchorMm[2]+radius*Math.sin(i*Math.PI/8)],screen=project(p)
  if(screen.y<0||screen.y>innerHeight||screen.x<rect.left||screen.x>rect.right||s.pickPin(screen.x,screen.y)!==c.pinId)continue
  const nx=(screen.x-rect.left)/rect.width*2-1,ny=1-(screen.y-rect.top)/rect.height*2,tan=Math.tan(Math.PI/7),ray=math.normalize([0,1,2].map(a=>camera.forward[a]+camera.right[a]*nx*tan*rect.width/rect.height+camera.up[a]*ny*tan));let distance=Infinity,nodeName=''
  for(const b of s.batches)for(let at=0;at<b.indices.length;at+=3){const idx=[b.indices[at],b.indices[at+1],b.indices[at+2]],points=idx.map(k=>[...b.positions.slice(k*3,k*3+3)]),d=math.rayTriangle(camera.eye,ray,...points);if(d!==null&&d<distance){distance=d;nodeName=b.nodeName}}
  const point=camera.eye.map((v,a)=>(v+ray[a]*distance)*1000)
  if(rev.matchesR11SourceHit('arduino-uno-r3',c.pinId,point,c.anchorMm,nodeName))return{...screen,visible:true,nodeName,point}
 }
 return null
},c)}
async function benchProbe(page,c){return page.evaluate(async c=>{
 const fs=await import('/src/lib/freestyle/freestyleCircuit.ts'),assembly=await import('/src/lib/freestyle/freestyleAssembly.ts'),rev=await import('/src/lib/unoAnnularContactsR11.ts'),w=fs.parseFreestyleWorkspace(localStorage.getItem('machmo-freestyle-v1')),s=window.__r11Bench,anchor=assembly.freestyleAssembly(w.doc,w.boardId,w.pinMap).pinPoints['board:'+c.pinId],rect=s.canvas.getBoundingClientRect(),radius=(c.interactionRegion.innerRadiusMm+c.interactionRegion.outerRadiusMm)/2
 const center=s.project(anchor.map(v=>v/1000)),centre=s.pick(rect.left+center.x,rect.top+center.y)
 if(centre?.partId==='board'&&rev.matchesR11SourceHit(w.boardId,c.pinId,centre.pointMm,anchor,centre.nodeName))throw Error('Hole centre incorrectly belongs to annular subset')
 for(let i=0;i<16;i++){const p=[anchor[0]+radius*Math.cos(i*Math.PI/8),anchor[1],anchor[2]+radius*Math.sin(i*Math.PI/8)],screen=s.project(p.map(v=>v/1000)),x=rect.left+screen.x,y=rect.top+screen.y;if(!screen.visible||y<0||y>innerHeight)continue;const hit=s.pick(x,y);if(hit?.partId==='board'&&rev.matchesR11SourceHit(w.boardId,c.pinId,hit.pointMm,anchor,hit.nodeName))return{x,y,under:s.isUnderneath(),valid:true,nodeName:hit.nodeName,point:hit.pointMm}}
 return{under:s.isUnderneath(),valid:false}
},c)}

// Contact-revision notes stay folded until the learner opens them.
const openContactNotes=page=>page.locator('.bench-board-notes').first().evaluate(notes=>{notes.open=true})

test.beforeEach(async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1})))
 await page.route('**/api/local-tools/**',route=>route.fulfill({status:404}))
})
for(const width of [375,1440])for(const target of targets){
 test(`${target.boardId} R11 all source contacts catalog2D3D at ${width}`,async({page},info)=>{
  test.setTimeout(180000);await page.setViewportSize({width,height:900})
  await page.goto('/boards?board='+target.boardId+'&view=top')
  const top=page.getByRole('region',{name:'Mặt board 2D',exact:true})
  await expect(top).toBeVisible()
  for(const c of target.contacts){
   const back=top.getByRole('button',{name:'Mặt sau',exact:true})
   if((await back.getAttribute('aria-pressed')==='true')!==(c.side==='back'))await back.click()
   const marker=top.locator('[data-board-pad="'+c.pinId+'"]')
   await expect(marker).toBeVisible()
   await marker.locator('circle').hover()
   await expect(top.locator('.top-board-inspector h3')).toContainText(c.sourceNet)
   await expect(top.locator('.top-board-inspector')).toContainText(c.sourceReference)
   await marker.focus();await marker.press('Enter')
   await expect(page).toHaveURL(new RegExp('pin='+c.pinId))
   await expect(top.locator('.top-board-inspector h3')).toContainText(c.sourceNet)
  }
  await page.evaluate(async()=>{const{BoardScene}=await import('/src/components/board/BoardScene.ts'),create=BoardScene.create;BoardScene.create=function(...args){const s=create.apply(this,args);window.__r11Catalog=s;return s}})
  await page.getByRole('button',{name:'PCB 3D',exact:true}).click()
  const canvas=page.locator('.board-viewer-canvas');await canvas.scrollIntoViewIfNeeded()
  await expect(page.locator('.board-viewer-overlay')).toHaveCount(0,{timeout:40000})
  const aux=page.locator('summary').filter({hasText:'SWD, debug và đầu cắm phụ'});await aux.click()
  for(const c of target.contacts){
   await page.getByRole('button',{name:c.sourceReference+' · '+c.sourceNet,exact:true}).click()
   await canvas.scrollIntoViewIfNeeded()
   const point=await catalogProbe(page,c)
   expect(point?.visible,c.sourceReference+' source surface visibility').toBe(true)
   await page.mouse.move(point.x,point.y)
   await expect(page.locator('[data-board-contact-hover="'+c.pinId+'"]')).toContainText(c.sourceNet)
   await expect(page.locator('[data-board-contact-hover="'+c.pinId+'"]')).toContainText(c.side==='back'?'Mặt dưới':'Mặt trên')
   await page.mouse.click(point.x,point.y);await expect(page).toHaveURL(new RegExp('pin='+c.pinId))
  }
  await page.screenshot({path:info.outputPath('r11-catalog-'+target.boardId+'-'+width+'.png')})
 })
 test(`${target.boardId} R11 bench2D3D wiring and existingLED at ${width}`,async({page},info)=>{
  test.setTimeout(180000);await page.setViewportSize({width,height:900})
  let sceneModuleUrl
  page.on('request', request => {
   const url = new URL(request.url())
   if (url.pathname === '/src/components/builder/AssemblyScene.ts') sceneModuleUrl = url.href
  })
  await page.goto('/build/freestyle?board='+alias(target.boardId))
  await page.getByRole('button',{name:'Dựng mạch mẫu',exact:true}).click()
  const panel=page.getByRole('region',{name:'Tiếp điểm Uno R11'}),svg=page.locator('.breadboard-diagram-svg')
  await openContactNotes(page)
  await expect(panel).toContainText('R11 · '+target.contacts.length)
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1')??'null')?.doc.wires.length??0)).toBeGreaterThan(0)
  const initial=await page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1')))
  const bottom=page.getByRole('button',{name:/Hiện.*12 tiếp điểm R11/})
  for(const c of target.contacts){
   if((await bottom.getAttribute('aria-pressed')==='true')!==(c.side==='back'))await bottom.click()
   const marker=svg.locator('[data-diagram-endpoint="board:'+c.pinId+'"]')
   await expect(marker).toBeVisible();await marker.focus();await marker.press('Enter')
   await expect(marker).toHaveAttribute('aria-pressed','true')
   await expect(page.locator('[data-board-pin-info="'+c.pinId+'"]')).toContainText(c.sourceNet)
   await expect(marker).not.toHaveAttribute('data-seated-hole',/.+/)
   await marker.press('Escape')
  }
  await page.getByRole('tab',{name:/Viết code & Chạy/}).click()
  const usable=await page.locator('.freestyle-work-actions').getByRole('button',{name:'▶ Chạy',exact:true}).evaluate(button=>{const r=button.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return hit===button||button.contains(hit)})
  expect(usable,'Circuit canvas must not cover the Run control').toBe(true)
  await page.locator('.freestyle-work-actions').getByRole('button',{name:'▶ Chạy',exact:true}).click()
  await expect(svg.locator('[data-diagram-part].is-lit')).not.toHaveCount(0)
  await page.locator('.freestyle-work-actions').getByRole('button',{name:'■ Dừng',exact:true}).click()
  await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click()
  const scene=page.locator('.freestyle-assembly'),canvas=scene.locator('canvas');await expect(canvas).toBeVisible()
  await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo')
  await expect.poll(()=>sceneModuleUrl,{message:'Actual app AssemblyScene module URL'}).toBeTruthy()
  await page.evaluate(async url=>{
   const {AssemblyScene}=await import(url),setPreset=AssemblyScene.prototype.setPreset
   AssemblyScene.prototype.setPreset=function(...args){window.__r11Bench=this;return setPreset.apply(this,args)}
  },sceneModuleUrl)
  await scene.getByRole('button',{name:'Nhìn từ dưới',exact:true}).click()
  await canvas.scrollIntoViewIfNeeded()
  const picker=scene.getByRole('group',{name:'Tất cả chân trong 3D',exact:true,includeHidden:true})
  for(const c of target.contacts){
   const button=picker.locator('[data-pin-key="board:'+c.pinId+'"]')
   await expect(button).toHaveAttribute('aria-pressed','false')
   const hit=await benchProbe(page,c)
   expect(hit.under).toBe(c.side==='back');expect(hit.valid,c.sourceReference+' actual source ray').toBe(true)
   await page.mouse.move(hit.x,hit.y)
   await expect(scene.locator('.freestyle-inspection-info').filter({hasText:c.sourceReference})).toContainText(c.sourceNet)
   await page.mouse.click(hit.x,hit.y);await expect(button).toHaveAttribute('aria-pressed','true')
  }
  await page.getByRole('button',{name:'Lắp mạch 2D',exact:true}).click()
  const site=target.contacts.find(c=>c.side==='back')
  if(await bottom.getAttribute('aria-pressed')!=='true')await bottom.click()
  const start=svg.locator('[data-diagram-endpoint="board:'+site.pinId+'"]');await start.focus();await start.press('Enter')
  const end=svg.locator('.diagram-hole-hit-target[data-diagram-endpoint$="j"]:not([data-occupied="true"])').last();await end.focus();await end.press('Enter')
  await expect(svg.locator('[data-diagram-wire]')).toHaveCount(initial.doc.wires.length+1)
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1')))
  expect(saved.doc.parts.map(p=>p.id)).toEqual(initial.doc.parts.map(p=>p.id));expect(saved.code).toBe(initial.code)
  expect(saved.doc.wires.some(w=>[w.from,w.to].some(e=>e.pinId===site.pinId))).toBe(true)
  await page.getByRole('tab',{name:/Viết code & Chạy/}).click()
  await page.locator('.freestyle-work-actions').getByRole('button',{name:'▶ Chạy',exact:true}).click()
  await expect(svg.locator('[data-diagram-part].is-lit')).not.toHaveCount(0)
  await page.locator('.freestyle-work-actions').getByRole('button',{name:'■ Dừng',exact:true}).click()
  await page.goto('/build/freestyle?resume=1');await openContactNotes(page)
  await expect(panel).toContainText('R11 · '+target.contacts.length,{timeout:25000})
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1')).doc.wires.length)).toBe(saved.doc.wires.length)
  await page.screenshot({path:info.outputPath('r11-bench-'+target.boardId+'-'+width+'.png')})
 })
}
for(const width of [375,1440])test('R11 old draft review cancel/adopt/reload/raw recovery at '+width,async({page})=>{
 test.setTimeout(90000);await page.setViewportSize({width,height:900});await page.goto('/build/freestyle')
 const raw=await page.evaluate(async()=>{const fs=await import('/src/lib/freestyle/freestyleCircuit.ts'),w=fs.defaultFreestyleWorkspace('arduino-uno-r3');for(const p of w.doc.parts)if(p.boardProfile){delete p.boardProfile.annularContactsRevision;delete p.boardProfile.annularContactsSha256}w.code+='\n// user original';const raw=JSON.stringify(w,null,2);localStorage.setItem('machmo-freestyle-v1',raw);return raw})
 await page.goto('/build/freestyle?resume=1');await openContactNotes(page)
 const panel=page.getByRole('region',{name:'Tiếp điểm Uno R11'}),begin=panel.getByRole('button',{name:'Tạo bản sao R11 để rà soát 12 tiếp điểm',exact:true})
 await begin.click();await expect(panel.locator('tbody tr')).toHaveCount(12)
 await expect(page.locator('.freestyle-work-actions').getByRole('button',{name:'▶ Chạy',exact:true})).toBeDisabled()
 expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
 await panel.getByRole('button',{name:'Hủy bản sao R11',exact:true}).click();expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
 await openContactNotes(page);await begin.click();await panel.getByRole('checkbox').check();await panel.getByRole('button',{name:'Chấp nhận và lưu bản sao R11',exact:true}).click()
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1')))
 expect(saved.arduinoR11Upgrade.originalRaw).toBe(raw);expect(saved.arduinoR11Upgrade.state).toBe('adopted');expect(saved.identity.revision).toBe(2)
 await page.goto('/build/freestyle?resume=1');await openContactNotes(page);await expect(panel).toContainText('R11 · 12')
 const download=page.waitForEvent('download');await panel.getByRole('button',{name:'Tải dữ liệu gốc R11',exact:true}).click();expect(readFileSync(await(await download).path(),'utf8')).toBe(raw)
})
