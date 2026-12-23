import type { CircuitDocV2, CircuitEndpointV2 } from './circuitDocV2'

/** Exact wireable location, not a net, glyph or voltage. Logical board aliases
 * refer to signed physical pads; separate GND pads and holes remain separate. */
export function physicalWireEndpoint(doc: CircuitDocV2, endpoint: CircuitEndpointV2): string {
  if (endpoint.kind === 'hole') return JSON.stringify(['hole',endpoint.holeId])
  const part = doc.parts.find(part=>part.id===endpoint.partId)
  const aliases = part?.type==='board' ? part.boardProfile?.aliases : undefined
  const pin = aliases && Object.hasOwn(aliases,endpoint.pinId) ? aliases[endpoint.pinId] : endpoint.pinId
  return JSON.stringify(['pin',endpoint.partId,pin])
}
