import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {test} from 'node:test'

const path='docs/software/2026-11-30-xiao-c3-bottom-contacts-r6-proposal.json'
const hash=bytes=>createHash('sha256').update(bytes).digest('hex').toUpperCase()
const plan=JSON.parse(readFileSync(path))
const approval='42256365EFCB6F9A03953C851297D75A4594D39EA3A2C7F0991D0088BC3EBD04'
test('R6 exact user-approved sources and R5 parent remain unchanged',()=>{
 assert.equal(hash(readFileSync(path)),approval)
 for(const source of [...plan.parents,...plan.evidence])assert.equal(hash(readFileSync(source.path)),source.sha256,source.path)
})
test('R6 generated contact overlay contains eight exact underside sites without changing the fourteen main headers',()=>{
 const data=JSON.parse(readFileSync('src/data/xiaoC3BottomContactsR6.json'))
 assert.equal(data.approvalSha256,approval)
 assert.equal(data.contacts.length,8)
 assert.equal(data.selectableContactSites,22,'Count is selected main+bottom sites, not all copper locations or new GPIOs')
 assert.deepEqual(data.contacts.map(p=>p.id),plan.contacts.map(p=>p.id))
 for(const contact of data.contacts){
  const approved=plan.contacts.find(p=>p.id===contact.id)
  assert.deepEqual(contact.anchorMm,approved.anchorMm)
  assert.equal(contact.sourceNet,approved.sourceNet)
  assert.equal(contact.sameNetMainPin,approved.sameNetMainPin)
  assert.equal(contact.side,'bottom');assert.equal(contact.anchorMm[1],-.04)
  assert.equal(contact.gpio,undefined,'No new GPIO assignment is derived from a pad label')
 }
 assert.equal(data.contacts.find(p=>p.reference==='BAT0').sameNetMainPin,null)
 assert.equal(data.contacts.find(p=>p.reference==='TP6').sameNetMainPin,null)
})
test('R6 generator checks exact CAD and existing isolated geometry without rewriting any source model or R5 anchors',()=>{
 const locked=['public/models/seeed-xiao-esp32-c3.glb','src/data/seeed-xiao-esp32c3.pin-anchors.json','src/data/xiaoC3PinCorrectionR5.json']
 const before=locked.map(path=>hash(readFileSync(path)))
 const record=JSON.parse(execFileSync(process.execPath,['scripts/generate-xiao-c3-bottom-contacts-r6.mjs','--check'],{encoding:'utf8'}))
 assert.equal(record.contacts,8);assert.equal(record.mode,'check')
 assert.deepEqual(locked.map(path=>hash(readFileSync(path))),before)
})
test('R6 surface verification rejects a top-side anchor, wrong contact centre or incomplete pad fragment',async()=>{
 const {validateBottomGeometry}=await import('../scripts/generate-xiao-c3-bottom-contacts-r6.mjs')
 const bytes=readFileSync('public/models/seeed-xiao-esp32-c3.glb')
 assert.equal(validateBottomGeometry(bytes,plan),true)
 for(const mutate of [p=>p.contacts[0].anchorMm[1]=1.55,p=>p.contacts[0].anchorMm[0]+=.1,p=>p.contacts[0].existingTriangleRangeInclusive[0]++]){
  const invalid=structuredClone(plan);mutate(invalid)
  assert.throws(()=>validateBottomGeometry(bytes,invalid),/bounds|isolated|surface|face/)
 }
})
