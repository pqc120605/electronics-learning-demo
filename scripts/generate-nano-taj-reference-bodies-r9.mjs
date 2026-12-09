import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {primitiveParts} from './make-primitive-part-glb.mjs'
import {writeGlb} from './glb-writer.mjs'
import {parseBoardFootprints,transformPadToBoard} from './kicadPadCoordinates.mjs'
export const R9_SHA='0f07026a3836ecf0b063da282daf4782a9b0825cd33e70c456c4b53c1d7d2615'
export const proposalPath='docs/software/2026-11-30-nano-taj-reference-bodies-r9-proposal.json'
const sha=b=>createHash('sha256').update(b).digest('hex'),near=(a,b)=>Math.abs(a-b)<1e-7,fail=s=>{throw Error('R9: '+s)}
/** Derive in memory; never modify original assets, inventories, contacts or drafts. */
export function deriveR9Artifacts({proposalBytes=fs.readFileSync(proposalPath),readSource=p=>fs.readFileSync(p)}={}){
 if(sha(proposalBytes)!==R9_SHA)fail('approved proposal SHA mismatch')
 const plan=JSON.parse(proposalBytes)
 for(const source of plan.sources)if(sha(readSource(source.path))!==source.sha256)fail('source hash mismatch: '+source.path)
 const evidence=JSON.parse(readSource(plan.sources[0].path)),inventory=JSON.parse(readSource(plan.sources.find(s=>s.path.includes('board-components/')).path))
 const footprints=parseBoardFootprints(readSource(plan.sources.find(s=>s.path.endsWith('.kicad_pcb')).path).toString()),base=readSource(plan.preservation.originalGlbPath)
 const gltf=JSON.parse(base.subarray(20,20+base.readUInt32LE(12)).toString().trim()),parts=[],meshes=[]
 const [L,W,H]=plan.geometry.nominalOverallLwhMm,c=plan.geometry.conventions,t=c.terminationThicknessMm,band=c.anodeColorSectionLengthMm
 for(const site of plan.targets){
  const source=evidence.parts.find(p=>p.reference===site.reference),fp=footprints.find(f=>f.reference===site.reference),item=inventory.components.find(p=>p.ref===site.reference)
  if(!source||!fp||!item||site.boardId!=='arduino-nano-classic'||site.sourceSide!=='back'||item.side!=='back'||item.value!==site.sourceValue||item.footprint!==site.sourceFootprint||source.sourcePartNumberLiteral!==site.sourcePartNumberLiteral||fp.rotation!==site.sourceRotationDeg)fail('source identity/side mismatch')
  if(gltf.nodes.some(n=>n.name===site.reference||n.name===site.overlayNode))fail('body already present')
  if(fp.pads.length!==2)fail('source pad pair mismatch')
  for(const p of site.sourcePads){const pad=fp.pads.find(x=>x.number===p.number),actual=pad&&transformPadToBoard(fp,pad);if(!actual||pad.net!==p.net||actual.some((v,i)=>!near(v,p.sourceXzMm[i])))fail('source pad transform mismatch')}
  const datum=site.sourcePads[0].sourceXzMm.map((v,i)=>(v+site.sourcePads[1].sourceXzMm[i])/2)
  if(datum.some((v,i)=>!near(v,site.bodyDatumXzMm[i])||!near(v,source.inventoryFabCenterXzMm[i])))fail('Fab/pad centre mismatch')
  if(!near(fp.x,site.sourceOriginXzMm[0])||!near(fp.y,site.sourceOriginXzMm[1]))fail('source origin mismatch')
  const direction=site.sourcePads.find(p=>p.number===site.anodePadNumber).sourceXzMm.map((v,i)=>v-datum[i]),norm=Math.hypot(...direction),axis=direction.map(v=>v/norm)
  if(direction.some((v,i)=>!near(v,site.anodeDirectionXz[i]))||site.sourcePads[0].net!==site.anodePadNet)fail('anode direction mismatch')
  const world=([l,h,w])=>[datum[0]+axis[0]*l+axis[1]*w,plan.geometry.nearestBodyYmm-h,datum[1]+axis[1]*l-axis[0]*w]
  const boxes=[
   {kind:'polymer',center:[-band/2,t+c.polymerHeightMm/2,0],size:[L-band,c.polymerHeightMm,W],color:c.polymerRgb},
   {kind:'anode-band',center:[(L-band)/2,t+c.polymerHeightMm/2,0],size:[band,c.polymerHeightMm,W],color:c.anodeBandRgb},
   ...[-1,1].map(sign=>({kind:sign<0?'cathode-termination':'anode-termination',center:[sign*(L-plan.geometry.nominalTerminationBottomLengthMm)/2,t/2,0],size:[plan.geometry.nominalTerminationBottomLengthMm,t,plan.geometry.nominalTerminationWidthMm],color:c.terminationRgb}))]
  const solids=boxes.map(box=>{const corners=[];for(const a of [-1,1])for(const b of [-1,1])for(const d of [-1,1])corners.push(world(box.center.map((v,i)=>v+box.size[i]*[a,b,d][i]/2)));return{kind:box.kind,min:[0,1,2].map(i=>Math.min(...corners.map(p=>p[i]))),max:[0,1,2].map(i=>Math.max(...corners.map(p=>p[i]))),color:box.color}})
  const bodies=primitiveParts(boxes.map(box=>({name:site.overlayNode,type:'box',...box})))
  for(const body of bodies)for(const p of body.primitives)for(let i=0;i<p.positions.length;i+=3){const position=world([...p.positions.slice(i,i+3)].map(v=>v*1000)),[l,h,w]=p.normals.slice(i,i+3);p.positions.set(position.map(v=>v/1000),i);p.normals.set([axis[0]*l+axis[1]*w,-h,axis[1]*l-axis[0]*w],i)}
  meshes.push(...bodies)
  parts.push({...site,featureId:site.stableFeatureId,nodeName:site.overlayNode,side:site.sourceSide,solids,boundsMm:{min:[0,1,2].map(i=>Math.min(...solids.map(s=>s.min[i]))),max:[0,1,2].map(i=>Math.max(...solids.map(s=>s.max[i])))} })
 }
 const asset=plan.preservation.separateOverlayAsset,overlay=writeGlb(meshes,{rootName:'nano-taj-reference-r9',generator:'Mạch Mở approved nominal TAJ reference R9',extras:{revision:plan.id,approvalSha256:R9_SHA,sourceBaseSha256:plan.preservation.originalGlbSha256,physicalValidation:false}})
 const metadata={version:1,revision:plan.id,approvalSha256:R9_SHA,boardId:'arduino-nano-classic',baseAssetPath:plan.preservation.originalGlbPath.slice(6),baseSha256:plan.preservation.originalGlbSha256,overlayAssetPath:asset.slice(6),overlaySha256:sha(overlay),manufacturer:plan.manufacturer,geometry:plan.geometry,parts}
 return{metadata,output:new Map([[asset,overlay],['src/data/nanoTajReferenceBodiesR9.json',Buffer.from(JSON.stringify(metadata)+'\n')]])}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const {output}=deriveR9Artifacts(),verify=process.argv.includes('--verify-only');for(const [path,b] of output){if(verify){if(!fs.existsSync(path)||!fs.readFileSync(path).equals(b))fail('derived asset drift '+path)}else fs.writeFileSync(path,b);console.log(JSON.stringify({path,sha256:sha(b),bytes:b.length,mode:verify?'read-only':'generated'}))}}
