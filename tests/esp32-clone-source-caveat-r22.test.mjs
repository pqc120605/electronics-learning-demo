import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {before,after,test} from 'node:test'
import {createServer} from 'vite'
import {readEsp32CloneSourceEvidenceR22} from '../scripts/esp32CloneSourceGateR22.mjs'
let server,original
before(async()=>{
 server=await createServer({configFile:'vite.config.ts',envDir:false,logLevel:'silent',server:{middlewareMode:true,hmr:false}})
 const {esp32DevkitModel}=await server.ssrLoadModule('/src/data/esp32DevkitModel.ts'),{withEsp32IndividualInspectionR19}=await server.ssrLoadModule('/src/lib/esp32IndividualInspectionR19.ts')
 original=await withEsp32IndividualInspectionR19(esp32DevkitModel)
})
after(async()=>{await server?.close()})
const file='docs/software/2026-12-01-esp32-clone-power-source-caveat-r22-proposal.json',proposal=JSON.parse(readFileSync(file)),sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
async function adapter(){assert.ok(existsSync('src/lib/esp32CloneSourceCaveatR22.ts'),'approved exact-clone caveat is missing');return server.ssrLoadModule('/src/lib/esp32CloneSourceCaveatR22.ts')}
test('approved configuration and every original CAD/GLB/R19 source remain exact',()=>{
 assert.equal(sha(file),'df5e06417117b1966895d917dfb6d07f411ea1bee1f5d0d5190f194f50031873')
 for(const f of proposal.evidence)assert.equal(createHash('sha256').update(readEsp32CloneSourceEvidenceR22(f.path)).digest('hex'),f.sha256,f.path)
 assert.equal(sha('src/data/esp32DevkitModel.ts'),'761cb91693640589d585462c86745b359350a96036b75a3a6ca6aa9d4f3dc86e')
})
test('only exact five feature descriptions/notes and board evidence change; source-pad provenance and all physical/electrical data stay identical',async()=>{
 const {withEsp32CloneSourceCaveatR22,getEsp32CloneCaveatR22}=await adapter(),before=JSON.stringify(original),out=withEsp32CloneSourceCaveatR22(original)
 assert.equal(JSON.stringify(original),before)
 for(const key of Object.keys(original).filter(k=>!['features','pinoutEvidence'].includes(k)))assert.equal(out[key],original[key],key)
 assert.ok(out.pinoutEvidence.summary.startsWith(original.pinoutEvidence.summary));assert.ok(out.pinoutEvidence.summary.includes(proposal.implementation.boardEvidence.appendSummary))
 assert.equal(out.pinoutEvidence.sourceUrl,original.pinoutEvidence.sourceUrl,'retain original Brij Modi source link')
 for(const feature of original.features){const delta=proposal.implementation.featureUpdates.find(d=>d.id===feature.id),next=out.features.find(f=>f.id===feature.id)
  if(!delta){assert.equal(next,feature,feature.id);continue}
  assert.equal(next.plainDescription,delta.plainDescription??feature.plainDescription)
  assert.ok(next.safetyNote.includes(delta.appendSafetyNote))
  if(delta.appendConnection)assert.ok(next.connection.includes(delta.appendConnection))
  const allowed=new Set(['plainDescription','safetyNote','connection'])
  for(const key of Object.keys(feature).filter(k=>!allowed.has(k)))assert.equal(next[key],feature[key],feature.id+'/'+key)
  assert.equal(getEsp32CloneCaveatR22(next,'esp32-devkit').sourceUrl,proposal.manufacturer.url)
  assert.equal(getEsp32CloneCaveatR22({...next},'esp32-devkit').sourceUrl,proposal.manufacturer.url,'legitimate projection copies retain authenticated metadata')
  assert.equal(getEsp32CloneCaveatR22(structuredClone(next),'esp32-devkit'),undefined,'serialized/forged metadata is not authenticated')
  assert.equal(getEsp32CloneCaveatR22(next,'another-board'),undefined)
 }
 assert.deepEqual(withEsp32CloneSourceCaveatR22(out),out,'idempotent')
})
test('other clones or a mismatched/unvalidated source never receives the exact-clone verdict',async()=>{
 const {withEsp32CloneSourceCaveatR22,getEsp32CloneCaveatR22}=await adapter()
 const other={...original,id:'another-clone'};assert.equal(withEsp32CloneSourceCaveatR22(other),other)
 for(const model of [{...original,assetVersion:'changed'},{...original,assetUrl:'/models/another.glb'},structuredClone(original),{...original,features:original.features.filter(f=>f.id!=='usb-uart')}]){
  const out=withEsp32CloneSourceCaveatR22(model)
  assert.equal(out.features,model.features);assert.match(out.pinoutEvidence.summary,/R22.*chưa đối chiếu/)
  assert.equal(getEsp32CloneCaveatR22(out.features.find(f=>f.id==='usb-uart'),'esp32-devkit'),undefined)
 }
})
test('catalog and existing provenance UI expose the conditional source facts and official source without changing pad table',async()=>{
 const {loadBoardCatalogModel}=await server.ssrLoadModule('/src/lib/boardCatalogModels.ts'),model=await loadBoardCatalogModel('esp32-devkit')
 const feature=model.features.find(f=>f.id==='usb-uart');assert.match(feature.safetyNote,/Nếu \/5v được cấp 5 V/)
 const {BoardCadPadTable}=await server.ssrLoadModule('/src/components/board/BoardCadPadTable.tsx'),{createElement}=await import('react'),{renderToStaticMarkup}=await import('react-dom/server')
 const html=renderToStaticMarkup(createElement(BoardCadPadTable,{boardId:'esp32-devkit',feature}))
 assert.ok(html.includes('href="'+proposal.manufacturer.url+'"'));assert.ok(html.includes('data-cad-pad-lookup-r19="usb-uart"'));assert.ok(html.includes('VDD'))
})
test('source README is append-only and carries the exact conditional caveat plus limits',()=>{
 const before=readFileSync('docs/software/evidence/2026-12-01-clone-readme-r19-original.md'),after=readFileSync('assets/boards/esp32-devkit-v1-30pin/README.md')
 assert.deepEqual(after.subarray(0,before.length),before)
 const append=after.subarray(before.length).toString('utf8')
 for(const text of ['U3.6','VDD','U3.7','REGIN','U3.8','VBUS','/5v','4.2','3.0','3.6','If','Brij Modi',proposal.manufacturer.url])assert.ok(append.includes(text),text)
})
