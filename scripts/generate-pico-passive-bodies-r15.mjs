import fs from 'node:fs'
import{createHash}from'node:crypto'
import{pathToFileURL}from'node:url'
import{primitiveParts}from'./make-primitive-part-glb.mjs'
import{writeGlb}from'./glb-writer.mjs'
export const R15_SHA='4986ff628f7fbb1eb70d1ac9edb61fe0b35ef4523faa59963e2334e5ce959b12'
const proposalPath='docs/software/2026-11-30-pico-r3-passive-bodies-r15-proposal.json',sha=b=>createHash('sha256').update(b).digest('hex'),fail=s=>{throw Error('R15: '+s)}
/** Derive only the approved additional view layer; never touch original CAD or pins. */
export function deriveR15Artifacts({proposalBytes=fs.readFileSync(proposalPath),readSource=p=>fs.readFileSync(p)}={}){
 if(sha(proposalBytes)!==R15_SHA)fail('approved proposal SHA mismatch')
 const plan=JSON.parse(proposalBytes)
 for(const s of plan.sources)if(sha(readSource(s.path))!==s.sha256)fail('source hash mismatch '+s.path)
 if(plan.bodies.length!==29||plan.boardId!=='raspberry-pi-pico')fail('target/count mismatch')
 const cad=JSON.parse(readSource(plan.sources.find(s=>s.path.includes('board-components/')).path)),base=readSource('public'+plan.baseAssetPath),gltf=JSON.parse(base.subarray(20,20+base.readUInt32LE(12)).toString().trim())
 const parts=[],meshes=[],ids=new Set()
 for(const site of plan.bodies){
  const source=cad.components.find(p=>p.ref===site.reference),spec=site.referenceBody
  if(!source||source.side!=='front'||source.rotationDeg!==site.sourceFootprint.rotationDeg||JSON.stringify(source.pads.map(p=>({number:p.padNumber,net:p.net,sourcePositionMm:[p.xMm,p.yMm]})))!==JSON.stringify(site.sourceFootprint.padsUnchanged))fail('source identity/pads mismatch '+site.reference)
  if(ids.has(site.featureId)||gltf.nodes.some(n=>n.name===site.nodeName||n.name===site.reference))fail('duplicate reference body '+site.reference)
  ids.add(site.featureId)
  const axes=[spec.basisModel.length,spec.basisModel.height,spec.basisModel.width],world=p=>spec.centerModelMm.map((c,a)=>c+axes.reduce((sum,axis,j)=>sum+axis[a]*p[j],0))
  const topCornersMm=[[-1,-1],[-1,1],[1,1],[1,-1]].map(([l,w])=>world([l*spec.lengthHeightWidthMm[0]/2,spec.lengthHeightWidthMm[1]/2,w*spec.lengthHeightWidthMm[2]/2]))
  const all=[];for(const l of [-1,1])for(const h of [-1,1])for(const w of [-1,1])all.push(world(spec.lengthHeightWidthMm.map((v,a)=>v*[l,h,w][a]/2)))
  const body=primitiveParts([{name:site.nodeName,type:'box',center:[0,0,0],size:spec.lengthHeightWidthMm,color:spec.colorRgba.slice(0,3)}])[0]
  for(const primitive of body.primitives)for(let i=0;i<primitive.positions.length;i+=3){const local=Array.from(primitive.positions.slice(i,i+3),v=>v*1000),normal=Array.from(primitive.normals.slice(i,i+3));primitive.positions.set(world(local).map(v=>v/1000),i);primitive.normals.set([0,1,2].map(a=>axes.reduce((sum,axis,j)=>sum+axis[a]*normal[j],0)),i)}
  meshes.push(body)
  parts.push({...site,topCornersMm,boundsMm:{min:[0,1,2].map(a=>Math.min(...all.map(p=>p[a]))),max:[0,1,2].map(a=>Math.max(...all.map(p=>p[a])))}})
 }
 const overlay=writeGlb(meshes,{rootName:'pico-r3-passive-reference-r15',generator:'Mach Mo approved nominal BOM envelopes R15',extras:{revision:plan.id,approvalSha256:R15_SHA,sourceBaseSha256:plan.baseAssetSha256,physicalValidation:false}})
 const metadata={version:1,revision:plan.id,approvalSha256:R15_SHA,boardId:plan.boardId,baseAssetPath:plan.baseAssetPath,baseSha256:plan.baseAssetSha256,overlayAssetPath:plan.proposedOverlayAssetPath,overlaySha256:sha(overlay),parts}
 return{metadata,output:new Map([['public'+plan.proposedOverlayAssetPath,overlay],['src/data/picoPassiveReferenceBodiesR15.json',Buffer.from(JSON.stringify(metadata)+'\n')]])}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const{output}=deriveR15Artifacts(),verify=process.argv.includes('--verify-only');for(const[path,bytes]of output){if(verify){if(!fs.existsSync(path)||!fs.readFileSync(path).equals(bytes))fail('derived asset drift '+path)}else{if(fs.existsSync(path)&&!fs.readFileSync(path).equals(bytes))fail('refuse unreviewed overwrite '+path);fs.writeFileSync(path,bytes)}console.log(JSON.stringify({path,sha256:sha(bytes),bytes:bytes.length,mode:verify?'read-only':'generated'}))}}
