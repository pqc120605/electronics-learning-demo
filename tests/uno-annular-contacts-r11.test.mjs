import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {test} from 'node:test'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {registerHooks} from 'node:module'
import {transpileModule,ModuleKind,ScriptTarget,JsxEmit} from 'typescript'
import {after} from 'node:test'
// Load actual local TS modules without Vite's transport or reading .env.
const root=fileURLToPath(new URL('../',import.meta.url)),savedFetch=globalThis.fetch
const hooks=registerHooks({
 resolve(specifier,context,next){
  if((specifier.startsWith('.')||specifier.startsWith('/'))&&context.parentURL?.startsWith('file:')){
   const url=new URL(specifier,context.parentURL),path=fileURLToPath(url)
   if(path.startsWith(root)&&!/[.](?:ts|tsx|js|mjs|json)$/.test(path))for(const ext of ['.ts','.tsx','.json'])if(existsSync(path+ext))return {url:pathToFileURL(path+ext).href,shortCircuit:true}
  }
  return next(specifier,context)
 },
 load(url,context,next){
  if(url.startsWith('file:')){
   const path=fileURLToPath(url)
   if(path.startsWith(root)&&/\.(?:ts|tsx|json)$/.test(path)){
    const text=readFileSync(path,'utf8')
    return {format:'module',source:path.endsWith('.json')?'export default JSON.parse('+JSON.stringify(text)+');':transpileModule(text,{compilerOptions:{module:ModuleKind.ESNext,target:ScriptTarget.ES2022,jsx:JsxEmit.ReactJSX},fileName:path}).outputText,shortCircuit:true}
   }
  }
  return next(url,context)
 }
})
after(()=>{globalThis.fetch=savedFetch;hooks.deregister()})


