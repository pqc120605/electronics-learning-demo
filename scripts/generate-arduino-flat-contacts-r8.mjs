import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {parseBoardFootprints,transformPadToBoard} from './kicadPadCoordinates.mjs'
const proposalPath='docs/software/2026-11-30-arduino-flat-contacts-r8-proposal.json'
const approval='0918afb49318c2e370c4810254f70b3a676661dc55f285d7e5693d19abe1eefe'
const hash=b=>createHash('sha256').update(b).digest('hex')
export function deriveArduinoFlatContactsR8(){
 const bytes=readFileSync(proposalPath)
 if(hash(bytes)!==approval)throw Error('R8 proposal SHA-256 mismatch')
 const plan=JSON.parse(bytes)
 for(const s of [...plan.evidence,...plan.targets.flatMap(t=>t.sources)])if(hash(readFileSync(s.path))!==s.sha256)throw Error('R8 source SHA-256 mismatch: '+s.path)
 const targets=plan.targets.map(t=>{
  const pcb=t.sources.find(s=>s.path.endsWith('.kicad_pcb')),asset=t.sources.find(s=>s.path.endsWith('.glb')),fps=parseBoardFootprints(readFileSync(pcb.path,'utf8'))
  for(const c of t.contacts){
   const at=c.sourceReference.lastIndexOf('.'),ref=c.sourceReference.slice(0,at),num=c.sourceReference.slice(at+1),fp=fps.find(f=>f.reference===ref),pad=fp?.pads.find(p=>p.number===num)
   if(!pad||pad.net!==c.sourceNet||JSON.stringify(transformPadToBoard(fp,pad))!==JSON.stringify([c.anchorMm[0],c.anchorMm[2]]))throw Error('R8 source pad mismatch: '+c.sourceReference)
   if(c.gpio!==null||c.role!=='passive'||c.inspectionOnly||!c.padLayers.includes(c.side==='back'?'B.Cu':'F.Cu')||!c.sourceSurfaceHits.length)throw Error('R8 passive/side evidence mismatch')
  }
  return {boardId:t.boardId,assetPath:'/'+asset.path.replace(/^public\//,''),assetSha256:asset.sha256,source:pcb,contacts:t.contacts.map(c=>({...c,id:c.pinId,reference:c.sourceReference.slice(0,c.sourceReference.lastIndexOf('.')),pad:c.sourceReference.slice(c.sourceReference.lastIndexOf('.')+1)}))}
 })
 if(targets.flatMap(t=>t.contacts).length!==24)throw Error('R8 contact count mismatch')
 return JSON.stringify({revision:plan.id,approvalSha256:approval,targets},null,2)+'\n'
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const path='src/data/arduinoFlatContactsR8.json',text=deriveArduinoFlatContactsR8()
 if(process.argv.includes('--verify-only')){if(readFileSync(path,'utf8')!==text)throw Error('R8 generated registry differs')}else writeFileSync(path,text)
 console.log(JSON.stringify({path,sha256:hash(text),contacts:24,mode:process.argv.includes('--verify-only')?'read-only':'write'}))
}
