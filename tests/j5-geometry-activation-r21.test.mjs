import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {before,after,test} from 'node:test'
import {createServer} from 'vite'
const data=JSON.parse(fs.readFileSync('src/data/j5MeasurementContactsR21.json')),array=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),bytes=p=>array(fs.readFileSync('public'+p)),sha=b=>createHash('sha256').update(b).digest('hex')
let server,m,parse,scope
before(async()=>{server=await createServer({configFile:false,envDir:false,logLevel:'silent',server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]}});m=await server.ssrLoadModule('/src/lib/j5GeometryR21.ts');({parseBoardGlb:parse}=await server.ssrLoadModule('/src/components/board/glbParser.ts'));({j5R21Scope:scope}=await server.ssrLoadModule('/src/lib/j5MeasurementContactsR21.ts'))})
after(async()=>server?.close())
test('only exact scoped asset requests gain isolated board/source/revision/hash/patch cache identities',()=>{
 for(const target of data.targets){const source=target.baseAssetPath+'?v=original#pcb',url=m.j5R21AssetUrl(source,target.boardId,scope),request=m.getJ5R21GeometryRequest(url)
  assert.notEqual(url,source);assert.equal(m.j5R21AssetUrl(source,target.boardId,{}),source);assert.equal(m.getJ5R21GeometryRequest(source),undefined)
  assert.equal(request.boardId,target.boardId);assert.equal(request.baseSha256,target.baseSha256);assert.equal(request.patchSha256,target.patchSha256)
  assert.equal(new URL(url,'http://local.invalid').searchParams.get('v'),'original')
  assert.equal(m.j5R21AssetUrl(url,target.boardId,scope),url)
  for(const [key,value]of [['mmJ5Board','foreign'],['mmJ5Source','0'.repeat(64)],['mmJ5Revision','future'],['mmJ5Sha256','0'.repeat(64)],['mmJ5Patch','0'.repeat(64)]]){const bad=new URL(url,'http://local.invalid');bad.searchParams.set(key,value);assert.throws(()=>m.getJ5R21GeometryRequest(bad.pathname+bad.search+bad.hash),/J5/);assert.throws(()=>m.j5R21AssetUrl(bad.pathname+bad.search+bad.hash,target.boardId,scope),/J5/)}
  assert.throws(()=>m.j5R21AssetUrl(source,target.boardId,{...scope,measurementContactsRevision:'future'}),/J5/)
  assert.throws(()=>m.j5R21AssetUrl(data.targets.find(t=>t.boardId!==target.boardId).baseAssetPath,target.boardId,scope),/J5/)
 }
})
test('incomplete, duplicate and absolute foreign asset requests cannot coerce latest or legacy',()=>{
 for(const url of ['/models/a.glb?mmJ5Board=foreign',data.targets[0].baseAssetPath+'?mmJ5Board='+data.targets[0].boardId])assert.throws(()=>m.getJ5R21GeometryRequest(url),/J5/)
 const url=m.j5R21AssetUrl(data.targets[0].baseAssetPath,data.targets[0].boardId,scope)
 assert.throws(()=>m.getJ5R21GeometryRequest(url+'&mmJ5Board='+data.targets[0].boardId),/J5/)
 assert.throws(()=>m.getJ5R21GeometryRequest('https://other.invalid'+url),/J5/)
})
test('WHATWG slash/backslash and control-character authority normalization cannot escape the source origin',()=>{
 const t=data.targets[0],url=m.j5R21AssetUrl(t.baseAssetPath,t.boardId,scope)
 for(const prefix of ['/'+String.fromCharCode(92)+'external.invalid','/'+String.fromCharCode(10)+'/external.invalid','/'+String.fromCharCode(9)+'/external.invalid']){
  const escaped=prefix+url;assert.equal(new URL(escaped,'https://mach-mo.invalid').origin,'https://external.invalid');assert.throws(()=>m.getJ5R21GeometryRequest(escaped),/J5/);assert.throws(()=>m.j5R21AssetUrl(escaped,t.boardId,scope),/J5/)
 }
})
for(const target of data.targets)test(target.boardId+' replaces exactly both PCB primitives and preserves every other source buffer/material/bounds',async()=>{
 const source=bytes(target.baseAssetPath),patch=bytes(target.patchAssetPath),before=sha(Buffer.from(source)),base=parse(source),replacement=parse(patch),result=await m.composeJ5R21Geometry(source,patch,target.boardId),state=m.getJ5R21GeometryState(result)
 assert.equal(state.state,'ready');assert.equal(state.boardId,target.boardId);assert.equal(state.baseSha256,target.baseSha256);assert.equal(state.patchSha256,target.patchSha256);assert.ok(Object.isFrozen(state))
 assert.equal(result.batches.length,base.batches.length+4);assert.equal(result.batches.filter(b=>b.nodeName==='PCB').length,2)
 for(const name of ['positions','normals','indices'])assert.deepEqual(result.batches.filter(b=>b.nodeName!=='PCB'&&!b.nodeName.startsWith('R21_J5_')).map(b=>sha(Buffer.from(b[name].buffer,b[name].byteOffset,b[name].byteLength))),base.batches.filter(b=>b.nodeName!=='PCB').map(b=>sha(Buffer.from(b[name].buffer,b[name].byteOffset,b[name].byteLength))))
 assert.deepEqual(result.batches.filter(b=>b.nodeName!=='PCB'&&!b.nodeName.startsWith('R21_J5_')).map(({nodeName,materialIndex,color,metallic,roughness})=>({nodeName,materialIndex,color,metallic,roughness})),base.batches.filter(b=>b.nodeName!=='PCB').map(({nodeName,materialIndex,color,metallic,roughness})=>({nodeName,materialIndex,color,metallic,roughness})))
 assert.deepEqual(result.nodeBounds.filter(n=>n.nodeName!=='PCB'&&!n.nodeName.startsWith('R21_J5_')),base.nodeBounds.filter(n=>n.nodeName!=='PCB'))
 assert.deepEqual(result.batches.filter(b=>b.nodeName==='PCB').map(b=>b.color),base.batches.filter(b=>b.nodeName==='PCB').map(b=>b.color))
 assert.deepEqual(result.batches.filter(b=>b.nodeName.startsWith('R21_J5_')),replacement.batches.filter(b=>b.nodeName.startsWith('R21_J5_')))
 assert.equal(sha(Buffer.from(source)),before);assert.equal(m.getJ5R21GeometryState({...result}),undefined)
 assert.equal(m.getJ5R21GeometryState({...base,j5ContactGeometry:state}),undefined)
})
test('mutated, missing, cross-board source/patch bytes and cancelled work fail closed',async()=>{
 const target=data.targets[0],source=bytes(target.baseAssetPath),patch=bytes(target.patchAssetPath)
 for(const [a,b,id]of [[source.slice(0,-1),patch,target.boardId],[source,patch.slice(0,-1),target.boardId],[source,bytes(data.targets[1].patchAssetPath),target.boardId],[source,patch,'other']])await assert.rejects(()=>m.composeJ5R21Geometry(a,b,id),/J5|SHA/)
 const abort=new AbortController();abort.abort();await assert.rejects(()=>m.composeJ5R21Geometry(source,patch,target.boardId,abort.signal),/abort/i)
})
test('verification snapshots input bytes before awaiting so a caller cannot swap geometry after hashing',async()=>{
 const t=data.targets[0],source=bytes(t.baseAssetPath),patch=bytes(t.patchAssetPath),pending=m.composeJ5R21Geometry(source,patch,t.boardId)
 new Uint8Array(source)[0]^=1;new Uint8Array(patch)[0]^=1
 assert.equal(m.getJ5R21GeometryState(await pending).state,'ready')
})
test('loader retains verified original geometry with an unavailable J5 diagnostic if patch fetch fails',async()=>{
 const {loadBoardGeometry}=await server.ssrLoadModule('/src/components/board/loadBoardGeometry.ts'),target=data.targets[0],source=bytes(target.baseAssetPath),url=m.j5R21AssetUrl(target.baseAssetPath,target.boardId,scope),oldFetch=globalThis.fetch,requests=[]
 try{globalThis.fetch=async input=>{const path=String(input);requests.push(path);return path.includes('/j5-contacts-r21/')?new Response('missing',{status:404}):new Response(source)}
  const result=await loadBoardGeometry(url),state=m.getJ5R21GeometryState(result)
  assert.equal(state.state,'unavailable');assert.match(state.issue,/J5/);assert.deepEqual(result,parse(source));assert.equal(requests.length,2)
  requests.length=0;const legacy=await loadBoardGeometry(target.baseAssetPath);assert.equal(m.getJ5R21GeometryState(legacy),undefined);assert.ok(!requests.some(x=>x.includes('/j5-contacts-r21/')))
 }finally{globalThis.fetch=oldFetch}
})
test('loader verifies exact replacement hashes for current scope and never exposes it after abort/corruption',async()=>{
 const {loadBoardGeometry}=await server.ssrLoadModule('/src/components/board/loadBoardGeometry.ts'),target=data.targets[1],source=bytes(target.baseAssetPath),patch=bytes(target.patchAssetPath),url=m.j5R21AssetUrl(target.baseAssetPath,target.boardId,scope),oldFetch=globalThis.fetch
 try{globalThis.fetch=async input=>new Response(String(input).includes('/j5-contacts-r21/')?patch:source);assert.equal(m.getJ5R21GeometryState(await loadBoardGeometry(url)).state,'ready')
  globalThis.fetch=async input=>new Response(String(input).includes('/j5-contacts-r21/')?patch.slice(0,-1):source);assert.equal(m.getJ5R21GeometryState(await loadBoardGeometry(url)).state,'unavailable')
  globalThis.fetch=async()=>new Response(source.slice(0,-1));await assert.rejects(()=>loadBoardGeometry(url),/SHA|J5/)
  const abort=new AbortController();abort.abort();await assert.rejects(()=>loadBoardGeometry(url,abort.signal),/abort/i)
 }finally{globalThis.fetch=oldFetch}
})