const sha=b=>createHash('sha256').update(b).digest('hex'),bytes=p=>readFileSync(p),proposalPath='docs/software/2026-11-30-uno-annular-passive-contacts-r11-proposal.json',approval='a6bfe8684ff8316a265e7349fdf65823dd03cca1ffd29de0ed9957e71d40a46c',plan=JSON.parse(bytes(proposalPath))
test('R11 exact approved proposal, twelve canonical pads and192 original-copper samples remain locked',()=>{assert.equal(sha(bytes(proposalPath)),approval);for(const s of plan.sources)assert.equal(sha(bytes(s.path)),s.sha256);assert.equal(plan.contacts.length,12);const evidence=JSON.parse(bytes(plan.sources[0].path));assert.equal(evidence.evidence.reduce((n,e)=>n+e.samples.length,0),192)})
test('R11 registry generator is deterministic and rejects changed input before creating contacts',async()=>{
 assert.ok(existsSync('scripts/generate-uno-annular-contacts-r11.mjs'),'R11 generator missing');const {deriveR11Contacts}=await import('../scripts/generate-uno-annular-contacts-r11.mjs'),text=deriveR11Contacts();assert.equal(text,bytes('src/data/unoAnnularContactsR11.json').toString())
 for(const s of plan.sources)assert.throws(()=>deriveR11Contacts({readSource:p=>p===s.path?Buffer.concat([bytes(p),Buffer.from(' ')]):bytes(p)}),/source hash/)
 assert.throws(()=>deriveR11Contacts({proposalBytes:Buffer.from('{}')}),/proposal SHA/)
})
test('R11 actual annulus accepts every source sample, rejects hole/outside/wrongplane/board and never shifts logical anchor',async()=>{
 const r11=await import('../src/lib/unoAnnularContactsR11.ts'),ev=JSON.parse(bytes(plan.sources[0].path))
 for(const c of r11.unoR11.contacts){assert.deepEqual(c.anchorMm,plan.contacts.find(p=>p.id===c.id).anchorMm);const original=[...c.anchorMm];assert.equal(r11.matchesR11ContactHit('arduino-uno-r3',c.id,c.anchorMm,c.anchorMm),false)
  for(const sample of ev.evidence.find(e=>e.id===c.id).samples)assert.equal(r11.matchesR11ContactHit('arduino-uno-r3',c.id,[sample.sourceXzMm[0],c.anchorMm[1],sample.sourceXzMm[1]],c.anchorMm),true,c.id)
  const point=[c.anchorMm[0]+(c.interactionRegion.innerRadiusMm+c.interactionRegion.outerRadiusMm)/2,c.anchorMm[1],c.anchorMm[2]]
  assert.equal(r11.matchesR11ContactHit('arduino-nano',c.id,point,c.anchorMm),false);assert.equal(r11.matchesR11ContactHit('arduino-uno-r3',c.id,[point[0],point[1]+.1,point[2]],c.anchorMm),false);assert.equal(r11.matchesR11ContactHit('arduino-uno-r3',c.id,[c.anchorMm[0]+2,point[1],point[2]],c.anchorMm),false);assert.deepEqual(c.anchorMm,original)
 }
})
test('R11 catalog/latest fresh scope adds twelve passive contacts once; legacy, other board and unapproved parent stay closed',async()=>{
 const r11=await import('../src/lib/unoAnnularContactsR11.ts'),r8=await import('../src/lib/arduinoFlatContactsR8.ts'),pins=await import('../src/lib/boardCircuitPins.ts'),{defaultFreestyleWorkspace,parseFreestyleWorkspace}=await import('../src/lib/freestyle/freestyleCircuit.ts'),{loadBoardCatalogModel}=await import('../src/lib/boardCatalogModels.ts')
 const fresh=defaultFreestyleWorkspace('arduino-uno-r3'),p=fresh.doc.parts.find(p=>p.type==='board').boardProfile;assert.equal(r11.hasR11Contacts(p),true);assert.ok(parseFreestyleWorkspace(JSON.stringify(fresh)))
 const old=structuredClone(fresh);delete old.doc.parts.find(p=>p.type==='board').boardProfile.annularContactsRevision;delete old.doc.parts.find(p=>p.type==='board').boardProfile.annularContactsSha256;assert.ok(parseFreestyleWorkspace(JSON.stringify(old)))
 assert.equal(pins.getBenchBoardProfile('arduino-uno-r3',p).pins.length-pins.getBenchBoardProfile('arduino-uno-r3',r8.r8ContactScope).pins.length,12)
 for(const mutate of [p=>p.annularContactsRevision='future',p=>p.annularContactsSha256='wrong',p=>delete p.sourceContactsRevision]){const bad=structuredClone(fresh);mutate(bad.doc.parts.find(p=>p.type==='board').boardProfile);assert.equal(parseFreestyleWorkspace(JSON.stringify(bad)),null)}
 assert.ok(pins.boardProfileIssue({...p,boardId:'arduino-nano-classic'}));const model=await loadBoardCatalogModel('arduino-uno-r3');assert.equal(model.pins.filter(p=>p.id.startsWith('aux-r11-')).length,12)
 for(const c of r11.unoR11.contacts){const pin=model.pins.find(p=>p.id===c.id);assert.equal(pin.catalog.role,'passive');assert.equal(pin.gpio,undefined);assert.equal(pin.surfaceSide,'bottom');assert.match(pin.safetyNote,/thụ động/)}
})

