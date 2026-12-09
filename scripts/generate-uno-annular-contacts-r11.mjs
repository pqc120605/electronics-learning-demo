import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {parseBoardFootprints,transformPadToBoard} from './kicadPadCoordinates.mjs'
export const R11_SHA='a6bfe8684ff8316a265e7349fdf65823dd03cca1ffd29de0ed9957e71d40a46c'
const proposalPath='docs/software/2026-11-30-uno-annular-passive-contacts-r11-proposal.json',sha=b=>createHash('sha256').update(b).digest('hex')
export function deriveR11Contacts({proposalBytes=readFileSync(proposalPath),readSource=p=>readFileSync(p)}={}){
 if(sha(proposalBytes)!==R11_SHA)throw Error('R11 approved proposal SHA mismatch')
 const plan=JSON.parse(proposalBytes)
 for(const s of plan.sources)if(sha(readSource(s.path))!==s.sha256)throw Error('R11 source hash mismatch '+s.path)
 const fps=parseBoardFootprints(readSource(plan.sources.find(s=>s.path.endsWith('.kicad_pcb')).path).toString()),evidence=JSON.parse(readSource(plan.sources[0].path))
 if(plan.contacts.length!==12||new Set(plan.contacts.map(c=>c.id)).size!==12||evidence.evidence.reduce((n,e)=>n+e.samples.length,0)!==192)throw Error('R11 contact count mismatch')
 for(const c of plan.contacts){
  const fp=fps.find(f=>f.reference===c.canonicalReference),pad=fp?.pads.find(p=>p.number===c.canonicalPad),site=evidence.evidence.find(e=>e.id===c.id)
  if(!pad||pad.net!==c.sourceNet||JSON.stringify(transformPadToBoard(fp,pad))!==JSON.stringify([c.anchorMm[0],c.anchorMm[2]])||!site||site.canonicalSource.net!==c.sourceNet||site.samples.length!==16||site.samples.some(s=>!s.hits.length||s.hits.some(h=>h.normalY.some(y=>y>-.99))))throw Error('R11 canonical/source surface mismatch '+c.id)
  if(c.role!=='passive'||c.side!=='back'||c.geometryChange||c.newGpioDriver||c.newFirmware||c.interactionRegion.innerRadiusMm!==c.sourceDrillMm/2||c.interactionRegion.outerRadiusMm!==Math.min(...c.sourceSizeMm)/2||c.aliases.some(a=>a.net!==c.sourceNet))throw Error('R11 scope mismatch')
 }
 const asset=plan.sources.find(s=>s.path.endsWith('.glb'))
 return JSON.stringify({revision:plan.id,approvalSha256:R11_SHA,boardId:plan.boardId,assetPath:asset.path.slice(6),assetSha256:asset.sha256,sources:plan.sources,contacts:plan.contacts.map(c=>({...c,normal:[0,-1,0],sourceCopperNodes:[...new Set(evidence.evidence.find(e=>e.id===c.id).samples.flatMap(s=>s.hits.map(h=>h.nodeName)))]}))},null,2)+'\n'
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const path='src/data/unoAnnularContactsR11.json',text=deriveR11Contacts(),verify=process.argv.includes('--verify-only');if(verify){if(readFileSync(path,'utf8')!==text)throw Error('R11 generated registry differs')}else writeFileSync(path,text);console.log(JSON.stringify({path,sha256:sha(text),contacts:12,newGeometry:false,mode:verify?'read-only':'write'}))}
