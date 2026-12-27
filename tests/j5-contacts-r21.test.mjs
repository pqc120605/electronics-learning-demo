import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {before,after,test} from 'node:test'
import {createServer} from 'vite'
import { lockedSources } from './support/locked-sources.mjs'
const spec=JSON.parse(fs.readFileSync('docs/software/2026-12-01-c6-h2-j5-solder-contacts-r21-proposal.json')),sha=b=>createHash('sha256').update(b).digest('hex')
let server
before(async()=>{server=await createServer({configFile:false,envDir:false,logLevel:'silent',server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]}})})
after(async()=>server?.close())
test('generated R21 data is an exact approved target projection with source-locked separate patch artifacts',async()=>{
 assert.ok(fs.existsSync('src/data/j5MeasurementContactsR21.json'),'generated approved dataset missing')
 const data=JSON.parse(fs.readFileSync('src/data/j5MeasurementContactsR21.json'))
 assert.equal(data.version,1);assert.equal(data.revision,spec.id);assert.equal(data.approvalSha256,'67dd2fbde5d67e4a81351cc724712caea0981157acec81bf614f6aab57b2c83c');assert.deepEqual(data.geometry,spec.geometry)
 assert.equal(data.targets.length,2)
 for(const target of spec.targets){const actual=data.targets.find(t=>t.boardId===target.boardId),{patchAssetPath,patchSha256,anglesByPin,sourcePcbBuffers,patchBuffers,...projection}=actual
  assert.deepEqual(projection,target);assert.equal(sha(fs.readFileSync('public'+target.baseAssetPath)),target.baseSha256)
  assert.equal(sha(fs.readFileSync('public'+patchAssetPath)),patchSha256);assert.equal(sourcePcbBuffers.length,2);assert.equal(patchBuffers.length,6)
  const {parseBoardGlb}=await server.ssrLoadModule('/src/components/board/glbParser.ts'),bytes=fs.readFileSync('public'+patchAssetPath),parsed=parseBoardGlb(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength))
  assert.deepEqual(parsed.batches.map(b=>({node:b.nodeName,positions:sha(Buffer.from(b.positions.buffer,b.positions.byteOffset,b.positions.byteLength)),normals:sha(Buffer.from(b.normals.buffer,b.normals.byteOffset,b.normals.byteLength)),indices:sha(Buffer.from(b.indices.buffer,b.indices.byteOffset,b.indices.byteLength))})),patchBuffers)
  for(const c of target.contacts)assert.ok(anglesByPin[c.id].length>=68)
 }
 for(const source of lockedSources(data.sources))assert.equal(sha(fs.readFileSync(source.path)),source.sha256)
})
test('scope discriminants distinguish legacy, exact R21, wrong/future/foreign board without promoting aliases',async()=>{
 assert.ok(fs.existsSync('src/lib/j5MeasurementContactsR21.ts'),'R21 scope helper missing')
 const m=await server.ssrLoadModule('/src/lib/j5MeasurementContactsR21.ts')
 for(const target of spec.targets){assert.equal(m.hasJ5R21(target.boardId,{}),false);assert.equal(m.j5ScopeIssue(target.boardId,{}),undefined);assert.equal(m.hasJ5R21(target.boardId,m.j5R21Scope),true);assert.equal(m.j5ScopeIssue(target.boardId,m.j5R21Scope),undefined)
  for(const scope of [{measurementContactsRevision:spec.id},{measurementContactsSha256:m.j5R21Scope.measurementContactsSha256},{...m.j5R21Scope,measurementContactsRevision:'future'},{...m.j5R21Scope,measurementContactsSha256:'0'.repeat(64)},Object.create(m.j5R21Scope)]){assert.equal(m.hasJ5R21(target.boardId,scope),false);assert.ok(m.j5ScopeIssue(target.boardId,scope))}
 }
 assert.equal(m.hasJ5R21('other-board',m.j5R21Scope),false);assert.ok(m.j5ScopeIssue('other-board',m.j5R21Scope))
})
