import {createHash} from 'node:crypto'
import {readFile,writeFile} from 'node:fs/promises'
const file='docs/software/2026-11-30-xiao-c3-pin-seat-correction-r5-proposal.json'
const hash=bytes=>createHash('sha256').update(bytes).digest('hex').toUpperCase()
const bytes=await readFile(file),approvalSha256='5EFD5801726104A3DDD8B953BF3E653D042EF839409AE110DE44E6DF647BDB5A'
if(hash(bytes)!==approvalSha256)throw Error('Approved R5 configuration changed')
const plan=JSON.parse(bytes)
for(const parent of plan.parents)if(hash(await readFile(parent.path))!==parent.sha256)throw Error('Historical approved configuration changed: '+parent.path)
// Mutable source files are a pre-change baseline in the proposal. The actual
// board, schematic, GLB and inventory evidence must remain byte-identical.
for(const evidence of plan.evidence.filter(e=>/\.kicad_(?:pcb|sch)$|\.glb$|\.inventory\.json$/.test(e.path)))if(hash(await readFile(evidence.path))!==evidence.sha256)throw Error('Locked source evidence changed: '+evidence.path)
const source=JSON.parse(await readFile('src/data/seeed-xiao-esp32c3.pin-anchors.json'))
const pins=source.headers.flatMap(h=>h.pins)
for(const target of plan.assignments){
 const pin=pins.find(p=>p.id===target.pinId),xyz=pin&&[pin.xMm,source.boardTopMm,pin.zMm]
 if(!pin||pin.netName!==target.sourceNet||JSON.stringify(xyz)!==JSON.stringify(target.newMainPthAnchorMm))throw Error('Corrected main PTH source differs: '+target.pinId)
 const companion=pin.companionCastellation
 if(!companion||companion.padNumber!==target.companionCastellationPadNumber||JSON.stringify([companion.xMm,source.boardTopMm,companion.zMm])!==JSON.stringify(target.companionCastellationAnchorMm))throw Error('Companion source differs: '+target.pinId)
}
const output=JSON.stringify({revision:plan.id,approvalSha256,boardId:plan.target.boardId,assignments:plan.assignments,seating:plan.seating})+'\n'
const target='src/data/xiaoC3PinCorrectionR5.json'
if(process.argv.includes('--check')){if(await readFile(target,'utf8')!==output)throw Error('Generated R5 correction differs')}
else await writeFile(target,output)
console.log(JSON.stringify({revision:plan.id,pins:plan.assignments.length,bytes:Buffer.byteLength(output)}))
