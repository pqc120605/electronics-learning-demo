import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {primitiveParts} from './make-primitive-part-glb.mjs'
import {writeGlb} from './glb-writer.mjs'
import {parseBoardFootprints,transformPadToBoard} from './kicadPadCoordinates.mjs'
export const R12_SHA='d736dec730f5540176d33391ae3c76e934d776290494c54b7739b443a46b24cb'
export const proposalPath='docs/software/2026-11-30-xiao-c3-q1-sot883-reference-r12-1-proposal.json'
const sha=b=>createHash('sha256').update(b).digest('hex'),fail=s=>{throw Error('R12: '+s)},near=(a,b)=>Math.abs(a-b)<1e-7
export function deriveR12Artifacts({proposalBytes=fs.readFileSync(proposalPath),readSource=p=>fs.readFileSync(p)}={}){
 if(sha(proposalBytes)!==R12_SHA)fail('approved proposal SHA mismatch')
 const p=JSON.parse(proposalBytes);for(const s of p.sources)if(sha(readSource(s.path))!==s.sha256)fail('source hash mismatch '+s.path)
 const fp=parseBoardFootprints(readSource(p.sources.find(s=>s.path.endsWith('.kicad_pcb')).path).toString()).find(f=>f.reference==='Q1'),g=p.geometry,t=p.target
 if(!fp||fp.rotation!==0||!near(fp.x,g.bodyCenterXzMm[0])||!near(fp.y,g.bodyCenterXzMm[1])||t.stableFeatureId!=='cad-q1'||fp.pads.length!==3)fail('source identity/position mismatch')
 for(const s of t.sourcePads){const pad=fp.pads.find(v=>v.number===s.number),at=pad&&transformPadToBoard(fp,pad);if(!at||pad.net!==s.net||at.some((v,i)=>!near(v,s.sourceXzMm[i])))fail('source pad mismatch')}
 const base=readSource(p.preservation.originalGlbPath),json=JSON.parse(base.subarray(20,20+base.readUInt32LE(12)).toString().trim());if(json.nodes.some(n=>n.name==='Q1'||n.name===t.overlayNode))fail('body already present')
 const [w,h,d]=g.overallSizeXyzMm,lo=g.mounting.selectedLowestYmm,th=g.solidConventions.selectedTerminationThicknessMm,[x,z]=g.bodyCenterXzMm,colors=g.solidConventions.colors
 const term=g.terminations.map(a=>({kind:'metal-'+a.sourcePadReference,min:[x+a.centerOffsetXzMm[0]-a.sizeXzMm[0]/2,lo,z+a.centerOffsetXzMm[1]-a.sizeXzMm[1]/2],max:[x+a.centerOffsetXzMm[0]+a.sizeXzMm[0]/2,lo+th,z+a.centerOffsetXzMm[1]+a.sizeXzMm[1]/2],color:colors.metal}))
 const solids=[{kind:'polymer-upper',min:[x-w/2,lo+th,z-d/2],max:[x+w/2,lo+h,z+d/2],color:colors.polymer},...term]
 // Partition lower polymer around the3 inserts. No coincident polymer/metal volumes.
 const xs=[...new Set([x-w/2,x+w/2,...term.flatMap(s=>[s.min[0],s.max[0]])])].sort((a,b)=>a-b),zs=[...new Set([z-d/2,z+d/2,...term.flatMap(s=>[s.min[2],s.max[2]])])].sort((a,b)=>a-b)
 for(let i=1;i<xs.length;i++)for(let j=1;j<zs.length;j++){const cx=(xs[i-1]+xs[i])/2,cz=(zs[j-1]+zs[j])/2;if(!term.some(s=>cx>s.min[0]&&cx<s.max[0]&&cz>s.min[2]&&cz<s.max[2]))solids.push({kind:'polymer-lower',min:[xs[i-1],lo,zs[j-1]],max:[xs[i],lo+th,zs[j]],color:colors.polymer})}
 const boxes=solids.map(s=>({name:t.overlayNode,type:'box',center:s.min.map((v,i)=>(v+s.max[i])/2),size:s.min.map((v,i)=>s.max[i]-v),color:s.color,metallic:s.kind.startsWith('metal')?.7:.05,roughness:s.kind.startsWith('metal')?.4:.7}))
 const overlay=writeGlb(primitiveParts(boxes),{rootName:'xiao-c3-q1-reference-r12',generator:'Mạch Mở approved SOT883 reference R12.1',extras:{revision:p.id,approvalSha256:R12_SHA,sourceBaseSha256:p.preservation.originalGlbSha256,physicalValidation:false}})
 const metadata={version:1,revision:p.id,approvalSha256:R12_SHA,boardId:t.boardId,reference:t.reference,featureId:t.stableFeatureId,nodeName:t.overlayNode,side:'front',baseAssetPath:p.preservation.originalGlbPath.slice(6),baseSha256:p.preservation.originalGlbSha256,overlayAssetPath:p.preservation.separateOverlayAsset.slice(6),overlaySha256:sha(overlay),manufacturer:p.manufacturer,geometry:g,sourcePads:t.sourcePads,terminations:g.terminations,solids,boundsMm:{min:[x-w/2,lo,z-d/2],max:[x+w/2,lo+h,z+d/2]}}
 return{metadata,output:new Map([[p.preservation.separateOverlayAsset,overlay],['src/data/xiaoC3Q1ReferenceBodyR12.json',Buffer.from(JSON.stringify(metadata)+'\n')]])}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const {output}=deriveR12Artifacts(),verify=process.argv.includes('--verify-only');for(const [path,b] of output){if(verify){if(!fs.existsSync(path)||!fs.readFileSync(path).equals(b))fail('derived drift '+path)}else fs.writeFileSync(path,b);console.log(JSON.stringify({path,sha256:sha(b),bytes:b.length,mode:verify?'read-only':'generated'}))}}
