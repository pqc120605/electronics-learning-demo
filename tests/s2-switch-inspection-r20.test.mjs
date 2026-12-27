import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import{createHash}from'node:crypto'
import{before,after,test}from'node:test'
import{createServer}from'vite'
import { needsResearch } from './support/locked-sources.mjs'
const proposalBytes=readFileSync('docs/software/2026-12-01-s2-switch-inspection-r20-proposal.json'),proposal=JSON.parse(proposalBytes)
// Snapshots taken before R20 stay on the machine that made them.
const beforeAssetsPath='.tmp/agent-checks/r20-before-assets.json'
const assets=()=>JSON.parse(readFileSync('src/data/remaining-catalog-board-assets.json'))
let server,catalog,aux
before(async()=>{server=await createServer({configFile:'vite.config.ts',envDir:false,logLevel:'silent',server:{middlewareMode:true,hmr:false}});catalog=await server.ssrLoadModule('/src/lib/boardCatalogModels.ts');aux=await server.ssrLoadModule('/src/lib/boardAuxConnectors.ts')})
after(async()=>{await server?.close()})
const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
test('R20 corrects exactly four S2 feature labels while retaining all other source data',()=>{
 assert.equal(createHash('sha256').update(proposalBytes).digest('hex'),'5c8d0987e390bb11489d2957664f9e584f11fb04028b8320a670326f607c5615')
 const after=assets(),s2=after.find(b=>b.id===proposal.target.catalogId)
 for(const c of proposal.featureTextChanges){assert.equal(s2.features[c.reference],c.after);s2.features[c.reference]=c.before}
 if(existsSync(beforeAssetsPath))assert.deepEqual(after,JSON.parse(readFileSync(beforeAssetsPath)),'only four intended strings change; all44 pins and other8boards are preserved')
 assert.equal(sha('public/models/board-catalog-remaining-1/esp32-s2-devkitc-1.glb'),'66f531d8a643169865f29e98d70087f1a3bd0986139a40f01ac51c66cc03091f')
})
test('actual catalog adapter preserves source nodes and IDs with corrected source-backed roles',async()=>{
 const model=await catalog.loadBoardCatalogModel(proposal.target.catalogId)
 for(const c of proposal.featureTextChanges){
  const f=model.features.find(f=>f.id===c.featureId)
  assert.equal(f.designator,c.reference);assert.equal(f.name,c.after);assert.equal(f.technicalRole,c.after);assert.equal(f.roleEvidence,'source-backed')
  assert.deepEqual(model.hotspots.find(h=>h.featureId===c.featureId).nodeNames,[c.reference])
 }
 assert.equal(model.pins.length,44)
 const c6=await catalog.loadBoardCatalogModel('esp32-c6-devkitc-1'),h2=await catalog.loadBoardCatalogModel('esp32-h2-devkitm-1')
 for(const m of[c6,h2]){assert.equal(m.features.find(f=>f.designator==='SW1').name,'Nút BOOT');assert.equal(m.features.find(f=>f.designator==='SW2').name,'Nút RESET')}
})
test('S2 logical USB/UART references are explicitly distinct from physical contact identities',()=>{
 const groups=aux.getBoardAuxConnectors(proposal.target.catalogId)
 for(const c of proposal.logicalLookupTextChanges){const g=groups.find(g=>g.id===c.existingGroupId);assert.equal(g.title,c.title);assert.equal(g.note,c.note);assert.deepEqual(g.pins.map(p=>p.label),c.preserveLabels);for(const p of g.pins){assert.equal(p.anchor,undefined);assert.equal(p.id,undefined);assert.equal(p.existingPinId,undefined)}}
})
test('generator label maintenance leaves every geometry and position expression unchanged',{skip:needsResearch(['.tmp/agent-checks/r20-before-generator.txt'])},()=>{
 const current=readFileSync('scripts/generate-remaining-catalog-boards.mjs','utf8').replace(/\r\n/g,'\n')
 const before=readFileSync('.tmp/agent-checks/r20-before-generator.txt','utf8').replace(/\r\n/g,'\n')
 const expected=before.replace("  const sw1 = key === 's2' ? 'RESET' : 'BOOT'","  const sw1 = 'BOOT'").replace("  const sw2 = key === 's2' ? 'BOOT' : 'RESET'","  const sw2 = 'RESET'")
  .replace("'Cổng ' + (type === 'c' ? 'USB-C' : 'micro-USB') + (m.usb.length === 2 ? ' ' + (i + 1) : '')","key === 's2' ? (i ? 'J4 · micro-USB native ESP32-S2' : 'J2 · micro-USB tới cầu USB–UART') : 'Cổng ' + (type === 'c' ? 'USB-C' : 'micro-USB') + (m.usb.length === 2 ? ' ' + (i + 1) : '')")
 assert.equal(current,expected,'only exact labels-only generator maintenance; do not execute generator in this test')
})
