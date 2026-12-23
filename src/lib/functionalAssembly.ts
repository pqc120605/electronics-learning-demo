import { componentRegistry } from '../data/componentRegistry'
import { boardPartPins } from './boardCircuitPins'
import { formatHole, parseHole } from './breadboardGrid'
import { circuitEndpointId, type CircuitDocV2, type CircuitEndpointV2 } from './circuitDocV2'
import { createNetIndexV2 } from './circuitNetsV2'
import type { AssemblyPlan, AssemblyPlacement, Vec3 } from './assemblyLayout'

export type FunctionalPort = { key: string; label: string; blockId: string; point: Vec3; netKey?: string }
const definitions = new Map(componentRegistry.map(part => [part.id, part]))

/** Read-only projection. The coordinates, shapes and spacing are schematic and
 * completely separate from all physical anchors, pin maps and model assets. */
export function functionalAssembly(doc: CircuitDocV2) {
  const parts = doc.parts.map(part => ({
    id: part.id,
    label: definitions.get(part.type)?.label ?? part.type,
    terminals: new Map(boardPartPins(part).map(pin => [pin.id,pin.label])),
    used: new Map<string,string>(),
  }))
  const byPart = new Map(parts.map(part=>[part.id,part]))
  const grid = doc.breadboards.find(board=>board.id==='bb1')
  const holes = new Map<string,string>()
  for (const wire of doc.wires) for (const endpoint of [wire.from,wire.to]) {
    if (endpoint.kind==='pin') {
      const part=byPart.get(endpoint.partId), label=part?.terminals.get(endpoint.pinId)
      if (part && label!==undefined) part.used.set(circuitEndpointId(endpoint),label)
    } else if (grid) {
      const parsed=parseHole(endpoint.holeId,grid.spec)
      if (parsed && formatHole(parsed,grid.spec)===endpoint.holeId) holes.set(endpoint.holeId,'Lỗ '+endpoint.holeId.slice(4))
    }
  }
  const blocks=parts.map(({id,label,used})=>({id,label,used}))
  if (holes.size) {
    let id='functional-breadboard'
    while(byPart.has(id)) id+='-'
    blocks.push({id,label:'Lỗ breadboard trong sơ đồ',used:holes})
  }
  const netIndex=createNetIndexV2(doc)
  const lanes=Math.max(1,Math.ceil(Math.sqrt(blocks.length*1.6)))
  const depths=blocks.map(block=>Math.max(18,Math.ceil(block.used.size/2)*4+5))
  const rowStride=Math.max(38,...depths.map(depth=>depth+15))
  const placements:AssemblyPlacement[]=[]
  const ports:FunctionalPort[]=[]
  for (const [index,block] of blocks.entries()) {
    const x=(index%lanes)*43,z=Math.floor(index/lanes)*rowStride,depth=depths[index]
    const half=12, height=6
    placements.push({partId:block.id,type:'functional-block',kind:'fallback-box',mount:'bench',
      boundsMm:{min:[-half,0,-depth/2],max:[half,height,depth/2]},
      originMm:[0,0,0],positionMm:[x,0,z],rotationDeg:0,snapErrorMm:0})
    const halfSize=Math.ceil(block.used.size/2)
    for (const [i,[key,label]] of Array.from(block.used).entries()) {
      const edge=i<halfSize ? -1 : 1
      const point:Vec3=[x+edge*(half+1),height,z-depth/2+4+(i%halfSize)*4]
      ports.push({key,label,blockId:block.id,point,netKey:netIndex.netOf(key)?.key})
    }
  }
  const portByKey=new Map(ports.map(port=>[port.key,port]))
  const endpointPort=(endpoint:CircuitEndpointV2)=>portByKey.get(circuitEndpointId(endpoint))
  const resolved=doc.wires.flatMap(wire=>{
    const from=endpointPort(wire.from),to=endpointPort(wire.to)
    if (!from || !to) return []
    return [{id:wire.id,ends:[from.point,to.point] as [Vec3,Vec3]}]
  })
  const unresolved=doc.wires.flatMap(wire=>{
    const missing=[wire.from,wire.to].filter(endpoint=>!endpointPort(endpoint)).map(circuitEndpointId)
    return missing.length ? [{wireId:wire.id,missing}] : []
  })
  const plan:AssemblyPlan={placements,pinPoints:Object.fromEntries(ports.map(port=>[port.key,port.point])),
    wireEnds:Object.fromEntries(resolved.map(wire=>[wire.id,wire.ends])),
    narrowJumperEnds:Object.fromEntries(resolved.map(wire=>[wire.id,[true,true]])),
    notes:{boardPins:'illustrative',partPinsIllustrative:true,unmounted:[]}}
  return {plan,ports,blocks:blocks.map(({id,label})=>({id,label})),unresolved,netIndex}
}
