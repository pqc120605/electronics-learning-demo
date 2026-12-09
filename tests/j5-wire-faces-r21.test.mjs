import assert from 'node:assert/strict'
import {test,before,after} from 'node:test'
import {createServer} from 'vite'
let server,m,scope
before(async()=>{server=await createServer({configFile:false,envDir:false,logLevel:'silent',server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]}});m=await server.ssrLoadModule('/src/lib/freestyle/j5WireContactFaces.ts');({j5R21Scope:scope}=await server.ssrLoadModule('/src/lib/j5MeasurementContactsR21.ts'))})
after(async()=>server?.close())
const pin=(partId,pinId)=>({kind:'pin',partId,pinId}),hole={kind:'hole',holeId:'bb1:1a'}
const wire=(id='w',from=pin('board','aux-j5-1'),to=hole)=>({id,from,to})
const doc=(wires=[wire()],boardId='esp32-c6-devkitc-1',s=scope)=>({parts:[{id:'board',type:'board',boardProfile:{boardId,...s}}],wires})
const faces=byWireId=>({version:1,byWireId})

test('surface resolver uses the wire end face, returns a copy and never falls back to a drill centre',()=>{
 assert.equal(typeof m.j5WireSurfacePoint,'function')
 const d=doc([wire('top'),wire('bottom')]),value=faces({bottom:{from:'bottom'}})
 const top=m.j5WireSurfacePoint(d,value,'top','from'),bottom=m.j5WireSurfacePoint(d,value,'bottom','from')
 assert.equal(top.face,'top');assert.equal(bottom.face,'bottom');assert.ok(top.pointMm[1]>bottom.pointMm[1]);assert.deepEqual([top.pointMm[0],top.pointMm[2]],[bottom.pointMm[0],bottom.pointMm[2]])
 const previous=[...top.pointMm];top.pointMm[0]=999;assert.deepEqual(m.j5WireSurfacePoint(d,value,'top','from').pointMm,previous)
 assert.equal(m.j5WireSurfacePoint(d,faces({top:{from:'side'}}),'top','from'),undefined)
 assert.equal(m.j5WireSurfacePoint(doc(undefined,undefined,{}),undefined,'w','from'),undefined)
 assert.equal(m.j5WireSurfacePoint(d,value,'top','to'),undefined)
})
test('missing metadata stays absent; exact per-end faces validate for both approved variants',()=>{
 assert.deepEqual(m.readJ5WireContactFaces(undefined,doc()),{ok:true})
 for(const board of ['esp32-c6-devkitc-1','esp32-h2-devkitm-1']){const value=faces({w:{from:'bottom'}});assert.deepEqual(m.readJ5WireContactFaces(value,doc(undefined,board)),{ok:true,value})}
})
test('wrong scope, pin, part, wire, end and foreign board cannot acquire face hints',()=>{
 const value=faces({w:{from:'top'}})
 for(const d of [doc(undefined,undefined,{}),doc(undefined,'other'),doc([wire('w',pin('board','aux-j5-3'))]),doc([wire('w',pin('other','aux-j5-1'))]),doc([wire('other')]),doc([wire('w',hole)])])assert.equal(m.readJ5WireContactFaces(value,d).ok,false)
 assert.equal(m.readJ5WireContactFaces(faces({w:{to:'top'}}),doc()).ok,false)
})
test('malformed maps, inherited values, extra fields and future versions reject without changing input',()=>{
 const bad=[null,[],{version:2,byWireId:{}},{version:1,byWireId:[]},faces(Object.create({w:{from:'top'}})),faces({w:{from:'side'}}),faces({w:{from:'top',extra:true}}),faces({w:{}}),{...faces({}),extra:true},JSON.parse('{"version":1,"byWireId":{"__proto__":{"from":"top"}}}')]
 for(const value of bad){const before=JSON.stringify(value);assert.equal(m.readJ5WireContactFaces(value,doc()).ok,false);assert.equal(JSON.stringify(value),before)}
 const accessor={version:1,get byWireId(){throw Error('must not invoke accessors')}};assert.equal(m.readJ5WireContactFaces(accessor,doc()).ok,false)
})
test('maps are bounded to 500 existing wires and duplicate wire IDs fail closed',()=>{
 const wires=Array.from({length:500},(_,i)=>wire('w'+i)),map=Object.fromEntries(wires.map(w=>[w.id,{from:'top'}]));assert.equal(m.readJ5WireContactFaces(faces(map),doc(wires)).ok,true)
 wires.push(wire('w500'));map.w500={from:'top'};assert.equal(m.readJ5WireContactFaces(faces(map),doc(wires)).ok,false)
 assert.equal(m.readJ5WireContactFaces(faces({w:{from:'top'}}),doc([wire(),wire()])).ok,false)
})
test('default top requires a valid scoped J5 endpoint; explicit opposite faces share electrical identity',()=>{
 const d=doc([wire('a'),wire('b')]),value=faces({a:{from:'bottom'},b:{from:'top'}})
 assert.equal(m.j5WireContactFace(d,value,'a','from'),'bottom');assert.equal(m.j5WireContactFace(d,value,'b','from'),'top');assert.equal(m.j5WireContactFace(d,undefined,'a','from'),'top')
 assert.equal(m.j5WireContactFace(d,undefined,'a','to'),undefined);assert.equal(m.j5WireContactFace(doc(undefined,undefined,{}),undefined,'w','from'),undefined)
 assert.equal(m.j5WireContactFace(d,faces({a:{from:'invalid'}}),'a','from'),undefined)
})
test('reversal swaps faces; reconnect clears only changed end; deletion prunes only that wire',()=>{
 const a=wire('a',pin('board','aux-j5-1'),pin('board','aux-j5-2')),b=wire('b'),before=doc([a,b]),value=faces({a:{from:'bottom',to:'top'},b:{from:'bottom'}})
 const reversed=doc([{...a,from:a.to,to:a.from},b]);assert.deepEqual(m.reconcileJ5WireContactFaces(value,before,reversed),faces({a:{from:'top',to:'bottom'},b:{from:'bottom'}}))
 const reconnected=doc([{...a,to:hole},b]);assert.deepEqual(m.reconcileJ5WireContactFaces(value,before,reconnected),faces({a:{from:'bottom'},b:{from:'bottom'}}))
 assert.deepEqual(m.reconcileJ5WireContactFaces(value,before,doc([b])),faces({b:{from:'bottom'}}))
 assert.deepEqual(m.reconcileJ5WireContactFaces(value,before,doc([{...a,role:'power'},b])),value)
 assert.equal(m.reconcileJ5WireContactFaces(value,before,doc([a,b],'esp32-h2-devkitm-1')),undefined)
 assert.throws(()=>m.reconcileJ5WireContactFaces(faces({a:{from:'bad'}}),before,reversed),/J5/)
})
test('reversal compares endpoint identity rather than JSON property order',()=>{
 const a=wire('a',pin('board','aux-j5-1'),pin('board','aux-j5-2')),next={id:'a',from:{pinId:'aux-j5-2',partId:'board',kind:'pin'},to:{pinId:'aux-j5-1',kind:'pin',partId:'board'}}
 assert.deepEqual(m.reconcileJ5WireContactFaces(faces({a:{from:'bottom',to:'top'}}),doc([a]),doc([next])),faces({a:{from:'top',to:'bottom'}}))
})
test('non-enumerable metadata cannot be accepted then disappear through JSON export',()=>{
 const raw=faces({w:{from:'top'}});Object.defineProperty(raw,'future',{value:2,enumerable:false});assert.equal(m.readJ5WireContactFaces(raw,doc()).ok,false)
})


