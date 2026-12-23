import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { writeGlb } from './glb-writer.mjs'
import { primitiveParts } from './make-primitive-part-glb.mjs'
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const approvalSha256 = '61a18e93d93aa8eb4a695d9a3179b4b34bbd242e1ca11df080c97c7c95836f25'
const locked = (path, sha256) => { const bytes = readFileSync(path); assert.equal(hash(bytes), sha256.toLowerCase(), path); return bytes }
export function deriveNanoEveryR31() {
  const proposal = JSON.parse(locked('docs/software/nanoevery-usb-reset-reference-r31-proposal.json', approvalSha256))
  const registration = JSON.parse(locked(proposal.evidence.registration, proposal.evidence.sha256))
  for (const source of registration.sourcesLocked) locked(source.path, source.sha256)
  const lookup = JSON.parse(readFileSync('src/data/nanoEverySourceInspectionR25.json'))
  const parts = [], overlayParts = []
  for (const item of proposal.geometry.parts) {
    const existing = lookup.items.find(part => part.featureId === item.featureId)
    assert.equal(existing.reference, item.reference); assert.equal(existing.nodeName, null)
    const meshName = 'REFERENCE_R31_' + item.reference
    const [ux, uz] = item.axisU, [wx, wz] = item.axisW, [cx, cz] = item.modelCentreXzMm
    assert.equal(ux * wz - uz * wx, 1)
    const primitives = item.primitives.map(part => {
      assert.ok(['box', 'cylinderY24'].includes(part.shape))
      const [u, h, w] = part.centreMm, [su, sh, sw] = part.sizeMm
      const center = [cx + u * ux + w * wx, proposal.evidence.pcbSurfaceYmm + h, cz + u * uz + w * wz]
      const size = [Math.abs(su * ux) + Math.abs(sw * wx), sh, Math.abs(su * uz) + Math.abs(sw * wz)]
      return { center, size, color: part.srgb, ...(part.shape === 'cylinderY24' ? { shape: 'ellipse' } : {}) }
    })
    const geometry = primitiveParts(primitives.map(part => ({ name: meshName, type: part.shape === 'ellipse' ? 'cyl' : 'box',
      center: part.center, size: part.size, radius: part.size[0] / 2, height: part.size[1], segments: 24,
      color: part.color.slice(1).match(/../g).map(channel => { const value = parseInt(channel, 16) / 255; return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4 }) })))[0]
    const boundsMm = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }
    for (const primitive of geometry.primitives) for (let index = 0; index < primitive.positions.length; index++) {
      const axis = index % 3, value = primitive.positions[index] * 1000
      boundsMm.min[axis] = Math.min(boundsMm.min[axis], value); boundsMm.max[axis] = Math.max(boundsMm.max[axis], value)
    }
    overlayParts.push(geometry)
    parts.push({ reference: item.reference, featureId: item.featureId, meshName, mpn: item.mpn, package: item.package, role: item.role, boundsMm, primitives })
  }
  const overlayAssetPath = '/models/nanoevery-usb-reset-reference-r31.glb'
  const bytes = writeGlb(overlayParts, { rootName: 'nanoevery-reference-r31', generator: 'Mạch Mở R31 authored visual reference', extras: { approvalSha256, physicalValidation: false } })
  const data = { approvalSha256, boardId: lookup.boardId, baseAssetPath: lookup.assetPath, baseSha256: lookup.sha256,
    overlayAssetPath, overlaySha256: hash(bytes), source: proposal.evidence.sources[0], parts }
  return new Map([['public' + overlayAssetPath, bytes], ['src/data/nanoEveryReferenceR31.json', Buffer.from(JSON.stringify(data, null, 2) + '\n')]])
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) for (const [path, bytes] of deriveNanoEveryR31()) {
  if (process.argv.includes('--verify-only')) assert.ok(readFileSync(path).equals(bytes), path)
  else writeFileSync(path, bytes, { flag: process.argv.includes('--replace-output') ? 'w' : 'wx' })
  console.log(JSON.stringify({ path, sha256: hash(bytes) }))
}
