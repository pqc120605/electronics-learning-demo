// Derive an approved contact overlay from existing CAD/GLB. No mesh is generated.
import {readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
import {parseBoardFootprints,transformPadToBoard,sexprBlockEnd} from './kicadPadCoordinates.mjs'

const configuration='docs/software/2026-11-30-xiao-c3-bottom-contacts-r6-proposal.json'
const approvalSha256='42256365EFCB6F9A03953C851297D75A4594D39EA3A2C7F0991D0088BC3EBD04'
const target='src/data/xiaoC3BottomContactsR6.json'
const hash=bytes=>createHash('sha256').update(bytes).digest('hex').toUpperCase()
const near=(a,b,tolerance=.001)=>Math.abs(a-b)<=tolerance

function padGeometry(bytes,plan) {
 if(bytes.readUInt32LE(0)!==0x46546c67||bytes.readUInt32LE(4)!==2)throw Error('Expected source GLB2')
 const length=bytes.readUInt32LE(12),json=JSON.parse(bytes.subarray(20,20+length).toString('utf8'))
 const geometry=plan.existingGeometry,node=json.nodes[geometry.nodeIndex]
 const mesh=json.meshes[geometry.meshIndex],primitive=mesh?.primitives[geometry.primitiveIndex]
 if(node?.mesh!==geometry.meshIndex||node.name!==geometry.nodeName||mesh.name!==geometry.meshName||primitive?.material!==geometry.materialIndex||primitive.mode!==4)throw Error('Source pad primitive identity changed')
 if([node,json.nodes[0]].some(n=>n.matrix||n.translation||n.rotation||n.scale)||!json.nodes[0].children.includes(geometry.nodeIndex))throw Error('Unverified source transform')
 const binaryStart=20+length+8,binary=bytes.subarray(binaryStart)
 const read=(id,componentType,width)=>{
  const accessor=json.accessors[id],view=json.bufferViews[accessor.bufferView]
  if(accessor.componentType!==componentType||view.byteStride||accessor.sparse||view.buffer!==0)throw Error('Unexpected source accessor layout')
  const start=(view.byteOffset??0)+(accessor.byteOffset??0)
  return Array.from({length:accessor.count},(_,index)=>Array.from({length:width},(_,axis)=>componentType===5126?binary.readFloatLE(start+(index*width+axis)*4):binary.readUInt16LE(start+(index*width+axis)*2)))
 }
 const positions=read(primitive.attributes.POSITION,5126,3).map(point=>point.map(value=>value*1000))
 const indices=read(primitive.indices,5123,1).map(value=>value[0])
 return {positions,indices}
}

/** Verifies range identity, complete isolated sites, surface height and source centres. */
export function validateBottomGeometry(bytes,plan) {
 const {positions,indices}=padGeometry(bytes,plan),tolerance=plan.coordinates.verificationToleranceMm
 const key=index=>positions[index].join(',')
 for(const contact of plan.contacts){
  const [start,end]=contact.existingTriangleRangeInclusive
  if(start<0||end<start||end*3+2>=indices.length)throw Error('Invalid pad triangle range: '+contact.id)
  const vertices=new Set(indices.slice(start*3,(end+1)*3)),keys=new Set([...vertices].map(key))
  // Split or guessed portions of a source pad cannot acquire a contact identity.
  for(let triangle=0;triangle<indices.length/3;triangle++)if(triangle<start||triangle>end){
   if([0,1,2].some(offset=>keys.has(key(indices[triangle*3+offset]))))throw Error('Pad range is not an isolated complete component: '+contact.id)
  }
  const min=[0,1,2].map(axis=>Math.min(...[...vertices].map(index=>positions[index][axis])))
  const max=[0,1,2].map(axis=>Math.max(...[...vertices].map(index=>positions[index][axis])))
  if(!near((min[0]+max[0])/2,contact.anchorMm[0],tolerance)||!near((min[2]+max[2])/2,contact.anchorMm[2],tolerance)
   ||!near(min[1],contact.anchorMm[1],tolerance)||!near(max[1],0,tolerance)
   ||!near(max[0]-min[0],contact.modelExtentXzMm[0],tolerance)||!near(max[2]-min[2],contact.modelExtentXzMm[1],tolerance))throw Error('Pad source bounds differ: '+contact.id)
  let exposed=false
  for(let triangle=start;triangle<=end;triangle++){
   const [a,b,c]=[0,1,2].map(offset=>positions[indices[triangle*3+offset]])
   if(![a,b,c].every(point=>near(point[1],contact.anchorMm[1],tolerance)))continue
   const ax=b[0]-a[0],az=b[2]-a[2],bx=c[0]-a[0],bz=c[2]-a[2],den=ax*bz-az*bx
   if(Math.abs(den)<1e-10)continue
   const px=contact.anchorMm[0]-a[0],pz=contact.anchorMm[2]-a[2],u=(px*bz-pz*bx)/den,v=(ax*pz-az*px)/den
   // Cross-product Y = az*bx - ax*bz. The lower face must point down.
   if(u>=-1e-5&&v>=-1e-5&&u+v<=1.00001&&-den<0){exposed=true;break}
  }
  if(!exposed)throw Error('No source bottom-face hit at contact centre: '+contact.id)
 }
 return true
}

export async function generateBottomContacts(check=false) {
 const bytes=await readFile(configuration)
 if(hash(bytes)!==approvalSha256)throw Error('Approved R6 bytes changed')
 const plan=JSON.parse(bytes)
 for(const source of [...plan.parents,...plan.evidence])if(hash(await readFile(source.path))!==source.sha256)throw Error('Locked R6 source changed: '+source.path)
 const pcbSource=plan.evidence.find(source=>source.path.endsWith('.kicad_pcb'))
 const pcb=await readFile(pcbSource.path,'utf8'),footprints=parseBoardFootprints(pcb)
 const anchors=JSON.parse(await readFile('src/data/seeed-xiao-esp32c3.pin-anchors.json'))
 const main=anchors.headers.flatMap(header=>header.pins)
 for(const contact of plan.contacts){
  const footprint=footprints.find(item=>item.reference===contact.reference),pad=footprint?.pads.find(item=>item.number===contact.pad)
  if(!pad||pad.net!==contact.sourceNet)throw Error('Source pad/net differs: '+contact.id)
  const [x,z]=transformPadToBoard(footprint,pad)
  if(x!==contact.anchorMm[0]||z!==contact.anchorMm[2])throw Error('Source contact centre differs: '+contact.id)
  const mark=pcb.indexOf('(property "Reference" "'+contact.reference+'"'),start=pcb.lastIndexOf('(footprint ',mark),block=pcb.slice(start,sexprBlockEnd(pcb,start))
  if(!block.includes(contact.sourcePackage))throw Error('Source contact package differs: '+contact.id)
  const padStart=block.indexOf('(pad "'+contact.pad+'"'),padBlock=block.slice(padStart,sexprBlockEnd(block,padStart))
  for(const layer of contact.layers)if(!padBlock.includes('"'+layer+'"'))throw Error('Source contact side/layer differs: '+contact.id)
  const matches=main.filter(pin=>pin.netName===contact.sourceNet)
  if(contact.sameNetMainPin?!matches.some(pin=>pin.id===contact.sameNetMainPin):matches.length>0)throw Error('Main-header net relation differs: '+contact.id)
 }
 const glb=await readFile(plan.evidence.find(source=>source.path.endsWith('.glb')).path)
 validateBottomGeometry(glb,plan)
 const output=JSON.stringify({version:1,revision:plan.id,approvalSha256,boardId:plan.target.boardId,parentMapping:plan.parents[0],selectableContactSites:22,
  countScope:'14 main PTH + 8 selected underside sites; companion castellations are not counted as additional GPIOs or selectable sites in this revision.',
  physicalValidation:'not performed',geometry:plan.existingGeometry,sources:plan.evidence,contacts:plan.contacts})+'\n'
 if(check){if(await readFile(target,'utf8')!==output)throw Error('Generated R6 overlay differs')}
 else await writeFile(target,output)
 return {revision:plan.id,contacts:plan.contacts.length,bytes:Buffer.byteLength(output),mode:check?'check':'write'}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log(JSON.stringify(await generateBottomContacts(process.argv.includes('--check'))))