test('R11 renderer source ray rejects nearer occlusion and front-side proximity; passive USB ground stays distinct',async()=>{
 const r11=await import('../src/lib/unoAnnularContactsR11.ts'),{BoardScene}=await import('../src/components/board/BoardScene.ts'),{parseBoardGlb}=await import('../src/components/board/glbParser.ts'),fs=await import('../src/lib/freestyle/freestyleCircuit.ts'),{createNetIndexV2}=await import('../src/lib/circuitNetsV2.ts')
 const original=bytes('public'+r11.unoR11.assetPath),parsed=parseBoardGlb(original.buffer.slice(original.byteOffset,original.byteOffset+original.byteLength)),scene=Object.create(BoardScene.prototype),ev=JSON.parse(bytes(plan.sources[0].path))
 Object.assign(scene,{batches:parsed.batches,pins:r11.r11BoardPins(plan.boardId),modelId:plan.boardId,manifestPinPicking:true,elevation:1.5,canvas:{getBoundingClientRect:()=>({left:0,top:0,width:1200,height:900})}})
 assert.equal(scene.pickPin(600,450),null,'front-side R11 never falls back to label proximity')
 for(const c of r11.unoR11.contacts){
  let visible
  for(const s of ev.evidence.find(e=>e.id===c.id).samples){const origin=[s.sourceXzMm[0]/1000,c.anchorMm[1]/1000-.02,s.sourceXzMm[1]/1000],hit=scene.sourceSurfaceRay(origin,[0,1,0]);if(hit&&r11.matchesR11SourceHit(plan.boardId,c.id,hit.pointMm,c.anchorMm,hit.nodeName)){visible={origin,hit};break}}
  assert.ok(visible,'actual original-copper ray available '+c.id)
  const [x,,z]=visible.origin,y=c.anchorMm[1]/1000-.001
  // Software occlusion fixture only; never exported or presented as board CAD.
  const blocker={nodeName:'test-occluder',positions:Float32Array.from([x-.005,y,z-.005,x+.005,y,z-.005,x,y,z+.005]),indices:Uint32Array.from([0,1,2])}
  scene.batches=[blocker,...parsed.batches]
  const hidden=scene.sourceSurfaceRay(visible.origin,[0,1,0]);assert.equal(hidden.nodeName,'test-occluder');assert.equal(r11.matchesR11SourceHit(plan.boardId,c.id,hidden.pointMm,c.anchorMm,hidden.nodeName),false)
  scene.batches=parsed.batches
 }
 const workspace=fs.defaultFreestyleWorkspace(plan.boardId),board=workspace.doc.parts.find(p=>p.type==='board'),index=createNetIndexV2(workspace.doc),ground=Object.values(board.boardProfile.aliases).find(id=>id===board.boardProfile.aliases.gnd),ugnd=r11.unoR11.contacts.find(c=>c.sourceNet==='UGND')
 assert.ok(ground)
 const usbGroundNet=index.netOf(board.id+':'+ugnd.id),mainGroundNet=index.netOf(board.id+':'+ground)
 assert.ok(usbGroundNet&&mainGroundNet,'both declared endpoints must exist before comparing net identity')
 assert.notEqual(usbGroundNet.key,mainGroundNet.key)
 assert.equal(mainGroundNet.endpoints.has(board.id+':'+ugnd.id),false)
 assert.equal(r11.matchesR11SourceHit(plan.boardId,ugnd.id,[ugnd.anchorMm[0]+.6,ugnd.anchorMm[1],ugnd.anchorMm[2]],ugnd.anchorMm,'wrong-body'),false)
})

test('R11 visibility remains correct through repeated queries and real camera-side changes',async()=>{
 const r11=await import('../src/lib/unoAnnularContactsR11.ts'),r8=await import('../src/lib/arduinoFlatContactsR8.ts'),{BoardScene}=await import('../src/components/board/BoardScene.ts'),{parseBoardGlb}=await import('../src/components/board/glbParser.ts'),raw=bytes('public'+r11.unoR11.assetPath),parsed=parseBoardGlb(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength)),scene=Object.create(BoardScene.prototype)
 Object.assign(scene,{batches:parsed.batches,pins:[...r8.r8BoardPins(plan.boardId),...r11.r11BoardPins(plan.boardId)],modelId:plan.boardId,sceneId:'pcb',azimuth:0,elevation:-1.5,distance:.15,target:[.147,.00075,.106]})
 const visible=()=>scene.pins.filter(p=>scene.bottomSurfaceVisible(p)).map(p=>p.id)
 const under=visible();assert.equal(under.filter(id=>id.startsWith('aux-r11-')).length,12)
 assert.deepEqual(visible(),under)
 scene.elevation=1.5;assert.equal(visible().filter(id=>id.startsWith('aux-r11-')).length,0)
 scene.elevation=-1.5;assert.deepEqual(visible(),under)
 // A source-side change under the same ID cannot reuse the old answer.
 const pin=scene.pins.find(p=>p.id.startsWith('aux-r11-')),front={...pin,surfaceSide:'top'}
  scene.elevation=1.5
  assert.equal(scene.bottomSurfaceVisible(pin),false)
 assert.equal(scene.bottomSurfaceVisible(front),true)
  assert.equal(scene.bottomSurfaceVisible(pin),false)
})
