import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { writeGlb } from './glb-writer.mjs'
import { primitiveParts } from './make-primitive-part-glb.mjs'

export const approvalSha256 = '82eb7c78fe12178da57243853b63632f5e2bc8d03b1f591ef059dece9d0f85ee'
const proposalPath = 'docs/research/2026-12-07-nanoevery-uart-updi-sot363-r32-proposal.json'
const overlayAssetPath = '/models/nanoevery-sot363-reference-r32.glb'
const topImagePath = '/board-reference/topview/arduino-nano-every-r32.png'
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

function readLocked({ path, sha256 }) {
  const bytes = readFileSync(path)
  assert.equal(digest(bytes), sha256, path)
  return bytes
}

function linearColor(hex) {
  return hex.slice(1).match(/../g).map(channel => {
    const srgb = parseInt(channel, 16) / 255
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
  })
}

export function deriveNanoEverySot363R32() {
  const proposal = JSON.parse(readLocked({ path: proposalPath, sha256: approvalSha256 }))
  const inputs = new Map([...proposal.lockedInputs, proposal.evidence].map(source => [source.path, readLocked(source)]))
  const lookup = JSON.parse(inputs.get('src/data/nanoEverySourceInspectionR25.json'))
  const base = inputs.get('public' + lookup.assetPath)
  const json = JSON.parse(base.subarray(20, 20 + base.readUInt32LE(12)))
  const aggregate = json.nodes.find(node => node.name === lookup.sourceNode)
  const sourceMaterials = json.meshes[aggregate.mesh].primitives.map(primitive => primitive.material)
  const { placement, publicSource } = proposal
  const removals = placement.removeOldFromDisplay.map(({ featureId, sourceNode, materialIndices }) => {
    const item = lookup.items.find(item => item.featureId === featureId)
    assert.equal(sourceNode, lookup.sourceNode)
    assert.deepEqual(item.materials, materialIndices)
    assert.ok(materialIndices.every(material => sourceMaterials.filter(value => value === material).length === 1))
    return { featureId, nodeName: item.nodeName, materialIndices }
  })
  const dnp = lookup.items.find(item => item.featureId === 'model-r20')
  assert.equal(dnp.population, 'explicit-source-DNP')
  assert.deepEqual(dnp.pads, [{ number: '1', net: 'TX_UPDI' }, { number: '2', net: 'UPDI' }])
  const parts = []
  const metadataParts = placement.parts.map(part => {
    const item = lookup.items.find(item => item.featureId === part.featureId)
    assert.equal(item.reference, part.reference)
    assert.deepEqual(item.pads, part.pads)
    const meshName = 'NanoEvery_R32_' + part.reference
    // Paint the nominally coplanar pin-1 dot before the package top. This keeps
    // the approved height while letting the dot win an equal-depth comparison.
    const primitives = [...part.generatorPrimitives].sort((a, b) =>
      Number(b.shape === 'cylinderY24') - Number(a.shape === 'cylinderY24'))
    const geometry = primitiveParts(primitives.map(primitive => {
      const [width, height, depth] = primitive.sizeMm
      assert.ok(['box', 'cylinderY24'].includes(primitive.shape))
      if (primitive.shape === 'cylinderY24') assert.equal(width, depth)
      return { name: meshName, type: primitive.shape === 'box' ? 'box' : 'cyl', center: primitive.centreMm,
        size: primitive.sizeMm, radius: width / 2, height, segments: 24, color: linearColor(primitive.srgb) }
    }))[0]
    const [ux, uz] = part.axisU
    const [wx, wz] = part.axisW
    assert.ok(Math.abs(ux * wz - uz * wx - 1) < 0.000002)
    const [cx, cz] = part.centreXzMm.map(value => value / 1000)
    const cy = placement.boardSurfaceYmm / 1000
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
    for (const primitive of geometry.primitives) {
      for (let offset = 0; offset < primitive.positions.length; offset += 3) {
        const [u, h, w] = primitive.positions.subarray(offset, offset + 3)
        const [nu, nh, nw] = primitive.normals.subarray(offset, offset + 3)
        primitive.positions.set([cx + u * ux + w * wx, cy + h, cz + u * uz + w * wz], offset)
        primitive.normals.set([nu * ux + nw * wx, nh, nu * uz + nw * wz], offset)
        for (let axis = 0; axis < 3; axis++) {
          const value = primitive.positions[offset + axis] * 1000
          min[axis] = Math.min(min[axis], value)
          max[axis] = Math.max(max[axis], value)
        }
      }
    }
    parts.push(geometry)
    return { reference: part.reference, featureId: part.featureId, meshName, mpn: part.manufacturerMPN,
      packageName: part.packageName, role: part.role, source: part.reference === 'R16' ? publicSource.r16 : publicSource.package,
      count: geometry.primitives.length, boundsMm: { min, max } }
  })
  const overlay = writeGlb(parts, { rootName: 'nano-every-sot363-r32', generator: 'Mạch Mở SOT363 R32 reference geometry',
    extras: { approvalSha256, sourceBaseSha256: lookup.sha256, physicalValidation: false } })
  const metadata = { approvalSha256, boardId: lookup.boardId, baseAssetPath: lookup.assetPath, baseSha256: lookup.sha256,
    overlayAssetPath, overlaySha256: digest(overlay), topImagePath, removals, parts: metadataParts }
  return new Map([['public' + overlayAssetPath, overlay], ['src/data/nanoEverySot363ReferenceR32.json', Buffer.from(JSON.stringify(metadata, null, 2) + '\n')]])
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [path, data] of deriveNanoEverySot363R32()) {
    if (process.argv.includes('--verify-only')) assert.ok(readFileSync(path).equals(data), path)
    else writeFileSync(path, data, { flag: process.argv.includes('--replace-output') ? 'w' : 'wx' })
    console.log(JSON.stringify({ path, sha256: digest(data), bytes: data.length }))
  }
}
