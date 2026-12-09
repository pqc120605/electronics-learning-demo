import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {primitiveParts} from './make-primitive-part-glb.mjs'
import {writeGlb} from './glb-writer.mjs'
import {parseBoardFootprints,transformPadToBoard,sexprBlockEnd} from './kicadPadCoordinates.mjs'
export const R7_SHA='63cc108379fefff952229f1eab3af4aa0da65e745f8a90a8b256d956884c7d7c'
export const proposalPath='docs/software/2026-11-30-arduino-usb-protection-bodies-r7-proposal.json'
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const close=(a,b)=>Math.abs(a-b)<1e-7
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const fail=message=>{throw Error('R7: '+message)}
/** Derive entirely in memory so source rejection/verification never writes a partial asset. */
export function deriveR7Artifacts({proposalBytes=fs.readFileSync(proposalPath),readSource=path=>fs.readFileSync(path)}={}){
 if(sha(proposalBytes)!==R7_SHA)fail('approved proposal SHA mismatch')
 const plan=JSON.parse(proposalBytes)
 if(plan.id!=='MM-ARDUINO-USB-PROTECTION-BODIES-R7'||plan.targets.length!==2)fail('target configuration mismatch')
 const sources=[plan.manufacturer.datasheet,...plan.targets.flatMap(target=>target.sources)]
 for(const source of sources)if(sha(readSource(source.path))!==source.sha256)fail('source hash mismatch: '+source.path)
 const output=new Map(),targets=[]
 for(const target of plan.targets){
  const pcbSource=target.sources.find(source=>source.path.endsWith('.kicad_pcb')),inventorySource=target.sources.find(source=>source.path.includes('board-components/')),baseSource=target.sources.find(source=>source.path.endsWith('.glb'))
  const pcb=readSource(pcbSource.path).toString('utf8'),inventory=JSON.parse(readSource(inventorySource.path)),footprints=parseBoardFootprints(pcb),baseBytes=readSource(baseSource.path)
  const gltf=JSON.parse(baseBytes.subarray(20,20+baseBytes.readUInt32LE(12)).toString('utf8').trim())
  if(target.sites.length!==2||new Set(target.sites.map(site=>site.reference)).size!==2)fail('duplicate/missing body sites')
  const specs=[],parts=[]
  for(const site of target.sites){
   if(!['Z1','Z2'].includes(site.reference)||site.featureId!=='component-'+site.reference||site.side!=='front')fail('designator/side mismatch')
   const footprint=footprints.find(item=>item.reference===site.reference),item=inventory.components.find(item=>item.ref===site.reference)
   if(!footprint||!item||item.value!==site.sourceLiteralValue||item.footprint!==site.footprint||item.side!==site.side||item.rotationDeg!==site.rotationDeg)fail('CAD inventory identity mismatch')
   const at=pcb.indexOf('(property "Reference" "'+site.reference+'"'),start=pcb.lastIndexOf('(footprint ',at),block=pcb.slice(start,sexprBlockEnd(pcb,start))
   if(!block.includes('(property "Value" "'+site.sourceLiteralValue+'"')||!block.startsWith('(footprint "'+site.footprint+'"'))fail('source package/value mismatch')
   const [x,z]=site.sourcePcbCentreXzMm
   if(!close(footprint.x,x)||!close(footprint.y,z)||footprint.rotation!==site.rotationDeg||!close(item.xMm+inventory.modelOffsetMm.x,x)||!close(item.yMm+inventory.modelOffsetMm.z,z))fail('translated/mirrored source transform')
   if(footprint.pads.length!==2||!equal(footprint.pads.map(pad=>({id:pad.number,net:pad.net})),site.sourcePads))fail('source pad mapping mismatch')
   for(const pad of footprint.pads){const absolute=transformPadToBoard(footprint,pad),listed=item.pads.find(p=>p.padNumber===pad.number);if(!listed||listed.net!==pad.net||!close(absolute[0],listed.xMm+inventory.modelOffsetMm.x)||!close(absolute[1],listed.yMm+inventory.modelOffsetMm.z))fail('source pad coordinates mismatch')}
   const nodeName='REFERENCE_R7_'+site.reference
   if(gltf.nodes.some(node=>node.name===site.reference||node.name===nodeName))fail('body already present in locked base')
   const [length,height,width]=plan.package.nominalOverallSizeXyz,termination=plan.package.nominalEndTerminationLength,lower=plan.package.mounting.bodyLowerYmm
   const core=length-2*termination
   const local=[{center:[0,height/2,0],size:[core,height,width],color:plan.package.visualColors.core},{center:[-(length-termination)/2,height/2,0],size:[termination,height,width],color:plan.package.visualColors.termination},{center:[(length-termination)/2,height/2,0],size:[termination,height,width],color:plan.package.visualColors.termination}]
   const radians=-site.rotationDeg*Math.PI/180,cos=Math.cos(radians),sin=Math.sin(radians)
   const rotate=([a,b,c])=>[a*cos-c*sin,b,a*sin+c*cos]
   const bodies=primitiveParts(local.map(box=>({name:nodeName,type:'box',...box})))
   for(const body of bodies)for(const primitive of body.primitives)for(let i=0;i<primitive.positions.length;i+=3){const v=rotate([primitive.positions[i],primitive.positions[i+1],primitive.positions[i+2]]),n=rotate([primitive.normals[i],primitive.normals[i+1],primitive.normals[i+2]]);primitive.positions.set([v[0]+x/1000,v[1]+lower/1000,v[2]+z/1000],i);primitive.normals.set(n,i)}
   specs.push(...bodies)
   parts.push({...site,nodeName,sourceCentreMm:[x,lower,z],boundsMm:{min:[x-length/2,lower,z-width/2],max:[x+length/2,lower+height,z+width/2]},bodyProjectionXzMm:{minX:x-length/2,maxX:x+length/2,minZ:z-width/2,maxZ:z+width/2},geometryKind:'dimensioned-nominal-reference',manufacturerStep:false})
  }
  const overlayAssetPath='/models/'+target.boardId+'-usb-protection-r7.glb'
  const overlay=writeGlb(specs,{rootName:target.boardId+'-usb-reference-r7',generator:'Mạch Mở approved nominal reference R7',extras:{revision:plan.id,approvalSha256:R7_SHA,sourceBaseSha256:baseSource.sha256,mpn:plan.manufacturer.mpn,physicalValidation:false}})
  output.set('public'+overlayAssetPath,overlay)
  targets.push({boardId:target.boardId,revision:target.revision,baseAssetPath:baseSource.path.slice('public'.length),baseSha256:baseSource.sha256,overlayAssetPath,overlaySha256:sha(overlay),sources:target.sources,parts})
 }
 const metadata={version:1,revision:plan.id,approvalSha256:R7_SHA,manufacturer:plan.manufacturer,package:plan.package,targets,limits:plan.disclosedLimits,excluded:plan.excluded}
 output.set('src/data/arduinoUsbProtectionBodiesR7.json',Buffer.from(JSON.stringify(metadata)+'\n'))
 return {metadata,output}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const {output}=deriveR7Artifacts(),verify=process.argv.includes('--verify-only')
 for(const [path,bytes] of output){if(verify){if(!fs.existsSync(path)||!fs.readFileSync(path).equals(bytes))fail('derived asset drift: '+path)}else fs.writeFileSync(path,bytes);console.log(JSON.stringify({path,sha256:sha(bytes),bytes:bytes.length,mode:verify?'read-only':'generated'}))}
}
