import assert from'node:assert/strict'
import fs from'node:fs'
import{before,after,test}from'node:test'
import{createServer}from'vite'
const data=JSON.parse(fs.readFileSync('src/data/j5MeasurementContactsR21.json')),bytes=p=>{const b=fs.readFileSync('public'+p);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}
let server,m,c,pins,scope,geometry,faces,proofs=new Map()
before(async()=>{server=await createServer({configFile:false,envDir:false,logLevel:'silent',server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]}});m=await server.ssrLoadModule('/src/lib/freestyle/j5VerifiedWireEditR21.ts');c=await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts');pins=await server.ssrLoadModule('/src/lib/boardCircuitPins.ts');scope=(await server.ssrLoadModule('/src/lib/j5MeasurementContactsR21.ts')).j5R21Scope;geometry=await server.ssrLoadModule('/src/lib/j5GeometryR21.ts');faces=await server.ssrLoadModule('/src/lib/freestyle/j5WireContactFaces.ts');for(const t of data.targets)proofs.set(t.boardId,{partId:'board',boardId:t.boardId,assetUrl:geometry.j5R21AssetUrl(t.baseAssetPath,t.boardId,scope),geometry:await geometry.composeJ5R21Geometry(bytes(t.baseAssetPath),bytes(t.patchAssetPath),t.boardId)})})
after(async()=>server?.close())
const pin=id=>({kind:'pin',partId:'board',pinId:id}),wire=(id='wire',from=pin('aux-j5-1'),to=pin('aux-j5-2'))=>({id,from,to}),hints=(from='bottom',to='top')=>({version:1,byWireId:{wire:{from,to}}})
function workspace(id=data.targets[0].boardId){const w=c.workspaceWithFreestyleBoard(c.blankFreestyleWorkspace(),id);w.doc=pins.withBoardPinProfile(w.doc,id,{},scope);return w}
const next=w=>({...w.doc,wires:[wire()]})
for(const t of data.targets)test(t.boardId+' new physical wire defaults to deny and needs the current authenticated matching source',()=>{
 const w=workspace(t.boardId),d=next(w),f=hints(),original=JSON.stringify(w),after=JSON.stringify(d),raw=JSON.stringify(f)
 assert.match(m.j5VerifiedWireEditIssue(w,d,f),/^J5:/);assert.equal(m.j5VerifiedWireEditIssue(w,d,f,()=>proofs.get(t.boardId)),undefined);assert.equal(m.j5VerifiedWireEditIssue(w,d,undefined,()=>proofs.get(t.boardId)),undefined,'valid absent hints use declared top')
 assert.equal(JSON.stringify(w),original);assert.equal(JSON.stringify(d),after);assert.equal(JSON.stringify(f),raw)
})
test('JSON, spread, unavailable, wrong part/board/source and throwing providers cannot authorize a new connection',async()=>{
 const w=workspace(),d=next(w),t=data.targets[0],p=proofs.get(t.boardId),fallback=await geometry.j5R21OriginalGeometry(bytes(t.baseAssetPath),t.boardId)
 for(const candidate of [{...p,geometry:{...p.geometry}},{...p,geometry:{}},{...p,geometry:fallback},{...p,partId:'other'},{...p,boardId:data.targets[1].boardId},{...p,assetUrl:t.baseAssetPath},proofs.get(data.targets[1].boardId),{...p,assetUrl:p.assetUrl+'&mmJ5Board=x'}])assert.match(m.j5VerifiedWireEditIssue(w,d,hints(),()=>candidate),/^J5:/)
 assert.match(m.j5VerifiedWireEditIssue(w,d,hints(),()=>{throw Error('lost scene')}),/^J5:/)
 let active=true;const provider=()=>active?p:undefined;assert.equal(m.j5VerifiedWireEditIssue(w,d,hints(),provider),undefined);active=false;assert.match(m.j5VerifiedWireEditIssue(w,d,hints(),provider),/^J5:/)
})
test('unchanged electrical endpoints and retained faces permit reverse/delete/bends; reconnect or changed face needs fresh proof',()=>{
 const w=workspace();w.doc=next(w);w.wireContactFaces=hints();const reversed={...w.doc,wires:[{...wire(),from:wire().to,to:wire().from}]},rev=faces.reconcileJ5WireContactFaces(w.wireContactFaces,w.doc,reversed)
 assert.equal(m.j5VerifiedWireEditIssue(w,reversed,rev),undefined);assert.equal(m.j5VerifiedWireEditIssue(w,{...w.doc,wires:[]},undefined),undefined);assert.equal(m.j5VerifiedWireEditIssue(w,{...w.doc,wires:[{...wire(),role:'ground'}]},hints()),undefined)
 const changed={...w.doc,wires:[{...wire(),to:{kind:'hole',holeId:'bb1:2a'}}]},retained=faces.reconcileJ5WireContactFaces(w.wireContactFaces,w.doc,changed);assert.match(m.j5VerifiedWireEditIssue(w,changed,retained),/^J5:/);assert.equal(m.j5VerifiedWireEditIssue(w,changed,retained,()=>proofs.get(w.boardId)),undefined)
 assert.match(m.j5VerifiedWireEditIssue(w,w.doc,hints('top','top')),/^J5:/);assert.equal(m.j5VerifiedWireEditIssue(w,w.doc,hints('top','top'),()=>proofs.get(w.boardId)),undefined)
})
test('invalid face metadata, duplicate IDs, unknown scope and logical aliases cannot bypass the physical contact gate',()=>{
 const w=workspace(),d=next(w),provider=()=>proofs.get(w.boardId)
 assert.match(m.j5VerifiedWireEditIssue(w,d,{version:2,byWireId:{}},provider),/^J5:/);assert.match(m.j5VerifiedWireEditIssue(w,{...d,wires:[wire(),wire()]},hints(),provider),/^J5:/)
 for(const profile of [{...d.parts[0].boardProfile,measurementContactsSha256:'future'},{...d.parts[0].boardProfile,boardId:data.targets[1].boardId}]){const bad={...d,parts:d.parts.map(p=>p.type==='board'?{...p,boardProfile:profile}:p)};assert.match(m.j5VerifiedWireEditIssue(w,bad,undefined,provider),/^J5:/)}
 const aliased={...d,parts:d.parts.map(p=>p.type==='board'?{...p,boardProfile:{...p.boardProfile,aliases:{...p.boardProfile.aliases,ledOut:'aux-j5-1'}}}:p),wires:[wire('alias',pin('ledOut'),{kind:'hole',holeId:'bb1:2a'})]};assert.match(m.j5VerifiedWireEditIssue(w,aliased,undefined,provider),/^J5:/)
})
test('ordinary wires do not consult a source provider and profile property order does not demand new proof',()=>{
 const w=workspace(),ordinary={...w.doc,wires:[wire('normal',{kind:'hole',holeId:'bb1:1a'},{kind:'hole',holeId:'bb1:1b'})]};assert.equal(m.j5VerifiedWireEditIssue(w,ordinary,undefined,()=>{throw Error('must not query')}),undefined)
 w.doc=next(w);w.wireContactFaces=hints();const reordered={...w.doc,parts:w.doc.parts.map(p=>({...p,boardProfile:{...p.boardProfile,aliases:Object.fromEntries(Object.entries(p.boardProfile.aliases).reverse())}}))};assert.equal(m.j5VerifiedWireEditIssue(w,reordered,hints()),undefined)
})

test('changing the board alias mapping under an existing J5 wire also needs current source proof',()=>{
 const w=workspace();w.doc=next(w);w.wireContactFaces=hints();const p=w.doc.parts[0],replacement=pins.getBenchBoardProfile(w.boardId,p.boardProfile).pins.find(pin=>pins.canWireBoardPin(pin)&&(pin.role==='signal'||pin.role==='control')&&!pin.id.startsWith('aux-j5-')&&pin.id!==p.boardProfile.aliases.ledOut).id,d={...w.doc,parts:w.doc.parts.map(part=>part.id===p.id?{...part,boardProfile:{...part.boardProfile,aliases:{...part.boardProfile.aliases,ledOut:replacement}}}:part)}
 assert.equal(pins.boardProfileIssue(d.parts[0].boardProfile),undefined,'alias-remap fixture must use a valid signal pin');assert.match(m.j5VerifiedWireEditIssue(w,d,hints()),/^J5:/);assert.equal(m.j5VerifiedWireEditIssue(w,d,hints(),()=>proofs.get(w.boardId)),undefined)
})
