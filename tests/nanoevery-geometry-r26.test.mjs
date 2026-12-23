import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {before,after,test} from 'node:test'
import {createServer} from 'vite'
const sha=b=>createHash('sha256').update(b).digest('hex')
let server
before(async()=>{server=await createServer({configFile:false,envDir:false,logLevel:'silent',server:{middlewareMode:true,watch:null,hmr:false},optimizeDeps:{noDiscovery:true,include:[]}})})
after(async()=>server?.close())
test('R26 asset URL isolates explicit geometry and refuses incomplete, future, duplicate and foreign requests',async()=>{
 const g=await server.ssrLoadModule('/src/lib/nanoEveryGeometryR26.ts'),s=await server.ssrLoadModule('/src/lib/nanoEveryUsbTestpointsR26.ts')
 assert.equal(typeof g.nanoEveryR26AssetUrl,'function')
 const source='/models/board-catalog-remaining-1/arduino-nano-every.glb?v=legacy#pcb',id='arduino-nano-every'
 assert.equal(g.nanoEveryR26AssetUrl(source,id,undefined),source)
 const url=g.nanoEveryR26AssetUrl(source,id,s.nanoEveryR26Scope)
 assert.notEqual(url,source);assert.equal(g.nanoEveryR26AssetUrl(url,id,s.nanoEveryR26Scope),url)
 assert.equal(g.getNanoEveryR26GeometryRequest(source),undefined)
 assert.equal(g.getNanoEveryR26GeometryRequest(url).boardId,id)
 assert.equal(new URL(url,'https://local.invalid').searchParams.get('v'),'legacy')
 for(const bad of [url.replace('#pcb','&mmNanoEveryR26Board=x'),url.replace('mmNanoEveryR26Revision=','mmNanoEveryR26Future='),url.replace('arduino-nano-every.glb','other.glb'),'https://other.invalid'+url,'/'+url,url.replace('mmNanoEveryR26Patch=','mmNanoEveryR26Patch=bad')])assert.throws(()=>g.getNanoEveryR26GeometryRequest(bad))
 assert.throws(()=>g.nanoEveryR26AssetUrl(url.replace('mmNanoEveryR26Sha256=','mmNanoEveryR26Sha256=future'),id,s.nanoEveryR26Scope))
 assert.throws(()=>g.nanoEveryR26AssetUrl(source,'arduino-nano-classic',s.nanoEveryR26Scope))
})

