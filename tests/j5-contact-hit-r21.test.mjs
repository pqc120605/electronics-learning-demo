import assert from 'node:assert/strict'
import fs from 'node:fs'
import {before,after,test} from 'node:test'
import {createServer} from 'vite'
const data=JSON.parse(fs.readFileSync('src/data/j5MeasurementContactsR21.json')),bytes=p=>{const b=fs.readFileSync('public'+p);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}
let server,geometry,hit,parse,loaded=new Map()
before(async()=>{server=await createServer({configFile:false,envDir:false,logLevel:'silent',server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]}});geometry=await server.ssrLoadModule('/src/lib/j5GeometryR21.ts');hit=await server.ssrLoadModule('/src/lib/j5ContactHitR21.ts');({parseBoardGlb:parse}=await server.ssrLoadModule('/src/components/board/glbParser.ts'));for(const t of data.targets)loaded.set(t.boardId,await geometry.composeJ5R21Geometry(bytes(t.baseAssetPath),bytes(t.patchAssetPath),t.boardId))})
after(async()=>server?.close())
for(const target of data.targets)test(target.boardId+' actual source surfaces pick correct stable pin and top/bottom faces',()=>{
 for(const c of target.contacts)for(const [face,side]of [['top',1],['bottom',-1]]){
  const p=c.viewSurfaceContactPointsMm[face].map(v=>v/1000),origin=[p[0],side*.03,p[2]],selected=hit.pickJ5ContactR21(loaded.get(target.boardId),origin,[0,-side,0])
  assert.ok(selected,c.id+'/'+face+' must be visible on full composed model');assert.equal(selected.pinId,c.id);assert.equal(selected.face,face);assert.equal(selected.boardId,target.boardId)
  for(let i=0;i<3;i++)assert.ok(Math.abs(selected.sourcePointMm[i]-c.viewSurfaceContactPointsMm[face][i])<.00001)
 }
})
test('true voids, bore/land walls, outside land and grazing rays do not become proximity picks',()=>{
 for(const t of data.targets){const g=loaded.get(t.boardId)
  for(const c of t.contacts){const [x,z]=c.sourceCentreModelXzMm.map(v=>v/1000)
   for(const side of [1,-1])assert.equal(hit.pickJ5ContactR21(g,[x,side*.03,z],[0,-side,0]),undefined,'empty drill')
   assert.equal(hit.pickJ5ContactR21(g,[x,0.00161,z],[1,0,0]),undefined,'bore wall')
   assert.equal(hit.pickJ5ContactR21(g,[x,.0017,z],[.4,-1,0]),undefined,'angled bore ray must stop at its nearer wall')
   const p=c.viewSurfaceContactPointsMm.top.map(v=>v/1000)
   assert.equal(hit.pickJ5ContactR21(g,[p[0],p[1]+1e-10,p[2]], [1,-1e-6,0]),undefined,'grazing ray')
   assert.equal(hit.pickJ5ContactR21(g,[x+.0015,.03,z],[0,-1,0]),undefined,'outside copper')
  }
 }
})
test('H2 rectangular pad1 corners are selectable while round C6 corners remain PCB',()=>{
 for(const t of data.targets)for(const c of t.contacts){const [x,z]=c.sourceCentreModelXzMm.map(v=>v/1000),selected=hit.pickJ5ContactR21(loaded.get(t.boardId),[x+c.landSizeXzMm[0]*.00045,-.03,z+c.landSizeXzMm[1]*.00045],[0,1,0]);assert.equal(selected?.pinId,c.landShape==='rectangle'?c.id:undefined)}
})
test('nearer real source triangles occlude copper; a backface never picks through to farther gold',()=>{
 const t=data.targets[0],g=loaded.get(t.boardId),c=t.contacts[0],p=c.viewSurfaceContactPointsMm.top.map(v=>v/1000),normal=g.batches.find(b=>b.nodeName==='R21_J5_1_TOP').normals
 const blocker={nodeName:'real-source-occluder',materialIndex:0,color:[0,0,0],metallic:0,roughness:1,positions:new Float32Array([p[0]-.001,.005,p[2]-.001,p[0]+.001,.005,p[2]-.001,p[0],.005,p[2]+.001]),normals:new Float32Array([0,1,0,0,1,0,0,1,0]),indices:new Uint32Array([0,1,2])}
 g.batches.unshift(blocker);try{assert.equal(hit.pickJ5ContactR21(g,[p[0],.03,p[2]],[0,-1,0]),undefined)}finally{g.batches.shift()}
 // Starting inside the top copper layer hits its inner/back face, not the far bottom plane.
 assert.equal(hit.pickJ5ContactR21(g,[p[0],.00162,p[2]],[0,-1,0]),undefined)
 assert.ok(normal.length)
})
test('only authenticated geometry is pickable; JSON/spread/fallback states and invalid rays fail closed',async()=>{
 const t=data.targets[0],g=loaded.get(t.boardId),p=t.contacts[0].viewSurfaceContactPointsMm.top.map(v=>v/1000)
 for(const object of [parse(bytes(t.baseAssetPath)),{...g},await geometry.j5R21OriginalGeometry(bytes(t.baseAssetPath),t.boardId)])assert.equal(hit.pickJ5ContactR21(object,[p[0],.03,p[2]],[0,-1,0]),undefined)
 for(const [origin,dir]of [[[NaN,.03,0],[0,-1,0]],[[0,.03,0],[0,0,0]],[[0,Infinity,0],[0,-1,0]],[[0,.03,0],[0,NaN,0]]])assert.equal(hit.pickJ5ContactR21(g,origin,dir),undefined)
})
function manifest(target){return {id:target.boardId,pins:target.contacts.map(c=>({id:c.id,anchor:c.logicalAnchorMm.map(v=>v/1000),side:'reference',position:0,label:c.sourceNet})),features:[]}}
function fakeScene(BoardScene){const scene=Object.create(BoardScene.prototype);Object.assign(scene,{disposed:false,loadEpoch:0,canvas:{getBoundingClientRect:()=>({left:0,top:0,width:200,height:200,right:200,bottom:200})},gl:{ARRAY_BUFFER:1,ELEMENT_ARRAY_BUFFER:2,STATIC_DRAW:3,createBuffer:()=>({}),bindBuffer(){},bufferData(){},deleteProgram(){}},featureNodes:new Map(),visibilityByPin:new Map(),featureVisibilityByNode:new Map(),clearBuffers(){this.batches=[]},resize(){},updateFitDistance(){},azimuth:0,elevation:Math.PI/2,distance:.03,target:[0,0,0],manifestPinPicking:true,sceneId:'pcb'});return scene}
test('BoardScene retains exact geometry identity and returns full copper hit without generic centre markers',async()=>{
 const {BoardScene}=await server.ssrLoadModule('/src/components/board/BoardScene.ts'),{j5R21Scope}=await server.ssrLoadModule('/src/lib/j5MeasurementContactsR21.ts'),saved=globalThis.fetch
 try{for(const t of data.targets){globalThis.fetch=async input=>new Response(bytes(String(input).includes('/j5-contacts-r21/')?t.patchAssetPath:t.baseAssetPath));const scene=fakeScene(BoardScene),url=geometry.j5R21AssetUrl(t.baseAssetPath,t.boardId,j5R21Scope);await scene.load(manifest(t),{id:'pcb',assetUrl:url,hotspots:[]});const binding=scene.getJ5GeometryBinding();assert.equal(binding.assetUrl,url);assert.equal(binding.boardId,t.boardId);assert.equal(geometry.getJ5R21GeometryState(binding.geometry).state,'ready')
  for(const c of t.contacts)for(const [face,side]of [['top',1],['bottom',-1]]){scene.elevation=side*Math.PI/2;scene.distance=.03;scene.target=c.viewSurfaceContactPointsMm[face].map(v=>v/1000);const selected=scene.pickJ5Contact(100,100);assert.equal(selected.pinId,c.id);assert.equal(selected.face,face);assert.equal(scene.pickPin(100,100),c.id);assert.equal(scene.projectPin(c.id),null);assert.equal(scene.projectJ5Pin(c.id,face).visible,true)
   scene.target=c.logicalAnchorMm.map(v=>v/1000);assert.equal(scene.pickJ5Contact(100,100),null);assert.equal(scene.pickPin(100,100),null)
  }
  assert.equal(scene.projectJ5Pin('aux-j5-1','future'),null)
  scene.gl.isContextLost=()=>true;assert.equal(scene.getJ5GeometryBinding(),undefined);assert.equal(scene.pickJ5Contact(100,100),null);scene.gl.isContextLost=()=>false;assert.equal(Boolean(scene.getJ5GeometryBinding()),false,'lost-context binding must not revive without reupload');await scene.load(manifest(t),{id:'pcb',assetUrl:geometry.j5R21AssetUrl(t.baseAssetPath,t.boardId,j5R21Scope),hotspots:[]});assert.equal(geometry.getJ5R21GeometryState(scene.getJ5GeometryBinding().geometry).state,'ready')
  scene.manifestPinPicking=false;assert.equal(scene.pickJ5Contact(100,100),null);scene.dispose();assert.equal(scene.getJ5GeometryBinding(),undefined)
 }}finally{globalThis.fetch=saved}
})
test('BoardScene fallback/retry and overlapping loads cannot publish stale readiness',async()=>{
 const {BoardScene}=await server.ssrLoadModule('/src/components/board/BoardScene.ts'),{j5R21Scope}=await server.ssrLoadModule('/src/lib/j5MeasurementContactsR21.ts'),saved=globalThis.fetch,scene=fakeScene(BoardScene),[a,b]=data.targets,url=t=>geometry.j5R21AssetUrl(t.baseAssetPath,t.boardId,j5R21Scope),definition=t=>({id:'pcb',assetUrl:url(t),hotspots:[]})
 try{globalThis.fetch=async input=>String(input).includes('/j5-contacts-r21/')?new Response('missing',{status:404}):new Response(bytes(a.baseAssetPath));await scene.load(manifest(a),definition(a));assert.equal(geometry.getJ5R21GeometryState(scene.getJ5GeometryBinding().geometry).state,'unavailable');assert.equal(scene.pickJ5Contact(100,100),null)
  let release;globalThis.fetch=async input=>{const s=String(input);if(s.startsWith(a.baseAssetPath))return new Promise(resolve=>release=()=>resolve(new Response(bytes(a.baseAssetPath))));return new Response(bytes(s.includes('/j5-contacts-r21/')?b.patchAssetPath:b.baseAssetPath))}
  const first=scene.load(manifest(a),definition(a));assert.equal(scene.getJ5GeometryBinding(),undefined);await scene.load(manifest(b),definition(b));const current=scene.getJ5GeometryBinding();assert.equal(current.boardId,b.boardId);release();await assert.rejects(first,/supersed|abort/i);assert.equal(scene.getJ5GeometryBinding().geometry,current.geometry)
 }finally{globalThis.fetch=saved}
})
