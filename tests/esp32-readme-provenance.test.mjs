import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {test} from 'node:test'
const live='assets/boards/esp32-devkit-v1-30pin/README.md',archive='docs/software/evidence/2026-12-01-clone-readme-r19-original.md',append='docs/software/evidence/2026-12-01-clone-readme-r22-append.md',proposal='docs/software/2026-12-01-esp32-clone-power-source-caveat-r22-proposal.json'
const modulePath='../scripts/esp32InspectionR19DocumentationSource.mjs',hash=b=>createHash('sha256').update(b).digest('hex')
async function api(){assert.ok(fs.existsSync('scripts/esp32InspectionR19DocumentationSource.mjs'),'exact approved documentation provenance resolver missing');return import(modulePath)}
test('historical source resolves only after exact original+approved append validation; other inputs stay direct',async()=>{
 const{readEsp32InspectionR19Source}=await api(),before=fs.readFileSync(live),old=readEsp32InspectionR19Source(live)
 assert.equal(hash(old),'19ab57a5de9c7be843e631cec63b54bb162f3f24af5df0733a6e88e85ef27f52')
 assert.deepEqual(Buffer.concat([old,fs.readFileSync(append)]),before);assert.deepEqual(old,fs.readFileSync(archive));assert.deepEqual(fs.readFileSync(live),before)
 const other='src/data/esp32IndividualInspectionR19.json';assert.deepEqual(readEsp32InspectionR19Source(other),fs.readFileSync(other))
})
test('changed or missing original, append, config, liveprefix and any trailing byte fails closed',async()=>{
 const{readEsp32InspectionR19Source}=await api()
 for(const target of[archive,append,proposal,live])for(const mutation of['change','missing'])assert.throws(()=>readEsp32InspectionR19Source(live,p=>{
  if(p===target){if(mutation==='missing')throw Error('missing');return Buffer.concat([fs.readFileSync(p),Buffer.from('changed')])}return fs.readFileSync(p)
 }),/source|SHA|hash|missing|documentation/i,target+mutation)
 for(const mutate of [b=>{b[0]^=1;return b},b=>Buffer.concat([b,Buffer.from('\n')]),b=>b.subarray(0,b.length-1)])assert.throws(()=>readEsp32InspectionR19Source(live,p=>p===live?mutate(Buffer.from(fs.readFileSync(p))):fs.readFileSync(p)),/source|SHA|hash|documentation/i)
})
