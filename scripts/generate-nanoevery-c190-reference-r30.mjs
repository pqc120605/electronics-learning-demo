import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { primitiveParts } from './make-primitive-part-glb.mjs'
import { writeGlb } from './glb-writer.mjs'

export const approvalSha256 = '4447f841dd6188c2b0a98fba1e1a99fcf04a469c995b87f58be54457f08aca65'
const proposalPath = 'docs/software/nanoevery-c190-reference-r30-proposal.json'
const asset = '/models/nanoevery-c190-reference-r30.glb'
const metadataPath = 'src/data/nanoEveryC190ReferenceR30.json'
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

function readLocked(read, { path, sha256 }) {
  const bytes = read(path)
  assert.equal(digest(bytes), sha256, path)
  return bytes
}

function linearColor(hex) {
  return hex.slice(1).match(/../g).map(channel => {
    const srgb = parseInt(channel, 16) / 255
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
  })
}

export function deriveNanoEveryC190R30(read = readFileSync) {
  const proposal = JSON.parse(readLocked(read, { path: proposalPath, sha256: approvalSha256 }))
  const registration = JSON.parse(readLocked(read, proposal.registration))
  const inputs = new Map(registration.sources.map(source => [source.path, readLocked(read, source)]))
  const baseAsset = registration.sources.find(source => source.path.endsWith('/arduino-nano-every.glb'))
  assert.ok(baseAsset)
  const lookup = JSON.parse(inputs.get('src/data/nanoEverySourceInspectionR25.json'))
  const geometry = proposal.referenceGeometry
  const boxes = []
  assert.equal(proposal.parts.length, 4)
  const parts = proposal.parts.map(part => {
    const source = registration.parts.find(item => item.reference === part.reference)
    const original = lookup.items.find(item => item.featureId === part.featureId)
    assert.ok(source && original && !original.nodeName && original.reference === source.reference)
    assert.deepEqual(original.pads, part.pads.map(({ terminal, net }) => ({ number: terminal, net })))
    assert.ok(['+X', '-Z'].includes(part.cathodeAxis))
    assert.equal(source.existingPrimitiveBoundsOverlaps.length, 0)
    const [x, z] = part.modelCentreMm
    const y = geometry.parentModelY + geometry.packageBaseOffsetFromPcb
    const rotated = part.cathodeAxis === '-Z'
    const primitives = geometry.primitives.map(primitive => {
      const [u, height, w] = primitive.centerUHeightW
      const [length, thickness, width] = primitive.sizeUHeightW
      const center = rotated ? [x + w, y + height, z - u] : [x + u, y + height, z + w]
      const size = rotated ? [width, thickness, length] : [length, thickness, width]
      boxes.push({ name: part.meshName, type: 'box', center, size, color: linearColor(primitive.srgb) })
      return { ...primitive, center, size }
    })
    const min = [0, 1, 2].map(axis => Math.min(...primitives.map(box => box.center[axis] - box.size[axis] / 2)))
    const max = [0, 1, 2].map(axis => Math.max(...primitives.map(box => box.center[axis] + box.size[axis] / 2)))
    for (const [i, value] of min.entries()) assert.ok(Math.abs(value - source.nominalBodyEnvelopeMm.min[i]) < 1e-8)
    for (const [i, value] of max.entries()) assert.ok(Math.abs(value - source.nominalBodyEnvelopeMm.max[i]) < 1e-8)
    return { ...part, primitives, boundsMm: { min, max } }
  })
  const overlay = writeGlb(primitiveParts(boxes), { rootName: 'nano-every-c190-r30', generator: 'Mạch Mở C190 R30 reference geometry',
    extras: { approvalSha256, sourceBaseSha256: baseAsset.sha256, physicalValidation: false } })
  const metadata = { approvalSha256, boardId: lookup.boardId, baseAssetPath: baseAsset.path.slice('public'.length),
    baseSha256: baseAsset.sha256, overlayAssetPath: asset, overlaySha256: digest(overlay),
    packageSource: proposal.package.primarySource, parts }
  return new Map([['public' + asset, overlay], [metadataPath, Buffer.from(JSON.stringify(metadata, null, 2) + '\n')]])
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [path, data] of deriveNanoEveryC190R30()) {
    if (process.argv.includes('--verify-only')) assert.ok(readFileSync(path).equals(data), path)
    else writeFileSync(path, data, { flag: 'wx' })
    console.log(JSON.stringify({ path, sha256: digest(data), bytes: data.length }))
  }
}
