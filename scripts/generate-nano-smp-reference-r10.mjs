import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import occtFactory from 'occt-import-js'
import {primitivesFromStepMesh,writeGlb} from './glb-writer.mjs'
import {parseBoardFootprints,transformPadToBoard} from './kicadPadCoordinates.mjs'
import {parseBoardGlb} from '../src/components/board/glbParser.ts'
export const R10_SHA='ff8a8f19e8f6e157476e94fa582f4633908193862afec40b0407bdad226911c8'
const proposalPath='docs/software/2026-11-30-nano-d1-smp-reference-r10-proposal.json',sha=b=>createHash('sha256').update(b).digest('hex'),near=(a,b)=>Math.abs(a-b)<1e-7,fail=s=>{throw Error('R10: '+s)}
const arraySha=a=>sha(Buffer.from(a.buffer,a.byteOffset,a.byteLength))
export async function deriveR10Artifacts({proposalBytes=fs.readFileSync(proposalPath),readSource=p=>fs.readFileSync(p)}={}){
 if(sha(proposalBytes)!==R10_SHA)fail('approved proposal SHA mismatch')
 const plan=JSON.parse(proposalBytes)
 for(const s of plan.sources)if(sha(readSource(s.path))!==s.sha256)fail('source hash mismatch '+s.path)
 const pcb=readSource(plan.sources.find(s=>s.path.endsWith('.kicad_pcb')).path).toString(),fp=parseBoardFootprints(pcb).find(f=>f.reference==='D1'),eagle=readSource(plan.sources.find(s=>s.path.endsWith('.brd')).path).toString()
 const element=eagle.match(/<element name="D1"[\s\S]*?<\/element>/)?.[0]
 if(!fp||fp.rotation!==plan.target.sourceRotationDeg||!element?.includes('value="SS1P3L-M3/84A"')||!element.includes('package="DO220AAL"'))fail('source identity mismatch')
 for(const p of plan.target.sourcePads){const pad=fp.pads.find(pad=>pad.number===p.id),at=pad&&transformPadToBoard(fp,pad);if(!pad||pad.net!==p.net||at.some((v,i)=>!near(v,p.sourcePcbXzMm[i])))fail('pad/source mismatch')}
 const stepSource=plan.sources.find(s=>s.path.endsWith('.STEP')),raw=(await occtFactory()).ReadStepFile(new Uint8Array(readSource(stepSource.path)),{linearUnit:'millimeter'})
 if(!raw.success||raw.meshes.length!==1)fail('unexpected STEP structure')
 const mesh=raw.meshes[0],datum=plan.geometry.stepDatumXyzMm,pcbDatum=plan.geometry.sourcePcbDatumXzMm
 if(mesh.index.array.length!==228||mesh.brep_faces.length!==26)fail('unexpected STEP geometry')
 const primitives=primitivesFromStepMesh(mesh,(x,y,z)=>[-z,-y,-x],undefined,datum.map(v=>v/1000))
 // The helper deliberately shares one position buffer across material groups.
 // Translate each buffer once, keeping the STEP asymmetry and topology intact.
 for(const positions of new Set(primitives.map(p=>p.positions)))for(let i=0;i<positions.length;i+=3){positions[i]+=pcbDatum[0]/1000;positions[i+1]+=plan.geometry.nearestBodyYmm/1000;positions[i+2]+=pcbDatum[1]/1000}
 const bounds={min:[0,1,2].map(a=>Math.min(...primitives.flatMap(p=>[...p.positions].filter((_,i)=>i%3===a)))*1000),max:[0,1,2].map(a=>Math.max(...primitives.flatMap(p=>[...p.positions].filter((_,i)=>i%3===a)))*1000)}
 const projectionTriangles=[]
 for(const p of primitives)for(let i=0;i<p.indices.length;i+=3){const points=[...p.indices.slice(i,i+3)].map(n=>[...p.positions.slice(n*3,n*3+3)].map(v=>v*1000)),area=(points[1][0]-points[0][0])*(points[2][2]-points[0][2])-(points[1][2]-points[0][2])*(points[2][0]-points[0][0]);if(Math.abs(area)>1e-9)projectionTriangles.push({points,color:p.color,depthYmm:points.reduce((s,p)=>s+p[1],0)/3})}
 projectionTriangles.sort((a,b)=>b.depthYmm-a.depthYmm)
 const asset=plan.preservation.separateOverlayAsset,overlay=writeGlb([{name:plan.target.nodeName,primitives}],{rootName:'nano-smp-reference-r10',generator:'Mạch Mở approved Vishay STEP reference R10',extras:{revision:plan.id,approvalSha256:R10_SHA,sourceStepSha256:stepSource.sha256,physicalValidation:false}})
 const decoded=parseBoardGlb(overlay.buffer.slice(overlay.byteOffset,overlay.byteOffset+overlay.byteLength))
 const metadata={version:1,revision:plan.id,approvalSha256:R10_SHA,...plan.target,baseAssetPath:'/models/arduino-nano-classic.glb',baseSha256:plan.sources.find(s=>s.path==='public/models/arduino-nano-classic.glb').sha256,overlayAssetPath:asset.slice(6),overlaySha256:sha(overlay),stepSource,sourcesPublic:plan.sourcesPublic,boundsMm:bounds,geometryProof:decoded.batches.map(p=>({positions:arraySha(p.positions),normals:arraySha(p.normals),indices:arraySha(p.indices),color:p.color})),projectionTriangles,registrationConvention:plan.geometry.registrationConvention,limits:plan.geometry.limitations}
 return{metadata,output:new Map([[asset,overlay],['src/data/nanoSmpReferenceBodyR10.json',Buffer.from(JSON.stringify(metadata)+'\n')]])}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const {output}=await deriveR10Artifacts(),verify=process.argv.includes('--verify-only');for(const [path,b] of output){if(verify){if(!fs.existsSync(path)||!fs.readFileSync(path).equals(b))fail('derived asset drift '+path)}else fs.writeFileSync(path,b);console.log(JSON.stringify({path,sha256:sha(b),bytes:b.length,mode:verify?'read-only':'generated'}))}}