test('R26 geometry loader returns a verified source fallback on patch failure, never a fabricated ready state',async()=>{
 const g=await server.ssrLoadModule('/src/lib/nanoEveryGeometryR26.ts'),s=await server.ssrLoadModule('/src/lib/nanoEveryUsbTestpointsR26.ts'),{loadBoardGeometry}=await server.ssrLoadModule('/src/components/board/loadBoardGeometry.ts')
 assert.equal(typeof g.nanoEveryR26AssetUrl,'function')
 const data=JSON.parse(fs.readFileSync('src/data/nanoEveryUsbTestpointsR26.json')),url=g.nanoEveryR26AssetUrl('/models/board-catalog-remaining-1/arduino-nano-every.glb',data.target.boardId,s.nanoEveryR26Scope)
 const fetchBefore=globalThis.fetch,calls=[];let patchFailure=false,baseCorrupt=false
 globalThis.fetch=async path=>{calls.push(path);if(path.startsWith(data.patchAssetPath)&&patchFailure)return new Response('',{status:404});const b=fs.readFileSync('public'+path.split(/[?#]/)[0]);if(baseCorrupt&&!path.startsWith(data.patchAssetPath))b[b.length-1]^=1;return new Response(b)}
 try{
  const ready=await loadBoardGeometry(url);assert.equal(g.getNanoEveryR26GeometryState(ready).state,'ready')
  const r30=JSON.parse(fs.readFileSync('src/data/nanoEveryC190ReferenceR30.json'))
  const r32=JSON.parse(fs.readFileSync('src/data/nanoEverySot363ReferenceR32.json'))
  const r31=JSON.parse(fs.readFileSync('src/data/nanoEveryReferenceR31.json'))
  assert.deepEqual(calls.slice(0,2),[url,data.patchAssetPath+'?v='+data.patchSha256])
  assert.deepEqual(calls.slice(2).sort(),[r30,r32,r31].map(item=>item.overlayAssetPath+'?v='+item.overlaySha256.slice(0,12)).sort())
  patchFailure=true;const fallback=await loadBoardGeometry(url);assert.equal(g.getNanoEveryR26GeometryState(fallback).state,'unavailable');assert.ok(!fallback.batches.some(b=>b.nodeName.startsWith('R26_')))
  baseCorrupt=true;await assert.rejects(loadBoardGeometry(url))
  const aborted=new AbortController();aborted.abort();await assert.rejects(loadBoardGeometry(url,aborted.signal))
 }finally{globalThis.fetch=fetchBefore}
})

test('R26 model layer preserves historical geometry/features, exposes exact bottom contacts and refuses foreign scope',async()=>{
 assert.ok(fs.existsSync('src/lib/nanoEveryModelR26.ts'),'R26 explicit model layer missing')
 const {withNanoEveryR26Model}=await server.ssrLoadModule('/src/lib/nanoEveryModelR26.ts'),s=await server.ssrLoadModule('/src/lib/nanoEveryUsbTestpointsR26.ts'),g=await server.ssrLoadModule('/src/lib/nanoEveryGeometryR26.ts')
 const {loadBoardCatalogModel}=await server.ssrLoadModule('/src/lib/boardCatalogModels.ts'),base=await loadBoardCatalogModel('arduino-nano-every'),raw=JSON.stringify(base),data=JSON.parse(fs.readFileSync('src/data/nanoEveryUsbTestpointsR26.json'))
 assert.equal(withNanoEveryR26Model(base,undefined),base)
 const latest=withNanoEveryR26Model(base,s.nanoEveryR26Scope)
 assert.equal(latest.pins.length,38);assert.equal(new Set(latest.pins.map(p=>p.id)).size,38)
 assert.deepEqual(latest.features,base.features);assert.deepEqual(latest.hotspots,base.hotspots);assert.deepEqual(latest.audit,base.audit)
 assert.equal(g.getNanoEveryR26GeometryRequest(latest.assetUrl).boardId,'arduino-nano-every')
 assert.equal(latest.scenes.find(s=>s.id==='pcb').assetUrl,latest.assetUrl)
 for(const contact of data.contacts){const pin=latest.pins.find(p=>p.id===contact.pinId);assert.ok(pin);assert.equal(pin.netName,contact.net);assert.equal(pin.surfaceSide,'bottom');assert.deepEqual(pin.normal,[0,-1,0]);assert.deepEqual(pin.anchor,contact.anchorMm.map(v=>v/1000));assert.equal(pin.inspectionOnly,false);assert.match(pin.safetyNote,/chưa mô phỏng/i);if(!contact.existingPin){assert.equal(pin.catalog.role,'passive');assert.equal(pin.gpio,undefined)}}
 assert.deepEqual(withNanoEveryR26Model(latest,s.nanoEveryR26Scope),latest)
 assert.equal(JSON.stringify(base),raw)
 for(const model of [{...base,id:'arduino-nano-classic'},{...base,assetUrl:'/models/other.glb'}])assert.throws(()=>withNanoEveryR26Model(model,s.nanoEveryR26Scope))
 assert.throws(()=>withNanoEveryR26Model(base,{...s.nanoEveryR26Scope,nanoEveryUsbSha256:'future'}))
 assert.throws(()=>withNanoEveryR26Model(base,{...s.nanoEveryR26Scope,boardId:'other'}))
})

test('R26 physical picking requires verified nearest bottom copper, not a nearby screen marker or PCB backface',async()=>{
 const g=await server.ssrLoadModule('/src/lib/nanoEveryGeometryR26.ts'),data=JSON.parse(fs.readFileSync('src/data/nanoEveryUsbTestpointsR26.json'))
 assert.equal(typeof g.pickNanoEveryR26Contact,'function')
 const bytes=p=>{const b=fs.readFileSync(p);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)},base=bytes('public/models/board-catalog-remaining-1/arduino-nano-every.glb'),geometry=await g.composeNanoEveryR26Geometry(base,bytes('public'+data.patchAssetPath))
 for(const c of data.contacts){
  const [x,,z]=c.anchorMm.map(v=>v/1000),radius=c.copperGeometry.diameterMm/2000
  for(const dx of [0,radius*.8,-radius*.8]){
   const hit=g.pickNanoEveryR26Contact(geometry,[x+dx,-.01,z],[0,1,0]);assert.ok(hit,c.pinId);assert.equal(hit.pinId,c.pinId);assert.equal(hit.face,'bottom');assert.ok(Math.abs(hit.sourcePointMm[1]+.035)<.00001)
  }
  assert.equal(g.pickNanoEveryR26Contact(geometry,[x,.01,z],[0,-1,0]),undefined,'PCB/top face occludes bottom copper')
  assert.notEqual(g.pickNanoEveryR26Contact(geometry,[x+radius+.00001,-.01,z],[0,1,0])?.pinId,c.pinId,'Outside real copper must not snap')
 }
 assert.equal(g.pickNanoEveryR26Contact({...geometry},[0,-.01,0],[0,1,0]),undefined)
 assert.equal(g.pickNanoEveryR26Contact(await g.nanoEveryR26OriginalGeometry(base),[0,-.01,0],[0,1,0]),undefined)
 for(const [origin,direction]of [[[0,-.01,0],[0,0,0]],[[NaN,0,0],[0,1,0]],[[0,0,0],[Infinity,1,0]]])assert.equal(g.pickNanoEveryR26Contact(geometry,origin,direction),undefined)
})

test('R26 seated assembly never exposes bottom copper even with the breadboard instance absent',async()=>{
 const {AssemblyScene}=await server.ssrLoadModule('/src/components/builder/AssemblyScene.ts')
 const g=await server.ssrLoadModule('/src/lib/nanoEveryGeometryR26.ts')
 const {nanoEveryR26Scope}=await server.ssrLoadModule('/src/lib/nanoEveryUsbTestpointsR26.ts')
 const data=JSON.parse(fs.readFileSync('src/data/nanoEveryUsbTestpointsR26.json'))
 const path='/models/board-catalog-remaining-1/arduino-nano-every.glb'
 const bytes=p=>{const b=fs.readFileSync('public'+p);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}
 const geometry=await g.composeNanoEveryR26Geometry(bytes(path),bytes(data.patchAssetPath))
 const assetUrl=g.nanoEveryR26AssetUrl(path,data.target.boardId,nanoEveryR26Scope)
 const placement={partId:'board',type:'board',assetUrl,mount:'bench'}
 const asset={sourceGeometry:geometry}
 const instance={placement,asset,model:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]}
 const [x,,z]=data.contacts[0].anchorMm.map(value=>value/1000)
 const scene=Object.create(AssemblyScene.prototype)
 Object.assign(scene,{plan:{placements:[placement]},instances:[instance],assets:new Map([[assetUrl,asset]]),loading:new Map(),
  wireMeshes:[],plugs:[],gl:{isContextLost:()=>false},isUnderneath:()=>true,
  canvas:{getBoundingClientRect:()=>({left:0,top:0,right:200,bottom:200,width:200,height:200})},
  ray:()=>({origin:[x,-.01,z],direction:[0,1,0]}),
 })
 assert.equal(scene.pickNanoContact(100,100)?.pinId,'aux-usb-d-plus')
 placement.mount='breadboard'
 assert.equal(scene.pickNanoContact(100,100),null)
 assert.equal(scene.canReachNanoContact('board','aux-usb-d-plus'),false)
})
test('R26 standalone overlay has eight exact source-sized closed copper discs and leaves the base GLB unchanged',async()=>{
 const path='public/models/nanoevery-testpoints-r26.glb'
 assert.ok(fs.existsSync(path),'Approved R26 copper overlay missing')
 const approved=JSON.parse(fs.readFileSync('docs/software/2026-12-03-nanoevery-testpoints-r26-proposal.json'))
 const data=JSON.parse(fs.readFileSync('src/data/nanoEveryUsbTestpointsR26.json'))
 const bytes=fs.readFileSync(path)
 assert.equal(data.patchAssetPath,'/models/nanoevery-testpoints-r26.glb');assert.equal(data.patchSha256,sha(bytes))
 const {parseBoardGlb}=await server.ssrLoadModule('/src/components/board/glbParser.ts')
 const parsed=parseBoardGlb(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength))
 assert.equal(parsed.nodeBounds.length,8);assert.equal(parsed.batches.length,8)
 assert.equal(new Set(parsed.nodeBounds.map(n=>n.nodeName)).size,8)
 assert.equal(sha(fs.readFileSync('public/models/board-catalog-remaining-1/arduino-nano-every.glb')),approved.target.baseAssetSha256)
 for(const contact of approved.contacts){
  const shape=contact.copperGeometry,b=parsed.batches.find(b=>b.nodeName===shape.nodeName);assert.ok(b)
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
  let bottomCentre=0,topCentre=0
  for(let i=0;i<b.positions.length;i+=3){
   const p=[b.positions[i]*1000,b.positions[i+1]*1000,b.positions[i+2]*1000]
   for(let a=0;a<3;a++){assert.ok(Number.isFinite(p[a]));min[a]=Math.min(min[a],p[a]);max[a]=Math.max(max[a],p[a])}
   const r=Math.hypot(p[0]-shape.centreMm[0],p[2]-shape.centreMm[2])
   assert.ok(r<=shape.diameterMm/2+0.000002)
   if(r<0.000002&&Math.abs(p[1]+.035)<0.000002){bottomCentre++;assert.ok(b.normals[i+1]<-.99)}
   if(r<0.000002&&Math.abs(p[1])<0.000002){topCentre++;assert.ok(b.normals[i+1]>.99)}
  }
  assert.ok(bottomCentre>0&&topCentre>0,'Disc must be closed without a bore')
  for(let a=0;a<3;a++)assert.ok(Math.abs((min[a]+max[a])/2-shape.centreMm[a])<.000002)
  assert.ok(Math.abs(max[0]-min[0]-shape.diameterMm)<.000004)
  assert.ok(Math.abs(max[2]-min[2]-shape.diameterMm)<.000004)
  assert.ok(Math.abs(min[1]+.035)<.000002&&Math.abs(max[1])<.000002)
  assert.equal(b.indices.length,128*12)
  for(const index of b.indices)assert.ok(index<b.positions.length/3)
  const expected=data.patchBuffers.find(p=>p.node===b.nodeName);assert.ok(expected)
  for(const key of ['positions','normals','indices'])assert.equal(sha(Buffer.from(b[key].buffer,b[key].byteOffset,b[key].byteLength)),expected[key],b.nodeName+' '+key+' consumer buffer')
 }
})

test('R26 composition verifies both artifacts, preserves base buffers, and cannot be activated by copied metadata',async()=>{
 assert.ok(fs.existsSync('src/lib/nanoEveryGeometryR26.ts'),'Verified R26 compositor missing')
 const m=await server.ssrLoadModule('/src/lib/nanoEveryGeometryR26.ts')
 const data=JSON.parse(fs.readFileSync('src/data/nanoEveryUsbTestpointsR26.json'))
 const bytes=path=>{const b=fs.readFileSync(path);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}
 const base=bytes('public/models/board-catalog-remaining-1/arduino-nano-every.glb'),patch=bytes('public'+data.patchAssetPath)
 const {parseBoardGlb}=await server.ssrLoadModule('/src/components/board/glbParser.ts'),original=parseBoardGlb(base.slice(0))
 const composed=await m.composeNanoEveryR26Geometry(base,patch)
 assert.equal(m.getNanoEveryR26GeometryState(composed).state,'ready')
 assert.deepEqual(composed.batches.slice(0,original.batches.length),original.batches)
 assert.deepEqual(composed.nodeBounds.slice(0,original.nodeBounds.length),original.nodeBounds)
 assert.equal(composed.batches.length,original.batches.length+8)
 assert.equal(m.getNanoEveryR26GeometryState({...composed}),undefined,'A clone cannot forge activation proof')
 assert.equal(m.getNanoEveryR26GeometryState(parseBoardGlb(base.slice(0))),undefined)
 for(const [b,p]of [[base.slice(0),patch.slice(0)],[base.slice(0),patch.slice(0)]]){
  if(new Uint8Array(b)[0]===0x67){new Uint8Array(b)[b.byteLength-1]^=1}else throw Error('Unexpected source')
  await assert.rejects(m.composeNanoEveryR26Geometry(b,p))
 }
 const changed=patch.slice(0);new Uint8Array(changed)[changed.byteLength-1]^=1
 await assert.rejects(m.composeNanoEveryR26Geometry(base,changed))
 const aborted=new AbortController();aborted.abort()
 await assert.rejects(m.composeNanoEveryR26Geometry(base,patch,aborted.signal))
 const fallback=await m.nanoEveryR26OriginalGeometry(base)
 assert.equal(m.getNanoEveryR26GeometryState(fallback).state,'unavailable')
 assert.equal(fallback.batches.length,original.batches.length)
})
