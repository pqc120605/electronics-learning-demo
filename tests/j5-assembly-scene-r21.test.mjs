import assert from 'node:assert/strict'
import fs from 'node:fs'
import {before,after,test} from 'node:test'
import {createServer} from 'vite'
const data=JSON.parse(fs.readFileSync('src/data/j5MeasurementContactsR21.json')),bytes=p=>{const b=fs.readFileSync('public'+p);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}
let server,AssemblyScene,geometry,scope,layout
before(async()=>{server=await createServer({configFile:false,envDir:false,logLevel:'silent',server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]}});({AssemblyScene}=await server.ssrLoadModule('/src/components/builder/AssemblyScene.ts'));geometry=await server.ssrLoadModule('/src/lib/j5GeometryR21.ts');scope=(await server.ssrLoadModule('/src/lib/j5MeasurementContactsR21.ts')).j5R21Scope;layout=await server.ssrLoadModule('/src/lib/assemblyLayout.ts')})
after(async()=>server?.close())
const url=t=>geometry.j5R21AssetUrl(t.baseAssetPath,t.boardId,scope)
const placement=(t,rotation=0)=>({partId:'board',type:'board',kind:'board-cad',mount:'bench',assetUrl:url(t),boundsMm:{min:[-20,-2,-40],max:[20,10,40]},originMm:[0,0,0],positionMm:[40,6,20],rotationDeg:rotation,snapErrorMm:0})
function sceneFor(p){const scene=Object.create(AssemblyScene.prototype);Object.assign(scene,{disposed:false,assets:new Map(),loading:new Map(),pendingInspectionRefresh:new Set(),failedUrls:new Set(),ownedBuffers:new Set(),instances:[],plugs:[],wireMeshes:[],frameKey:'',canvas:{getBoundingClientRect:()=>({left:0,top:0,width:200,height:200,right:200,bottom:200})},gl:{isContextLost:()=>false,deleteBuffer(){}},plan:{placements:[p],pinPoints:{},wireEnds:{},notes:{boardPins:'cad-pad',partPinsIllustrative:false,unmounted:[]}},buffer:()=>({}),onAssets(s){this.lastStatus=s},rebuildWires(){},frameParts(){},resize(){},render(){}});return scene}
const mockFetch=async input=>{const s=String(input).split('?')[0];return new Response(bytes(s))}
async function settled(scene){for(let i=0;i<200&&scene.loading.size;i++)await new Promise(r=>setTimeout(r,5));assert.equal(scene.loading.size,0)}
test('AssemblyScene holds exact scoped source object, reports unavailable separately and retries without reviving old proof',async()=>{
 const saved=globalThis.fetch,t=data.targets[0],scene=sceneFor(placement(t));let patched=false
 try{globalThis.fetch=input=>String(input).includes('/j5-contacts-r21/')&&!patched?new Response('missing',{status:404}):mockFetch(input)
  await scene.loadAsset(url(t));assert.equal(typeof scene.getJ5GeometryBinding,'function');const old=scene.getJ5GeometryBinding('board');assert.equal(old.boardId,t.boardId);assert.equal(geometry.getJ5R21GeometryState(old.geometry).state,'unavailable');assert.deepEqual(scene.lastStatus.j5UnavailableUrls,[url(t)]);assert.deepEqual(scene.lastStatus.failedUrls,[])
  patched=true;scene.retryFailed();assert.equal(Boolean(scene.getJ5GeometryBinding('board')),false,'retry revokes unavailable instance until reupload');await settled(scene);const ready=scene.getJ5GeometryBinding('board');assert.equal(geometry.getJ5R21GeometryState(ready.geometry).state,'ready');assert.notEqual(ready.geometry,old.geometry);assert.deepEqual(scene.lastStatus.j5UnavailableUrls,[])
  scene.gl.isContextLost=()=>true;assert.equal(Boolean(scene.getJ5GeometryBinding('board')),false);scene.gl.isContextLost=()=>false;assert.equal(Boolean(scene.getJ5GeometryBinding('board')),false,'old GPU context proof stays revoked')
 }finally{globalThis.fetch=saved}
})
test('late assets from another board and legacy URLs cannot publish current scoped readiness',async()=>{
 const saved=globalThis.fetch,[a,b]=data.targets,scene=sceneFor(placement(a));let release
 try{globalThis.fetch=async input=>String(input).split('?')[0]===a.baseAssetPath?new Promise(resolve=>release=()=>resolve(new Response(bytes(a.baseAssetPath)))):mockFetch(input)
  const old=scene.loadAsset(url(a));scene.plan.placements=[placement(b)];await scene.loadAsset(url(b));const current=scene.getJ5GeometryBinding('board');assert.equal(current.boardId,b.boardId);release();await old;assert.equal(scene.getJ5GeometryBinding('board').geometry,current.geometry)
  scene.plan.placements=[{...placement(b),assetUrl:b.baseAssetPath}];await scene.loadAsset(b.baseAssetPath);assert.equal(Boolean(scene.getJ5GeometryBinding('board')),false);assert.equal(Boolean(scene.assets.get(b.baseAssetPath).sourceGeometry&&geometry.getJ5R21GeometryState(scene.assets.get(b.baseAssetPath).sourceGeometry)),false)
 }finally{globalThis.fetch=saved}
})
for(const t of data.targets)test(t.boardId+' AssemblyScene ray transforms real copper faces and rejects bore/other instances/plugs/wires',async()=>{
 const saved=globalThis.fetch
 try{globalThis.fetch=mockFetch;for(const rotation of [0,90,180,270]){const p=placement(t,rotation),scene=sceneFor(p);await scene.loadAsset(url(t));assert.equal(typeof scene.pickJ5Contact,'function')
  for(const c of t.contacts)for(const [face,side]of [['top',1],['bottom',-1]]){const point=layout.localToWorld(p,c.viewSurfaceContactPointsMm[face]).map(v=>v/1000),origin=[point[0],point[1]+side*.03,point[2]],direction=[0,-side,0];scene.ray=()=>({origin,direction});const found=scene.pickJ5Contact(100,100);assert.ok(found,c.id+'/'+face+'/'+rotation);assert.equal(found.partId,'board');assert.equal(found.pinId,c.id);assert.equal(found.face,face);assert.equal(found.binding.assetUrl,url(t));assert.ok(found.pointMm.every((v,i)=>Math.abs(v-point[i]*1000)<.00001))
   const at=point.map((v,i)=>i===1?v+side*.004:v),batch={nodeName:'occluder',positions:new Float32Array([at[0]-.002,at[1],at[2]-.002,at[0]+.002,at[1],at[2]-.002,at[0],at[1],at[2]+.002]),indices:new Uint32Array([0,1,2])},blocker={batches:[batch]},identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
   scene.plugs=[blocker];assert.equal(scene.pickJ5Contact(100,100),null,'a rendered plug blocks the contact');scene.plugs=[]
   scene.wireMeshes=[{positions:batch.positions,indices:batch.indices}];assert.equal(scene.pickJ5Contact(100,100),null,'a rendered wire blocks the contact');scene.wireMeshes=[]
   scene.instances.push({placement:{partId:'breadboard'},model:identity,asset:blocker});assert.equal(scene.pickJ5Contact(100,100),null,'other rendered part blocks the contact');scene.instances.pop()
  }
  const bore=layout.localToWorld(p,t.contacts[0].logicalAnchorMm).map(v=>v/1000);scene.ray=()=>({origin:[bore[0],bore[1]+.03,bore[2]],direction:[0,-1,0]});assert.equal(scene.pickJ5Contact(100,100),null)
 }}finally{globalThis.fetch=saved}
})

