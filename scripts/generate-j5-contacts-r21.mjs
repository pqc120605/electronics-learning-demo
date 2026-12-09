import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {createServer} from 'vite'
import {writeGlb} from './glb-writer.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex'),hash='67dd2fbde5d67e4a81351cc724712caea0981157acec81bf614f6aab57b2c83c',proposalPath='docs/software/2026-12-01-c6-h2-j5-solder-contacts-r21-proposal.json',proposalBytes=fs.readFileSync(proposalPath),spec=JSON.parse(proposalBytes)
if(sha(proposalBytes)!==hash||spec.blockingInputs.length)throw Error('Exact approved R21 required')
const sources=[...spec.sources,...spec.researchEvidence.map(source=>({...source,path:'docs/software/evidence/2026-12-02-'+path.basename(source.path),historicalReference:source.path}))]
for(const source of sources)if(sha(fs.readFileSync(source.path))!==source.sha256)throw Error('Locked source changed '+source.path)
// Pure TS/JSON inputs need no app plugins, env files or ignored local config.
const server=await createServer({configFile:false,envDir:false,logLevel:'silent',server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]}})
const output=[]
try{
 const {createJ5ReplacementR21}=await server.ssrLoadModule('/src/lib/j5ContactGeometryR21.ts'),{parseBoardGlb}=await server.ssrLoadModule('/src/components/board/glbParser.ts'),targets=[]
 const fingerprint=b=>({node:b.nodeName,positions:sha(Buffer.from(b.positions.buffer,b.positions.byteOffset,b.positions.byteLength)),normals:sha(Buffer.from(b.normals.buffer,b.normals.byteOffset,b.normals.byteLength)),indices:sha(Buffer.from(b.indices.buffer,b.indices.byteOffset,b.indices.byteLength))})
 for(const target of spec.targets){
  const source=fs.readFileSync('public'+target.baseAssetPath),buffer=source.buffer.slice(source.byteOffset,source.byteOffset+source.byteLength),{patch,audit}=await createJ5ReplacementR21(buffer,target.boardId),parts=new Map()
  for(const b of patch.batches){if(!parts.has(b.nodeName))parts.set(b.nodeName,{name:b.nodeName,primitives:[]});parts.get(b.nodeName).primitives.push({...b,indices:new Uint16Array(b.indices)})}
  const bytes=writeGlb([...parts.values()],{rootName:target.boardId+' J5 R21 source-frame replacement only',generator:'Mạch Mở J5 R21 derived reference mesh',extras:{configurationSha256:hash,sourceSha256:target.baseSha256,units:'m',limits:'Separate two source PCB layers retain their existing overlap; nominal copper, no measured stackup, barrel or header/shunt claim.'}})
  const parsed=parseBoardGlb(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)),producedBuffers=patch.batches.map(fingerprint),patchBuffers=parsed.batches.map(fingerprint)
  if(parsed.batches.length!==patch.batches.length)throw Error('GLB serialization changed primitive count')
  for(let index=0;index<parsed.batches.length;index++){
   const before=patch.batches[index],after=parsed.batches[index],a=producedBuffers[index],b=patchBuffers[index]
   if(a.node!==b.node||a.positions!==b.positions||a.indices!==b.indices||before.normals.length!==after.normals.length||JSON.stringify([before.color,before.metallic,before.roughness])!==JSON.stringify([after.color,after.metallic,after.roughness]))throw Error('GLB serialization changed positions, indices, identity or material')
   // The existing parser renormalizes float32 normals, including -0 -> +0.
   // Keep geometric buffers exact and bound only that already-established import rounding.
   if(after.normals.some((v,i)=>!Number.isFinite(v)||Math.abs(v-before.normals[i])>1e-6))throw Error('GLB normal import changed surface direction')
  }
  const patchAssetPath='/models/j5-contacts-r21/'+target.boardId+'-pcb.glb'
  output.push({path:'public'+patchAssetPath,bytes})
  targets.push({...target,patchAssetPath,patchSha256:sha(bytes),anglesByPin:audit.anglesByPin,sourcePcbBuffers:parseBoardGlb(buffer).batches.filter(b=>b.nodeName==='PCB').map(fingerprint),patchBuffers})
 }
 const data={version:1,revision:spec.id,approvalSha256:hash,geometry:spec.geometry,normalImport:'Existing GLB parser renormalizes float32 normals (bounded component difference 1e-6); position/index buffers and materials remain exact. Fingerprints describe the parsed consumer geometry.',sources,targets}
 output.push({path:'src/data/j5MeasurementContactsR21.json',bytes:Buffer.from(JSON.stringify(data,null,2)+'\n')})
 // Prepare and validate everything before writing any approved output path.
 for(const file of output){fs.mkdirSync(path.dirname(file.path),{recursive:true});fs.writeFileSync(file.path,file.bytes)}
 console.log(JSON.stringify({revision:spec.id,approvalSha256:hash,files:output.map(f=>({path:f.path,sha256:sha(f.bytes)})),originalGlbsUnchanged:spec.targets.every(t=>sha(fs.readFileSync('public'+t.baseAssetPath))===t.baseSha256)}))
}finally{await server.close()}