test('explicit contact choices update one wire end atomically and preserve the other face',()=>{
 const old=doc([wire()]),raw=faces({w:{from:'bottom'}}),next=doc([wire('w',pin('board','aux-j5-1'),pin('board','aux-j5-2'))]),before=JSON.stringify(raw)
 const value=m.j5FacesForWireEdit(raw,old,next,'w',{to:{endpoint:pin('board','aux-j5-2'),face:'top'}})
 assert.deepEqual(value,faces({w:{from:'bottom',to:'top'}}));assert.equal(JSON.stringify(raw),before)
 const copy=m.j5FacesForWireEdit(value,next,next,'w',{from:{endpoint:pin('board','aux-j5-1'),face:'top'}});assert.deepEqual(copy,faces({w:{from:'top',to:'top'}}))
 assert.throws(()=>m.j5FacesForWireEdit(raw,old,next,'w',{to:{endpoint:pin('board','aux-j5-1'),face:'bottom'}}),/J5/)
 assert.throws(()=>m.j5FacesForWireEdit(raw,old,next,'w',{to:{endpoint:pin('board','aux-j5-2'),face:'side'}}),/J5/)
 assert.throws(()=>m.j5FacesForWireEdit(raw,old,next,'missing',{to:{endpoint:pin('board','aux-j5-2'),face:'top'}}),/J5/)
 assert.throws(()=>m.j5FacesForWireEdit(faces({w:{from:'side'}}),old,next,'w',{}),/J5/)
 assert.throws(()=>m.j5FacesForWireEdit(undefined,doc([],undefined,{}),doc([wire()],undefined,{}),'w',{from:{endpoint:pin('board','aux-j5-1'),face:'top'}}),/J5/)
 const normal=doc([wire('normal',pin('board','normal'),hole)]);assert.equal(m.j5FacesForWireEdit(undefined,normal,normal,'normal',{}),undefined)
})