test('wire plan resolves opposite faces per wire without publishing logical-centre pin markers or mutating drafts',async()=>{
 const c=await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts'),{withBoardPinProfile,getBenchBoardProfile}=await server.ssrLoadModule('/src/lib/boardCircuitPins.ts'),{freestylePresentation,freestylePinAnchor}=await server.ssrLoadModule('/src/lib/freestyle/freestylePresentation.ts'),{freestyleAssembly}=await server.ssrLoadModule('/src/lib/freestyle/freestyleAssembly.ts')
 for(const t of data.targets){const w=c.workspaceWithFreestyleBoard(c.blankFreestyleWorkspace(),t.boardId);w.doc=withBoardPinProfile(w.doc,t.boardId,freestylePresentation(t.boardId,w.pinMap,w.doc).pinAnchors,scope);const p=w.doc.parts.find(p=>p.type==='board'),other=getBenchBoardProfile(t.boardId,p.boardProfile).pins.find(p=>p.id!==t.contacts[0].id&&p.id!==t.contacts[1].id).id
  const endpoint=id=>({kind:'pin',partId:p.id,pinId:id});w.doc.wires=[{id:'top',from:endpoint(t.contacts[0].id),to:endpoint(t.contacts[1].id)},{id:'bottom',from:endpoint(t.contacts[0].id),to:endpoint(other)}];const faces={version:1,byWireId:{bottom:{from:'bottom'}}},raw=JSON.stringify(w),plan=freestyleAssembly(w.doc,t.boardId,w.pinMap,{wireContactFaces:faces}),board=plan.placements.find(x=>x.type==='board')
  assert.ok(plan.wireEnds.top&&plan.wireEnds.bottom,'surface wire ends must resolve');assert.deepEqual(plan.wireEnds.top[0],layout.localToWorld(board,t.contacts[0].viewSurfaceContactPointsMm.top));assert.deepEqual(plan.wireEnds.bottom[0],layout.localToWorld(board,t.contacts[0].viewSurfaceContactPointsMm.bottom));assert.notDeepEqual(plan.wireEnds.top[0],plan.wireEnds.bottom[0]);assert.equal(plan.pinPoints[p.id+':'+t.contacts[0].id],undefined);assert.equal(freestylePinAnchor(freestylePresentation(t.boardId,w.pinMap,w.doc),w.pinMap,t.contacts[0].id),undefined)
  assert.deepEqual(plan.solderContactEnds,{top:['top','top'],bottom:['bottom',null]});assert.equal(JSON.stringify(w),raw)
  const invalid=freestyleAssembly(w.doc,t.boardId,w.pinMap,{wireContactFaces:{version:2,byWireId:{}}});assert.equal(Object.keys(invalid.wireEnds).length,0);assert.equal(invalid.diagnostics.length,2);assert.equal(JSON.stringify(w),raw)
 }
})

