import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'

const approved='1f461cc9636634ebb755f1ac8a5676f2ec8144621ada490367a599a407f2a7b0'
const proposalPath='docs/software/2026-12-01-feather-onboard-pad-lookup-r17-proposal.json'
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const readJson=bytes=>JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''))
const fail=message=>{throw Error('R17 source metadata: '+message)}

/** Derive lookup facts only; never generate geometry, a netlist or wire endpoints. */
export function deriveFeatherPadLookupR17({proposalBytes=fs.readFileSync(proposalPath),readSource=p=>fs.readFileSync(p)}={}){
 if(sha(proposalBytes)!==approved)fail('approved configuration SHA-256 mismatch')
 const proposal=readJson(proposalBytes),sourceBytes=new Map()
 if(proposal.id!=='MM-FEATHER-ONBOARD-PAD-LOOKUP-R17'||proposal.sources.length!==14)fail('configuration identity')
 for(const s of proposal.sources){const bytes=readSource(s.path);if(sha(bytes)!==s.sha256)fail('source SHA-256 mismatch: '+s.path);sourceBytes.set(s.path,bytes)}
 const evidencePath='.tmp/agent-checks/feather-source-pad-crosscheck-v3.json',independentPath='.tmp/agent-checks/feather-source-pad-crosscheck-independent.json',evidence=readJson(sourceBytes.get(evidencePath)),independent=readJson(sourceBytes.get(independentPath))
 if(independent.input.path!==evidencePath||independent.input.sha256!==sha(sourceBytes.get(evidencePath)))fail('independent traversal input mismatch')
 if(proposal.boards.length!==2||evidence.boards.length!==2||independent.boards.length!==2)fail('board count')
 const seenBoards=new Set();let records=0,pads=0,matched=0,noNet=0,withPads=0
 const models=proposal.boards.map(board=>{
  if(!['adafruit-feather-esp32-s3-5323','adafruit-feather-esp32-s3-tft-5483'].includes(board.boardId)||seenBoards.has(board.boardId))fail('unknown/duplicate variant')
  seenBoards.add(board.boardId)
  const source=evidence.boards.find(b=>b.boardId===board.boardId),check=independent.boards.find(b=>b.boardId===board.boardId)
  if(!source||!check||check.pads!==source.padCount||source.elementCount!==board.records||source.padCount!==board.padRows)fail('board source count')
  if(sha(sourceBytes.get('public'+board.baseAssetPath))!==board.baseSha256)fail('base model hash')
  const refs=new Set(),ids=new Set()
  const parts=board.parts.map(part=>{
   if(refs.has(part.reference)||ids.has(part.featureId))fail('duplicate designator or feature identity')
   refs.add(part.reference);ids.add(part.featureId)
   const raw=source.elements.find(e=>e.reference===part.reference)
   if(!raw||raw.package!==part.package||raw.value!==part.valueLiteral)fail('source package/value/reference mismatch')
   const sourcePads=raw.pads.map(p=>({number:p.pad,padKind:p.kind,net:p.cadNet,schematicPins:p.schematicPins,crosscheck:p.crosscheck}))
   if(JSON.stringify(sourcePads)!==JSON.stringify(part.pads))fail('approved rows differ from exact source traversal')
   const numbers=new Set();records++;if(part.pads.length)withPads++
   for(const row of part.pads){
    if(!row.number||numbers.has(row.number)||!['pad','smd'].includes(row.padKind)||!Array.isArray(row.schematicPins))fail('ambiguous pad identity/type')
    numbers.add(row.number);pads++
    for(const pin of row.schematicPins)if(typeof pin.gate!=='string'||typeof pin.pin!=='string'||!(pin.net===null||typeof pin.net==='string'))fail('schematic pin schema')
    const nets=row.schematicPins.filter(p=>p.net!==null).map(p=>p.net)
    if(row.crosscheck==='exact-cad-schematic-net-name-match'){
     if(typeof row.net!=='string'||!row.net||!nets.length||nets.some(n=>n!==row.net))fail('source net correspondence')
     matched++
    }else if(row.crosscheck==='no-net-in-either-source'){
     if(row.net!==null||nets.length)fail('no-net source correspondence')
     noNet++
    }else fail('unresolved source net correspondence')
   }
   return{reference:part.reference,featureId:part.featureId,package:part.package,valueLiteral:part.valueLiteral,pads:sourcePads}
  })
  if(parts.length!==board.records||refs.size!==source.elements.length)fail('missing source designator')
  return{boardId:board.boardId,revision:board.revision,assetPath:board.baseAssetPath,assetSha256:board.baseSha256,sourceFiles:source.sources.filter(s=>/\.(?:brd|sch)$/.test(s.path)),records:parts}
 })
 if(records!==101||pads!==496||matched!==440||noNet!==56||withPads!==95)fail('source totals')
 const data={schemaVersion:1,id:proposal.id,revision:'R17',approvalSha256:approved,scope:'Read-only existing CAD pad/net/schematic-pin lookup; no physical markers or runtime terminals.',attribution:'Adafruit Industries. Preserve bundled board README/license attribution and original model/source provenance. No fitted-hardware verification is implied.',sources:proposal.sources,totals:{boards:2,records,pads,matched,noNet,recordsWithPads:withPads,drawingOnlyRecords:records-withPads},models}
 const bytes=Buffer.from(JSON.stringify(data,null,2)+'\n')
 return{path:'src/data/featherOnboardPadLookupR17.json',bytes,sha256:sha(bytes)}
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const artifact=deriveFeatherPadLookupR17(),exists=fs.existsSync(artifact.path),verifyOnly=process.argv.includes('--verify-only')
 if(exists&&!fs.readFileSync(artifact.path).equals(artifact.bytes))fail('refuse to overwrite different derived metadata')
 if(!exists){if(verifyOnly)fail('derived metadata is missing');fs.writeFileSync(artifact.path,artifact.bytes)}
 console.log(JSON.stringify({path:artifact.path,sha256:artifact.sha256,bytes:artifact.bytes.length,mode:verifyOnly?'read-only':'derived',newGeometry:0,newWireEndpoints:0}))
}
