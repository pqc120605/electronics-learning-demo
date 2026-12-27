import {test,expect} from '@playwright/test'
import {createServer} from 'vite'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
const fixtures={}
const unwiredFixtures={}
const reviewFixtures={}
const viewerHarness=`import React,{useState} from 'react'
import {createRoot} from 'react-dom/client'
import {BoardViewer} from '../src/components/board/BoardViewer'
import {BoardScene} from '../src/components/board/BoardScene'
import {loadBoardCatalogModel} from '../src/lib/boardCatalogModels'
import {getJ5R21Target,j5R21Scope} from '../src/lib/j5MeasurementContactsR21'
import {j5R21AssetUrl,getJ5R21GeometryState} from '../src/lib/j5GeometryR21'
const original=BoardScene.create;BoardScene.create=(canvas)=>{const scene=original(canvas);window.__j5ViewerScene=scene;return scene}
async function model(id){const raw=await loadBoardCatalogModel(id),t=getJ5R21Target(id),url=j5R21AssetUrl(raw.assetUrl,id,j5R21Scope);return {...raw,assetUrl:url,scenes:raw.scenes.map(s=>s.id==='pcb'?{...s,assetUrl:url}:s),pins:[...raw.pins,...t.contacts.map(c=>({id:c.id,label:'J5.'+c.pad+' · '+c.sourceNet,anchor:c.logicalAnchorMm.map(v=>v/1000),side:'reference',position:0,plainDescription:c.provenance,technicalRole:'Tiếp điểm thụ động',connection:c.sourceNet,safetyNote:'Chưa mô phỏng đường nguồn nội bộ.',catalog:{key:c.id,revision:j5R21Scope.measurementContactsRevision,status:'named',role:'passive'}}))]}}
export async function mount(id){const first=await model(id),host=document.createElement('div');host.id='j5-viewer-harness';host.style.cssText='position:fixed;inset:64px 8px 8px;z-index:250;overflow:auto;background:#faf5e8;padding:8px';document.body.append(host);window.__j5ViewerStates=[];window.__j5ViewerSelections=[];const root=createRoot(host)
function Harness(){const [m,setM]=useState(first),[pin,setPin]=useState(''),[face,setFace]=useState('top'),[feature,setFeature]=useState('');window.__j5SelectFeature=setFeature;window.__j5ViewerModel=m;window.__j5ViewerTarget=getJ5R21Target(m.id);window.__j5SwitchViewer=async id=>{setPin('');setM(await model(id))};return <BoardViewer manifest={m} selectedSceneId='pcb' onSelectScene={()=>{}} selectedFeatureId={feature} highlightedFeatureIds={[]} onSelectFeature={setFeature} onHoverFeature={()=>{}} selectedPinId={pin} selectedPinFace={face} onSelectPin={(id,hit,binding)=>{window.__j5ViewerSelections.push({id,face:hit?.face,assetUrl:binding?.assetUrl});setPin(id);if(hit)setFace(hit.face)}} onGeometryState={binding=>{window.__j5ViewerBinding=binding;window.__j5ViewerStates.push(binding?{assetUrl:binding.assetUrl,boardId:binding.boardId,state:getJ5R21GeometryState(binding.geometry)?.state}:null)}}/>}
root.render(<Harness/>);window.__j5ViewerUnmount=()=>{root.unmount();host.remove()}}
`
const viewerHarnessPath='.tmp/j5-board-viewer-harness-'+createHash('sha256').update(viewerHarness).digest('hex').slice(0,12)+'.tsx'
test.beforeAll(async()=>{
 fs.writeFileSync(viewerHarnessPath,viewerHarness)
 const vite=await createServer({configFile:false,envDir:false,logLevel:'silent',server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]}})
 try{
  const c=await vite.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts'),{withBoardPinProfile}=await vite.ssrLoadModule('/src/lib/boardCircuitPins.ts'),{freestylePresentation}=await vite.ssrLoadModule('/src/lib/freestyle/freestylePresentation.ts'),{j5R21Scope}=await vite.ssrLoadModule('/src/lib/j5MeasurementContactsR21.ts')
  for(const id of ['esp32-c6-devkitc-1','esp32-h2-devkitm-1']){
   const w=c.workspaceWithFreestyleBoard(c.blankFreestyleWorkspace(),id)
   w.doc=withBoardPinProfile(w.doc,id,freestylePresentation(id,w.pinMap,w.doc).pinAnchors,j5R21Scope)
   w.doc.wires=[{id:'j5-wire',from:{kind:'pin',partId:'board',pinId:'aux-j5-1'},to:{kind:'pin',partId:'board',pinId:'aux-j5-2'}}];w.doc.expect={partCount:1,wireCount:1,netCount:1}
   w.code='void setup() {}\nvoid loop() {}\n// preserve source'
   w.wireContactFaces={version:2,byWireId:{'j5-wire':{from:'side'}}}
   fixtures[id]=JSON.stringify(w,null,2)
   if(!c.parseFreestyleWorkspace(fixtures[id]))throw Error('Recovery fixture must retain a valid electrical document')
   const unwired=structuredClone(w);unwired.doc.wires=[];unwired.doc.expect.wireCount=0;unwired.doc.expect.netCount=0;delete unwired.wireContactFaces;unwiredFixtures[id]=JSON.stringify(unwired,null,2)
   const source=c.workspaceWithFreestyleBoard(c.blankFreestyleWorkspace(),id);source.code='void setup() {}\nvoid loop() {}\n// reviewed source';const {previewJ5R21Upgrade}=await vite.ssrLoadModule('/src/lib/freestyle/j5R21Upgrade.ts'),review=previewJ5R21Upgrade(source,JSON.stringify(source,null,2));if(!review.workspace)throw Error(review.error);reviewFixtures[id]=JSON.stringify(review.workspace,null,2)
  }
 }finally{await vite.close()}
})
test('BoardViewer J5 fallback stays unavailable and retry revokes the old scene proof',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort())
 let allowPatch=false
 await page.route('**/models/j5-contacts-r21/**',route=>allowPatch?route.continue():route.fulfill({status:404,body:'fixture patch unavailable'}))
 await page.goto('/privacy');await page.evaluate(async url=>{const m=await import(url);await m.mount('esp32-c6-devkitc-1')},'/'+viewerHarnessPath)
 await expect.poll(()=>page.evaluate(()=>window.__j5ViewerStates.filter(Boolean).at(-1)?.state)).toBe('unavailable')
 await page.evaluate(()=>window.__j5OldViewerScene=window.__j5ViewerScene);allowPatch=true
 await page.getByRole('button',{name:'Thử lại tiếp điểm J5',exact:true}).click()
 await expect.poll(()=>page.evaluate(()=>window.__j5ViewerStates.filter(Boolean).at(-1)?.state)).toBe('ready')
 expect(await page.evaluate(()=>({sameScene:window.__j5OldViewerScene===window.__j5ViewerScene,oldBinding:window.__j5OldViewerScene.getJ5GeometryBinding(),current:window.__j5ViewerBinding?.boardId}))).toEqual({sameScene:false,oldBinding:undefined,current:'esp32-c6-devkitc-1'})
})
for(const width of [375,1440])for(const board of ['esp32-c6-devkitc-1','esp32-h2-devkitm-1'])test(`BoardViewer J5 real canvas faces and empty bore ${board} ${width}`,async({page},info)=>{
 await page.setViewportSize({width,height:900});await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());await page.goto('/privacy');await page.evaluate(async({url,board})=>{const m=await import(url);await m.mount(board)},{url:'/'+viewerHarnessPath,board})
 await expect.poll(()=>page.evaluate(()=>window.__j5ViewerStates.filter(Boolean).at(-1)?.state)).toBe('ready')
 const observations=[]
 for(const pad of ['1','2'])for(const face of ['top','bottom']){
  const point=await page.evaluate(({pad,face})=>{const scene=window.__j5ViewerScene,c=window.__j5ViewerTarget.contacts.find(c=>c.pad===pad);scene.azimuth=0;scene.elevation=(face==='top'?1:-1)*Math.PI/2;scene.distance=.025;scene.target=c.viewSurfaceContactPointsMm[face].map(v=>v/1000);scene.render();return {id:c.id,p:scene.projectJ5Pin(c.id,face)}},{pad,face})
  expect(point.p?.visible).toBe(true);await page.mouse.move(point.p.x,point.p.y);await expect(page.locator('[data-board-contact-hover="'+point.id+'"]').first()).toContainText(face==='top'?'Mặt trên':'Mặt dưới');await page.mouse.click(point.p.x,point.p.y)
  await expect.poll(()=>page.evaluate(()=>window.__j5ViewerSelections.at(-1))).toMatchObject({id:point.id,face})
  await expect.poll(()=>page.evaluate(()=>{const marker=document.querySelector('#j5-viewer-harness .board-pin-target-marker'),stage=document.querySelector('#j5-viewer-harness canvas')?.parentElement,picked=window.__j5ViewerSelections.at(-1),p=window.__j5ViewerScene.projectJ5Pin(picked.id,picked.face),r=stage?.getBoundingClientRect();return marker&&!marker.hidden&&p?.visible&&r?Math.hypot(parseFloat(marker.style.left)+r.left-p.x,parseFloat(marker.style.top)+r.top-p.y):Infinity})).toBeLessThan(1)
  expect(await page.evaluate(id=>window.__j5ViewerScene.projectPin(id),point.id)).toBe(null)
  observations.push({id:point.id,face,point:point.p,selected:await page.evaluate(()=>window.__j5ViewerSelections.at(-1))})
  if(pad==='2'&&face==='bottom')await page.screenshot({path:info.outputPath('j5-board-viewer.png'),fullPage:false})
 }
 const before=await page.evaluate(()=>window.__j5ViewerSelections.length),bore=await page.evaluate(()=>{const s=window.__j5ViewerScene,c=window.__j5ViewerTarget.contacts[0];s.elevation=Math.PI/2;s.distance=.09;s.target=c.logicalAnchorMm.map(v=>v/1000);s.render();const rect=document.querySelector('#j5-viewer-harness canvas').getBoundingClientRect();return {x:rect.left+rect.width/2,y:rect.top+rect.height/2,picked:s.pickPin(rect.left+rect.width/2,rect.top+rect.height/2)}})
 expect(bore.picked).toBe(null);await page.mouse.click(bore.x,bore.y);expect(await page.evaluate(()=>window.__j5ViewerSelections.length)).toBe(before)
 fs.writeFileSync(info.outputPath('surface-picks.json'),JSON.stringify({board,width,observations,bore},null,2))
})
for(const width of [375,1440])test(`BoardViewer J5 keyboard camera keeps the selected marker on actual copper ${width}`,async({page})=>{
 await page.setViewportSize({width,height:900});await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());await page.goto('/privacy');await page.evaluate(async url=>(await import(url)).mount('esp32-c6-devkitc-1'),'/'+viewerHarnessPath)
 await expect.poll(()=>page.evaluate(()=>window.__j5ViewerStates.filter(Boolean).at(-1)?.state)).toBe('ready')
 const p=await page.evaluate(()=>{const s=window.__j5ViewerScene,c=window.__j5ViewerTarget.contacts[0];s.azimuth=0;s.elevation=Math.PI/2;s.distance=.025;s.target=c.viewSurfaceContactPointsMm.top.map(v=>v/1000);s.render();return s.projectJ5Pin(c.id,'top')})
 await page.mouse.click(p.x,p.y);await expect.poll(()=>page.evaluate(()=>window.__j5ViewerSelections.at(-1)?.face)).toBe('top')
 const canvas=page.locator('#j5-viewer-harness canvas');await canvas.focus()
 for(const key of ['-','ArrowDown','Home']){
  await canvas.press(key)
  await expect.poll(()=>page.evaluate(()=>{const m=document.querySelector('#j5-viewer-harness .board-pin-target-marker'),r=document.querySelector('#j5-viewer-harness canvas').parentElement.getBoundingClientRect(),v=window.__j5ViewerSelections.at(-1),p=window.__j5ViewerScene.projectJ5Pin(v.id,v.face);return p?.visible?m&&!m.hidden&&Math.hypot(parseFloat(m.style.left)+r.left-p.x,parseFloat(m.style.top)+r.top-p.y)<1:Boolean(m?.hidden)})).toBe(true)
  expect(await page.evaluate(()=>window.__j5ViewerSelections.at(-1)?.face)).toBe('top')
 }
 await page.evaluate(async()=>{const {isFocusableFeatureNode}=await import('/src/lib/boardFeatureFocus.ts'),h=window.__j5ViewerModel.scenes.find(s=>s.id==='pcb').hotspots.find(h=>h.nodeNames.some(isFocusableFeatureNode));window.__j5SelectFeature(h.featureId)})
 await page.getByRole('button',{name:'Tập trung vào linh kiện đang chọn',exact:true}).click()
 await expect.poll(()=>page.evaluate(()=>{const m=document.querySelector('#j5-viewer-harness .board-pin-target-marker'),r=document.querySelector('#j5-viewer-harness canvas').parentElement.getBoundingClientRect(),v=window.__j5ViewerSelections.at(-1),p=window.__j5ViewerScene.projectJ5Pin(v.id,v.face);return p?.visible?m&&!m.hidden&&Math.hypot(parseFloat(m.style.left)+r.left-p.x,parseFloat(m.style.top)+r.top-p.y)<1:Boolean(m?.hidden)})).toBe(true)
})
for(const action of ['wheel','resize'])test(`BoardViewer J5 same-pin face stays current after ${action}`,async({page})=>{
 await page.setViewportSize({width:1440,height:900});await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());await page.goto('/privacy');await page.evaluate(async url=>(await import(url)).mount('esp32-c6-devkitc-1'),'/'+viewerHarnessPath)
 await expect.poll(()=>page.evaluate(()=>window.__j5ViewerStates.filter(Boolean).at(-1)?.state)).toBe('ready')
 for(const face of ['top','bottom']){const p=await page.evaluate(face=>{const s=window.__j5ViewerScene,c=window.__j5ViewerTarget.contacts[0];s.azimuth=0;s.elevation=(face==='top'?1:-1)*Math.PI/2;s.distance=.025;s.target=c.viewSurfaceContactPointsMm[face].map(v=>v/1000);s.render();return s.projectJ5Pin(c.id,face)},face);await page.mouse.click(p.x,p.y);await expect.poll(()=>page.evaluate(()=>window.__j5ViewerSelections.at(-1)?.face)).toBe(face);await expect.poll(()=>page.evaluate(()=>!document.querySelector('#j5-viewer-harness .board-pin-target-marker').hidden)).toBe(true)}
 if(action==='wheel')await page.mouse.wheel(0,80);else await page.setViewportSize({width:1000,height:800})
 await expect.poll(()=>page.evaluate(()=>{const m=document.querySelector('#j5-viewer-harness .board-pin-target-marker'),r=document.querySelector('#j5-viewer-harness canvas').parentElement.getBoundingClientRect(),p=window.__j5ViewerScene.projectJ5Pin('aux-j5-1','bottom');return p?.visible&&!m.hidden&&Math.hypot(parseFloat(m.style.left)+r.left-p.x,parseFloat(m.style.top)+r.top-p.y)<1})).toBe(true)
 expect(await page.evaluate(()=>window.__j5ViewerSelections.at(-1)?.face)).toBe('bottom')
})
test('BoardViewer J5 ignores a cancelled source callback after switching boards',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort())
 let requested=false,release;const gate=new Promise(resolve=>release=resolve)
 await page.route('**/models/board-catalog-remaining-1/esp32-c6-devkitc-1.glb?*',async route=>{requested=true;await gate;try{await route.fulfill({status:200,body:fs.readFileSync('public/models/board-catalog-remaining-1/esp32-c6-devkitc-1.glb')})}catch{/* Previous scene was aborted. */}})
 await page.goto('/privacy');await page.evaluate(async url=>{const m=await import(url);await m.mount('esp32-c6-devkitc-1')},'/'+viewerHarnessPath);await expect.poll(()=>requested).toBe(true)
 await page.evaluate(async()=>{window.__j5OldViewerScene=window.__j5ViewerScene;await window.__j5SwitchViewer('esp32-h2-devkitm-1')});await expect.poll(()=>page.evaluate(()=>window.__j5ViewerStates.filter(Boolean).at(-1))).toMatchObject({boardId:'esp32-h2-devkitm-1',state:'ready'});release()
 expect(await page.evaluate(()=>({old:window.__j5OldViewerScene.getJ5GeometryBinding(),board:window.__j5ViewerBinding.boardId,stale:window.__j5ViewerStates.filter(Boolean).some(s=>s.boardId==='esp32-c6-devkitc-1')}))).toEqual({old:undefined,board:'esp32-h2-devkitm-1',stale:false})
})
test('BoardViewer J5 context loss revokes old proof until a replacement scene uploads',async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());await page.goto('/privacy');await page.evaluate(async url=>(await import(url)).mount('esp32-h2-devkitm-1'),'/'+viewerHarnessPath)
 await expect.poll(()=>page.evaluate(()=>window.__j5ViewerBinding?.boardId)).toBe('esp32-h2-devkitm-1')
 expect(await page.evaluate(()=>{const canvas=document.querySelector('#j5-viewer-harness canvas'),gl=canvas.getContext('webgl2'),ext=gl.getExtension('WEBGL_lose_context');window.__j5LostScene=window.__j5ViewerScene;window.__j5RestoreContext=()=>ext.restoreContext();if(!ext)return false;ext.loseContext();return true})).toBe(true)
 await expect.poll(()=>page.evaluate(()=>window.__j5ViewerBinding===null)).toBe(true)
 expect(await page.evaluate(()=>Boolean(window.__j5LostScene.getJ5GeometryBinding()))).toBe(false)
 await page.evaluate(()=>window.__j5RestoreContext())
 await expect.poll(()=>page.evaluate(()=>window.__j5ViewerScene!==window.__j5LostScene&&window.__j5ViewerBinding?.boardId==='esp32-h2-devkitm-1')).toBe(true)
 expect(await page.evaluate(()=>Boolean(window.__j5LostScene.getJ5GeometryBinding()))).toBe(false)
})
for(const width of [375,1440])test(`J5 imported review is read-only and cannot run or autosave ${width}`,async({page},info)=>{
 await page.setViewportSize({width,height:900});const requests=[];page.on('request',request=>{if(/\/(?:compile|runtime|firmware|spice)\b/.test(new URL(request.url()).pathname))requests.push(request.url())})
 await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort())
 const raw=reviewFixtures['esp32-c6-devkitc-1'];await page.addInitScript(raw=>{localStorage.setItem('machmo-freestyle-v1',raw);localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1}))},raw)
 await page.goto('/build/freestyle?resume=1');const bench=page.locator('.freestyle-bench'),message=bench.locator('.freestyle-draft').filter({hasText:'Bản sao J5 R21 đang rà soát'})
 await expect(message).toBeVisible({timeout:30000});await bench.getByRole('tab',{name:/Viết code/}).click();const editor=bench.getByRole('textbox',{name:'Mã nguồn Arduino C++',exact:true});await expect(editor).toHaveAttribute('readonly','');await expect(editor).toHaveValue(JSON.parse(raw).code)
 await expect(bench.getByRole('button',{name:'▶ Chạy',exact:true})).toBeDisabled()
 expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
 const downloading=page.waitForEvent('download');await message.getByRole('button',{name:'Tải bản gốc trước nâng cấp J5',exact:true}).click();const file=await downloading,target=info.outputPath('before-upgrade.json');await file.saveAs(target);expect(fs.readFileSync(target,'utf8')).toBe(JSON.parse(raw).j5R21Upgrade.originalRaw)
 await page.reload();await expect(message).toBeVisible();expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw);expect(requests).toEqual([])
})
for(const width of [375,1440])for(const board of ['esp32-c6-devkitc-1','esp32-h2-devkitm-1'])test(`J5 text selection cannot wire an unverified empty drill centre ${board} ${width}`,async({page},info)=>{
 await page.setViewportSize({width,height:900});await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort())
 await page.route('**/models/j5-contacts-r21/**',route=>route.fulfill({status:503,body:'deliberate unavailable geometry fixture'}))
 const raw=unwiredFixtures[board]
 await page.addInitScript(raw=>{localStorage.setItem('machmo-freestyle-v1',raw);localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1}))},raw)
 await page.goto('/build/freestyle?resume=1');const bench=page.locator('.freestyle-bench');await expect(bench).toBeVisible({timeout:30000});await expect(bench.locator('[data-j5-live-geometry]')).toHaveAttribute('data-j5-live-geometry','unavailable',{timeout:30000})
 await bench.locator('.breadboard-pin-details > summary').click()
 await bench.locator('[data-breadboard-control-endpoint="board:aux-j5-1"]').click();await bench.locator('[data-breadboard-control-endpoint="board:aux-j5-2"]').click()
 await expect(bench).toContainText('J5: tiếp điểm chưa sẵn sàng để nối dây')
 await expect(bench.locator('[data-circuit-endpoint="board:aux-j5-1"]')).toHaveCount(0);await expect(bench).not.toContainText('Đã nối')
 expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
 await page.screenshot({path:info.outputPath('j5-unverified-wiring-refused.png'),fullPage:false})
})
for(const width of [375,1440])for(const board of ['esp32-c6-devkitc-1','esp32-h2-devkitm-1'])test(`J5 recovery preserves raw draft and offers export ${board} ${width}`,async({page},info)=>{
 await page.setViewportSize({width,height:900})
 await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort())
 const raw=fixtures[board]
 await page.addInitScript(raw=>{localStorage.setItem('machmo-freestyle-v1',raw);localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1}))},raw)
 await page.goto('/build/freestyle?resume=1')
 const bench=page.locator('.freestyle-bench'),alert=bench.getByRole('alert').filter({hasText:'mặt tiếp xúc không hợp lệ'})
 await expect(alert).toBeVisible({timeout:30000});await expect(alert).toContainText('chỉ xem để khôi phục')
 await bench.getByRole('tab',{name:/Viết code/}).click()
 const editor=bench.getByRole('textbox',{name:'Mã nguồn Arduino C++',exact:true});await expect(editor).toHaveAttribute('readonly','');await expect(editor).toHaveValue(JSON.parse(raw).code)
 const boxes=await bench.evaluate(root=>{const box=selector=>{const r=root.querySelector(selector).getBoundingClientRect();return {top:r.top,bottom:r.bottom}};const controls=[...root.querySelectorAll('.freestyle-workbar button')].filter(n=>n.getClientRects().length).map(n=>n.getBoundingClientRect().bottom);return {workbar:box('.freestyle-workbar'),visibleControlsBottom:Math.max(...controls),layout:box('.freestyle-layout')}})
 expect(boxes.layout.top,'recovery banner must not collapse toolbar controls into the code/stage surface').toBeGreaterThanOrEqual(boxes.visibleControlsBottom-1)
 expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
 const downloading=page.waitForEvent('download');await alert.getByRole('button',{name:'Tải dữ liệu gốc J5',exact:true}).click();const download=await downloading,target=info.outputPath('original-draft.json');await download.saveAs(target);expect(fs.readFileSync(target,'utf8')).toBe(raw)
 await page.screenshot({path:info.outputPath('j5-presentation-recovery.png'),fullPage:false})
 await page.reload();await expect(alert).toBeVisible({timeout:30000});expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
})