test('surface resolver rejects a valid foreign board profile instead of moving its contacts onto a different rendered model',async()=>{
 const c=await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts'),{withBoardPinProfile}=await server.ssrLoadModule('/src/lib/boardCircuitPins.ts'),{freestylePresentation}=await server.ssrLoadModule('/src/lib/freestyle/freestylePresentation.ts'),{freestyleAssembly}=await server.ssrLoadModule('/src/lib/freestyle/freestyleAssembly.ts');for(const index of [0,1]){const board=data.targets[index].boardId,foreign=data.targets[1-index].boardId,w=c.workspaceWithFreestyleBoard(c.blankFreestyleWorkspace(),board);w.doc=withBoardPinProfile(w.doc,board,freestylePresentation(board,w.pinMap,w.doc).pinAnchors,scope);const p=w.doc.parts.find(p=>p.type==='board');w.doc.wires=[{id:'wrong-model',from:{kind:'pin',partId:p.id,pinId:'aux-j5-1'},to:{kind:'pin',partId:p.id,pinId:'aux-j5-2'}}];const raw=JSON.stringify(w),plan=freestyleAssembly(w.doc,foreign,w.pinMap,{wireContactFaces:undefined});assert.equal(Boolean(plan.wireEnds['wrong-model']),false);assert.equal(plan.diagnostics[0]?.code,'UNRESOLVED_ENDPOINT');assert.equal(JSON.stringify(w),raw)}
})

test('renderer refuses unverified solder wires, omits invented housings and leaves the lower contact away from the PCB',async()=>{
 const c=await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts'),pins=await server.ssrLoadModule('/src/lib/boardCircuitPins.ts'),{freestylePresentation}=await server.ssrLoadModule('/src/lib/freestyle/freestylePresentation.ts'),{freestyleAssembly}=await server.ssrLoadModule('/src/lib/freestyle/freestyleAssembly.ts'),saved=globalThis.fetch
 try{globalThis.fetch=mockFetch;for(const t of data.targets){const w=c.workspaceWithFreestyleBoard(c.blankFreestyleWorkspace(),t.boardId);w.doc=pins.withBoardPinProfile(w.doc,t.boardId,freestylePresentation(t.boardId,w.pinMap,w.doc).pinAnchors,scope);const part=w.doc.parts.find(p=>p.type==='board');w.doc.wires=[{id:'solder',from:{kind:'pin',partId:part.id,pinId:'aux-j5-1'},to:{kind:'pin',partId:part.id,pinId:'aux-j5-2'}}];const plan=freestyleAssembly(w.doc,t.boardId,w.pinMap,{wireContactFaces:{version:1,byWireId:{solder:{from:'bottom',to:'top'}}}}),board=plan.placements.find(p=>p.type==='board');board.assetUrl=url(t);const scene=sceneFor(board);scene.plan=plan;scene.rebuildWires=AssemblyScene.prototype.rebuildWires
  scene.rebuildWires(plan);assert.equal(scene.wireMeshes.length,0,'do not draw a source-unverified solder wire');assert.equal(scene.plugs.length,0,'do not manufacture Dupont housings for a solder contact')
  await scene.loadAsset(url(t));assert.equal(scene.wireMeshes.length,1);assert.equal(scene.plugs.length,0);assert.deepEqual(scene.lastStatus.j5WireIssues,{})
  const mesh=scene.wireMeshes[0],ring=(at)=>[0,1,2].map(axis=>Array.from({length:6},(_,i)=>mesh.positions[(at*6+i)*3+axis]).reduce((a,b)=>a+b)/6),a=plan.wireEnds.solder[0].map(v=>v/1000),b=plan.wireEnds.solder[1].map(v=>v/1000),last=mesh.positions.length/18-1
  for(let axis=0;axis<3;axis++){assert.ok(Math.abs(ring(0)[axis]-a[axis])<1e-7);assert.ok(Math.abs(ring(last)[axis]-b[axis])<1e-7)}assert.ok(ring(1)[1]<a[1],'bottom lead must leave downwards');assert.ok(ring(last-1)[1]>b[1],'top lead must arrive from above')
  const bad={...plan,wireEnds:{solder:[plan.wireEnds.solder[0].map((v,i)=>i===0?v+.3:v),plan.wireEnds.solder[1]]}};scene.plan=bad;scene.rebuildWires(bad);assert.equal(scene.wireMeshes.length,0,'reject a different surface point rather than silently moving the contact')
 }}finally{globalThis.fetch=saved}
})

