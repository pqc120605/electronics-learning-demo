import assert from 'node:assert/strict'
import{readFileSync}from'node:fs'
import{createHash}from'node:crypto'
import{before,after,test}from'node:test'
import{createServer}from'vite'
const evidence=JSON.parse(readFileSync('docs/software/2026-11-30-pico-usb-source-group-evidence.json')),sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
let server,load,parse,base
before(async()=>{server=await createServer({configFile:'vite.config.ts',envDir:false,logLevel:'silent',server:{middlewareMode:true}});load=(await server.ssrLoadModule('/src/lib/boardCatalogModels.ts')).loadBoardCatalogModel;parse=(await server.ssrLoadModule('/src/components/board/glbParser.ts')).parseBoardGlb;base=(await server.ssrLoadModule('/src/data/raspberryPiBoardModels.ts')).raspberryPiBoardModels.find(m=>m.id==='raspberry-pi-pico')})
after(async()=>{await server?.close()})
test('five anonymous source nodes are identified as parts of ONE USB product, not five electronic components',async()=>{
 // R16 may add separately selectable C1/C2; this suite verifies the USB identity layer itself.
 const {withPicoR3InspectionIdentity}=await server.ssrLoadModule('/src/lib/picoR3InspectionIdentity.ts')
 const model=withPicoR3InspectionIdentity(base)
 for(const match of evidence.matches){const feature=model.features.find(f=>f.id===match.existingFeatureId);assert.ok(feature);assert.equal(feature.roleEvidence,'source-backed',match.nodeName);assert.equal(feature.designator,'J1');assert.match(feature.name,/690-005-298-486/);assert.match(feature.plainDescription,/cùng một đầu nối USB/i);assert.match(feature.technicalRole,/năm.*một.*đầu nối/i);assert.match(feature.connection,/STEP.*BREP/);assert.match(feature.safetyNote,/vật liệu.*chưa|chưa.*vật liệu/i)}
 const originalGroups=model.features.filter(f=>!f.id.startsWith('pico-r3-passive-'))
 assert.equal(originalGroups.length,16,'original source group count stays stable; approved R15 additions have separate checks')
 assert.equal(originalGroups.filter(f=>f.roleEvidence==='source-backed').length,16)
 assert.deepEqual(originalGroups.map(f=>f.id),base.features.map(f=>f.id))
 assert.deepEqual(model.scenes.map(s=>({...s,hotspots:s.hotspots.filter(h=>!h.featureId.startsWith('pico-r3-passive-'))})),base.scenes);assert.deepEqual(model.hotspots.filter(h=>!h.featureId.startsWith('pico-r3-passive-')),base.hotspots)
 assert.ok(evidence.matches.every(m=>!model.features.find(f=>f.id===m.existingFeatureId).cadFootprint),'no invented USB pin or package binding')
})
test('each source BREP vertex and envelope matches its existing GLB group under the source assembly transform',()=>{
 for(const s of evidence.sources)assert.equal(sha(s.path),s.sha256)
 const step=readFileSync('public/cad/raspberry-pi-pico-r3.step','utf8'),entities=new Map([...step.matchAll(/#(\d+)\s*=\s*([\s\S]*?);/g)].map(m=>[Number(m[1]),m[2]]))
 assert.match(entities.get(evidence.sourceChain.product),/PRODUCT.*PICO_REF_USB.STEP/)
 assert.match(entities.get(evidence.sourceChain.brepRepresentation),/ADVANCED_BREP_SHAPE_REPRESENTATION/)
 assert.equal(evidence.bomJ1.manufacturer,'EDAC');assert.equal(evidence.bomJ1.mpn,'690-005-298-486')
 const bytes=readFileSync('public/models/raspberry-pi-pico.glb'),glb=parse(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)),b=evidence.sourceChain.placedBasis
 for(const match of evidence.matches){
  assert.ok(entities.get(evidence.sourceChain.brepRepresentation).includes('#'+match.sourceSolid))
  assert.match(entities.get(match.sourceSolid),/MANIFOLD_SOLID_BREP/)
  const vertices=glb.batches.filter(batch=>batch.nodeName===match.nodeName).flatMap(batch=>{const rows=[];for(let i=0;i<batch.positions.length;i+=3)rows.push(Array.from(batch.positions.slice(i,i+3),x=>x*1000));return rows})
  assert.ok(vertices.length)
  for(const id of match.sourceVertexPointEntities){const xyz=entities.get(id).match(/\(\s*'[^']*'\s*,\s*\(([^)]+)\)/)[1].split(',').map(Number),p=[0,1,2].map(a=>b.origin[a]+b.x[a]*xyz[0]+b.y[a]*xyz[1]+b.z[a]*xyz[2]);assert.ok(vertices.some(v=>Math.hypot(...p.map((x,a)=>x-v[a]))<.00001),match.nodeName+' source vertex #'+id)}
  const node=glb.nodeBounds.find(n=>n.nodeName===match.nodeName);for(let a=0;a<3;a++){assert.ok(Math.abs(node.min[a]*1000-match.sourcePlacedBoundsMm.min[a])<.00001);assert.ok(Math.abs(node.max[a]*1000-match.sourcePlacedBoundsMm.max[a])<.00001)}
 }
})
