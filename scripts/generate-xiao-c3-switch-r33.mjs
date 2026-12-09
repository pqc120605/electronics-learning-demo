import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { writeGlb } from './glb-writer.mjs'
import { primitiveParts } from './make-primitive-part-glb.mjs'

const proposalPath = 'docs/software/2026-12-08-xiao-c3-switch-reference-bodies-r33-proposal.json'
const approvalSha256 = 'abf21d1b3730b6d56a87d270e63e894389f0a25be393909d6579a35fcbfcd982'
const basePath = '/models/seeed-xiao-esp32-c3.glb'
const outputPath = '/models/seeed-xiao-esp32-c3-switch-reference-r33.glb'
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const toCssColor = rgb => 'rgb(' + rgb.map(channel => Math.round(channel * 255)).join(',') + ')'

export function deriveR33Artifacts(proposalBytes = readFileSync(proposalPath)) {
  assert.equal(digest(proposalBytes), approvalSha256, 'R33 approval SHA mismatch')
  const proposal = JSON.parse(proposalBytes)
  for (const input of proposal.sources) assert.equal(digest(readFileSync(input.path)), input.sha256, input.path)
  const baseSha256 = digest(readFileSync('public' + basePath))
  const inventory = JSON.parse(readFileSync('src/data/seeed-xiao-esp32c3.inventory.json'))
  assert.equal(inventory.boardId, proposal.boardId)
  assert.equal(inventory.modelSha256, baseSha256)

  const { housing, cap, totalTopYmm } = proposal.geometry
  const [width, depth] = housing.sizeXzMm
  const capBaseY = housing.bottomYmm + housing.heightMm
  assert(Math.abs(capBaseY + cap.heightMm - totalTopYmm) < 1e-6)
  const specs = []
  const parts = proposal.targets.map(({ reference, featureId, nodeName, centerXzMm, kicadRotationDeg, maxEnvelopeXzMm }) => {
    const source = inventory.components.find(component => component.reference === reference)
    assert.equal(source.value, proposal.sourceMpn)
    assert.equal(source.side, 'front')
    assert.equal(source.has3dBody, false)
    assert.deepEqual([source.x, source.y, source.rotation], [...centerXzMm, kicadRotationDeg])
    const [x, z] = centerXzMm
    const bodyCenter = [x, housing.bottomYmm + housing.heightMm / 2, z]
    const capCenter = [x, capBaseY + cap.heightMm / 2, z]
    specs.push({ name: nodeName, type: 'box', center: bodyCenter, size: [width, housing.heightMm, depth], color: housing.colorSrgb })
    specs.push({ name: nodeName, type: 'cyl', center: capCenter, radius: cap.diameterMm / 2,
      height: cap.heightMm, axis: 'y', segments: cap.sides, color: cap.colorSrgb })
    return {
      reference, featureId, nodeName,
      boundsMm: { min: [maxEnvelopeXzMm.min[0], housing.bottomYmm, maxEnvelopeXzMm.min[1]], max: [maxEnvelopeXzMm.max[0], totalTopYmm, maxEnvelopeXzMm.max[1]] },
      primitives: [
        { center: bodyCenter, size: [width, housing.heightMm, depth], color: toCssColor(housing.colorSrgb) },
        { center: capCenter, size: [cap.diameterMm, cap.heightMm, cap.diameterMm], color: toCssColor(cap.colorSrgb), shape: 'ellipse' },
      ],
    }
  })
  const glb = writeGlb(primitiveParts(specs), {
    rootName: 'xiao-c3-switch-bodies-r33',
    generator: 'Mạch Mở XIAO C3 switch reference bodies R33',
    extras: { revision: proposal.id, approvalSha256, baseSha256, physicalValidation: false },
  })
  const meta = {
    boardId: proposal.boardId, approvalSha256, basePath, baseSha256,
    path: outputPath, sha256: digest(glb), source: proposal.publicSources.dealonFamilyDrawing, parts,
  }
  return new Map([
    ['public' + outputPath, glb],
    ['src/data/xiaoC3SwitchReferenceBodiesR33.json', Buffer.from(JSON.stringify(meta, null, 2) + '\n')],
  ])
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const verify = process.argv.includes('--verify-only')
  for (const [path, bytes] of deriveR33Artifacts()) {
    if (verify) assert(readFileSync(path).equals(bytes), 'R33 output differs from approved derivation: ' + path)
    else writeFileSync(path, bytes)
    console.log(path, digest(bytes))
  }
}
