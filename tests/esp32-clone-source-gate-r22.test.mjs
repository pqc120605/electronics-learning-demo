import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {test} from 'node:test'
const proposalPath='docs/software/2026-12-01-esp32-clone-power-source-caveat-r22-proposal.json',proposal=JSON.parse(fs.readFileSync(proposalPath)),root=process.cwd()
async function api(){assert.ok(fs.existsSync('scripts/esp32CloneSourceGateR22.mjs'),'Vite build source gate is missing');return import('../scripts/esp32CloneSourceGateR22.mjs')}
test('actual build-only plugin validates source and documentation before accepting current tree',async()=>{
 const{checkEsp32CloneSourceR22,createEsp32CloneSourceGateR22}=await api()
 const report=checkEsp32CloneSourceR22(root);assert.equal(report.evidenceFiles,6);assert.equal(report.approvalSha256,'df5e06417117b1966895d917dfb6d07f411ea1bee1f5d0d5190f194f50031873')
 const plugin=createEsp32CloneSourceGateR22();assert.equal(plugin.apply,'build');assert.equal(plugin.enforce,'pre');plugin.configResolved({root});assert.doesNotThrow(()=>plugin.buildStart())
 const config=fs.readFileSync('vite.config.ts','utf8');assert.match(config,/createEsp32CloneSourceGateR22\(\)/)
})
test('any missing/changed CAD, schematic, sourceGLB, R19data, R22config/dataset or READMEamendment blocks gate',async()=>{
 const{checkEsp32CloneSourceR22}=await api()
 const targets=[...proposal.evidence.map(f=>f.path),proposalPath,'src/data/esp32CloneSourceCaveatR22.json','assets/boards/esp32-devkit-v1-30pin/README.md','docs/software/evidence/2026-12-01-clone-readme-r22-append.md','docs/software/evidence/2026-12-01-clone-cp2102-power-source-research.json']
 for(const target of targets)for(const mutation of ['missing','changed'])assert.throws(()=>checkEsp32CloneSourceR22(root,p=>{
  const relative=path.relative(root,p).replaceAll('\\','/')
  if(relative===target){if(mutation==='missing')throw Error('missing');return Buffer.concat([fs.existsSync(p) ? fs.readFileSync(p) : Buffer.alloc(0),Buffer.from('changed')])}return fs.readFileSync(p)
 }),/source|SHA|hash|missing|documentation|JSON/i,target+mutation)
})
test('build source verification remains valid when historical temporary research artifacts are absent',async()=>{
 const{checkEsp32CloneSourceR22}=await api()
 const report=checkEsp32CloneSourceR22(root,p=>{
  if(path.relative(root,p).replaceAll('\\','/').startsWith('.tmp/'))throw Object.assign(Error('Temporary inputs absent in clean checkout'),{code:'ENOENT'})
  return fs.readFileSync(p)
 })
 assert.equal(report.evidenceFiles,6)
})
test('only the exact historical research path remaps; all CAD and unrelated temporary paths remain direct',async()=>{
 const{readEsp32CloneSourceEvidenceR22}=await api(),called=[]
 const historical='.tmp/agent-checks/clone-cp2102-power-source-research.json',archive='docs/software/evidence/2026-12-01-clone-cp2102-power-source-research.json'
 const bytes=readEsp32CloneSourceEvidenceR22(historical,root,p=>{called.push(path.relative(root,p).replaceAll('\\','/'));return fs.readFileSync(p)})
 assert.deepEqual(called,[archive,historical]);assert.equal(createHash('sha256').update(bytes).digest('hex'),proposal.evidence[0].sha256)
 for(const input of [proposal.evidence[1].path,'.tmp/other.json']){
  const names=[];assert.deepEqual(readEsp32CloneSourceEvidenceR22(input,root,p=>{names.push(path.relative(root,p).replaceAll('\\','/'));return Buffer.from('direct')}),Buffer.from('direct'));assert.deepEqual(names,[input])
 }
})