async function solderFixture(t){
 const c=await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts'),pins=await server.ssrLoadModule('/src/lib/boardCircuitPins.ts'),{freestylePresentation}=await server.ssrLoadModule('/src/lib/freestyle/freestylePresentation.ts'),{freestyleAssembly}=await server.ssrLoadModule('/src/lib/freestyle/freestyleAssembly.ts'),w=c.workspaceWithFreestyleBoard(c.blankFreestyleWorkspace(),t.boardId);w.doc=pins.withBoardPinProfile(w.doc,t.boardId,freestylePresentation(t.boardId,w.pinMap,w.doc).pinAnchors,scope);const p=w.doc.parts.find(p=>p.type==='board');w.doc.wires=[{id:'solder',from:{kind:'pin',partId:p.id,pinId:'aux-j5-1'},to:{kind:'pin',partId:p.id,pinId:'aux-j5-2'}}];const plan=freestyleAssembly(w.doc,t.boardId,w.pinMap,{wireContactFaces:{version:1,byWireId:{solder:{from:'bottom',to:'top'}}}}),board=plan.placements.find(p=>p.type==='board');board.assetUrl=url(t);const scene=sceneFor(board);scene.plan=plan;scene.rebuildWires=AssemblyScene.prototype.rebuildWires;await scene.loadAsset(url(t));return{scene,plan}
}
test('missing or partial solder face metadata never demotes stable J5 evidence to a legacy jumper',async()=>{
 const saved=globalThis.fetch;try{globalThis.fetch=mockFetch;const{scene,plan}=await solderFixture(data.targets[0]);for(const faces of [undefined,{}, {solder:[null,'top']},{solder:['bottom',null]}]){const changed={...plan,solderContactEnds:faces};scene.plan=changed;scene.rebuildWires(changed);assert.equal(scene.wireMeshes.length,0,'missing face is not a legacy wire');assert.equal(scene.plugs.length,0,'missing face cannot acquire a Dupont housing')}}finally{globalThis.fetch=saved}
})
test('proof revocation prunes cached solder geometry immediately without a subsequent update',async()=>{
 const saved=globalThis.fetch;try{globalThis.fetch=mockFetch;const{scene}=await solderFixture(data.targets[1]);assert.equal(scene.wireMeshes.length,1);scene.revokeJ5Geometry();assert.equal(scene.wireMeshes.length,0,'revoke must stop rendering cached solder wire');assert.ok(scene.lastStatus.j5WireIssues.solder);assert.equal(Boolean(scene.getJ5GeometryBinding('board')),false)}finally{globalThis.fetch=saved}
})


test('Blue Pill legacy source exemption cannot erase attempted R21 query discriminants',()=>{
 for(const query of ['', '?v=documented-cache-key', '?mmJ5Revision=future', '?%6DmJ5Board=foreign', '?v=x&mmJ5Unknown=1']){
  const board={...placement(data.targets[0]),assetUrl:'/models/stm32-blue-pill-f103.glb'+query},scene=sceneFor(board),plan={...scene.plan,wireEnds:{reference:[[0,1,0],[10,1,5]]},wireEvidence:{reference:{from:{kind:'pin',sourceKey:'board:aux-j5-1'},to:{kind:'hole',sourceKey:'bb1:1a'}}}}
  scene.plan=plan;scene.rebuildWires=AssemblyScene.prototype.rebuildWires;scene.rebuildWires(plan)
  const attempted=query.includes('J5')
  assert.equal(scene.wireMeshes.length,attempted?0:1,query+' cannot demote attempted R21 to a legacy wire')
  assert.equal(scene.plugs.length,attempted?0:2,query+' must not invent a housing for refused R21')
  if(attempted)assert.ok(scene.j5WireIssues.reference)
 }
})
