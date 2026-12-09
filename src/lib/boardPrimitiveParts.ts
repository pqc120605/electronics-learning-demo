import mappings from '../data/featherPrimitiveParts.json'
import type { NodeBounds, ParsedBoardGlb } from '../components/board/glbParser'

/** Existing source solids, identified without generating or replacing geometry. */
export const boardPrimitivePartMappings = mappings.models
export const boardPrimitiveInspectionRevision = mappings.revision

export function getBoardPrimitiveMapping(boardIdOrPath: string) {
  const path = boardIdOrPath.split(/[?#]/, 1)[0]
  return mappings.models.find(model => model.id === boardIdOrPath || model.assetPath === path)
}

export function getBoardPrimitivePart(boardId: string, reference: string) {
  return getBoardPrimitiveMapping(boardId)?.parts.find(part => part.reference === reference)
}

/** The loader must establish the byte hash before requesting source identities. */
export function classifyBoardPrimitiveParts(geometry: ParsedBoardGlb, verifiedAssetSha256: string): ParsedBoardGlb {
  const model = mappings.models.find(model => model.glbSha256 === verifiedAssetSha256.toLowerCase())
  if (!model) return geometry
  const counts = new Map(model.parts.map(part => [part.nodeName, 0]))
  const batches = geometry.batches.map(batch => {
    if (batch.nodeName !== model.sourceNode) return batch
    const matches = model.parts.filter(part => batch.materialIndex >= part.materialRange[0] && batch.materialIndex <= part.materialRange[1])
    if (matches.length > 1) throw new Error('Phân nhóm linh kiện nguồn bị trùng; không gán nhãn model.')
    const part = matches[0]
    if (!part) return batch
    counts.set(part.nodeName, counts.get(part.nodeName)! + 1)
    // Preserve vertex, normal, index, material and draw order exactly.
    return { ...batch, nodeName: part.nodeName }
  })
  for (const part of model.parts) {
    if (counts.get(part.nodeName) !== part.materialRange[1] - part.materialRange[0] + 1) {
      throw new Error('Model không khớp tập thân linh kiện nguồn đã xác minh.')
    }
  }
  const affected = new Set([model.sourceNode, ...model.parts.map(part => part.nodeName)])
  const boxes = new Map<string, { min: [number, number, number]; max: [number, number, number] }>()
  for (const batch of batches) {
    if (!affected.has(batch.nodeName)) continue
    let box = boxes.get(batch.nodeName)
    if (!box) {
      box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }
      boxes.set(batch.nodeName, box)
    }
    for (let index = 0; index < batch.positions.length; index += 3) {
      for (let axis = 0; axis < 3; axis++) {
        const value = batch.positions[index + axis]
        box.min[axis] = Math.min(box.min[axis], value)
        box.max[axis] = Math.max(box.max[axis], value)
      }
    }
  }
  for (const part of model.parts) {
    const box = boxes.get(part.nodeName)!
    for (let axis = 0; axis < 3; axis++) {
      if (Math.abs(box.min[axis] * 1000 - part.boundsMm.min[axis]) > 0.001
        || Math.abs(box.max[axis] * 1000 - part.boundsMm.max[axis]) > 0.001) {
        throw new Error('Vùng thân linh kiện không khớp bằng chứng STEP/GLB nguồn.')
      }
    }
  }
  const derived: NodeBounds[] = [...boxes].map(([nodeName, box]) => {
    const center = box.min.map((value, axis) => (value + box.max[axis]) / 2) as [number, number, number]
    return { nodeName, ...box, center, radius: Math.hypot(...box.max.map((value, axis) => value - center[axis])) }
  })
  return { batches, nodeBounds: [...geometry.nodeBounds.filter(node => !affected.has(node.nodeName)), ...derived] }
}

export async function verifiedBoardGeometryHash(buffer: ArrayBuffer, expectedSha256: string): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('Chưa kiểm được SHA-256 nguồn model; không gán nhãn thân linh kiện.')
  const digest = await globalThis.crypto.subtle.digest('SHA-256', buffer)
  const actual = [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('')
  if (actual !== expectedSha256) throw new Error('SHA-256 model không khớp bằng chứng nguồn; chưa gán nhãn linh kiện.')
  return actual
}
