import fs from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {primitiveParts} from './make-primitive-part-glb.mjs'
import {writeGlb} from './glb-writer.mjs'
import {createServer} from 'vite'
const sha=b=>createHash('sha256').update(b).digest('hex')
const approvedHash='200a63caaca8f8b011b200cba37c386487e82a8b4ee66882b2632c4a2411c195'
const proposalPath='docs/software/2026-12-03-nanoevery-testpoints-r26-proposal.json'
const bytes=fs.readFileSync(proposalPath);assert.equal(sha(bytes),approvedHash,'Exact user approvedR26 required')
const proposal=JSON.parse(bytes)
assert.equal(proposal.id,'MM-NANO-EVERY-USB-TESTPOINTS-R26')
// Only source design and immutable base assets are generator authority.
// Product source hashes describe the preimplementation baseline, not a reason
// to forbid legitimate later implementation changes or silently relock them.
for(const path of ['public/models/board-catalog-remaining-1/arduino-nano-every.glb','src/data/benchBoardAuxPinsR2.json','src/data/benchBoardPins.json']){
 const locked=proposal.sources.find(s=>s.path===path);assert.ok(locked);assert.equal(sha(fs.readFileSync(path)),locked.sha256,'Source/base identity changed '+path)
}
assert.equal(proposal.contacts.length,8);assert.equal(proposal.newPins.length,2);assert.equal(proposal.existingContract.pins.length,36)
const ids=[...proposal.existingContract.pins,...proposal.newPins].map(p=>p.id);assert.equal(new Set(ids).size,38)
const parts=primitiveParts(proposal.contacts.map(c=>({name:c.copperGeometry.nodeName,type:'cyl',axis:'y',center:c.copperGeometry.centreMm,radius:c.copperGeometry.diameterMm/2,height:c.copperGeometry.heightMm,segments:c.copperGeometry.segments,color:c.copperGeometry.colour,metallic:c.copperGeometry.metallic,roughness:c.copperGeometry.roughness})))
const patch=writeGlb(parts,{rootName:'Nano Every R26 source bottom copper',generator:'generate-nanoevery-testpoints-r26',extras:{revision:proposal.id,approvalSha256:approvedHash,referenceGeometry:true}})
const patchPath='public/models/nanoevery-testpoints-r26.glb'
// Regeneration is deterministic, never overwrite a different artifact silently.
if(fs.existsSync(patchPath))assert.equal(sha(fs.readFileSync(patchPath)),sha(patch),'ExistingR26artifact differs')
else fs.writeFileSync(patchPath,patch,{flag:'wx'})
// Runtime parser normalizes normals and widens indices. Lock its actual
// consumer buffers, separately from immutable on-disk artifact SHA.
const server=await createServer({configFile:false,envDir:false,logLevel:'silent',server:{middlewareMode:true,watch:null,hmr:false},optimizeDeps:{noDiscovery:true,include:[]}})
let patchBuffers
try{
 const {parseBoardGlb}=await server.ssrLoadModule('/src/components/board/glbParser.ts')
 const parsed=parseBoardGlb(patch.buffer.slice(patch.byteOffset,patch.byteOffset+patch.byteLength))
 assert.equal(parsed.batches.length,8)
 patchBuffers=parsed.batches.map(b=>({node:b.nodeName,...Object.fromEntries(['positions','normals','indices'].map(key=>[key,sha(Buffer.from(b[key].buffer,b[key].byteOffset,b[key].byteLength))]))}))
}finally{await server.close()}
const data={version:1,revision:proposal.id,approvalSha256:approvedHash,target:proposal.target,contacts:proposal.contacts,newPins:proposal.newPins,existingPins:proposal.existingContract.pins,referenceConventions:proposal.referenceConventions,patchAssetPath:'/models/nanoevery-testpoints-r26.glb',patchSha256:sha(patch),patchBuffers}
const path='src/data/nanoEveryUsbTestpointsR26.json'
if(fs.existsSync(path)){
 const old=JSON.parse(fs.readFileSync(path));for(const key of ['version','revision','approvalSha256','target','contacts','newPins','existingPins','referenceConventions'])assert.deepEqual(old[key],data[key],'OriginalR26dataset changed '+key)
 if(old.patchSha256!==undefined)assert.equal(old.patchSha256,data.patchSha256)
}
fs.writeFileSync(path,JSON.stringify(data,null,2)+'\n')
console.log(JSON.stringify({path,sha256:sha(fs.readFileSync(path)),pins:38,sourceCopperSurfaces:8,patchPath,patchSha256:sha(patch),baseUnchanged:true}))
