import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { writeGlb } from './glb-writer.mjs'
import { primitiveParts } from './make-primitive-part-glb.mjs'
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const approvalSha256 = '8bce03b0a924b5b53b31e836bf8f985977f8652a9fa40adfe2c2e66bd5eb7a68'
export function deriveXiaoC3X4R35() {
  const proposalBytes = readFileSync('docs/software/xiao-c3-x4-footprint-reference-r35-proposal.json')
  assert.equal(hash(proposalBytes), approvalSha256)
  const proposal = JSON.parse(proposalBytes)
  for (const source of proposal.sources) assert.equal(hash(readFileSync(source.path)), source.sha256, source.path)
  const geometry = proposal.referenceGeometry
  const parts = primitiveParts([{ name: proposal.target.nodeName, type: 'box', center: geometry.centerXyzMm, size: geometry.sizeXyzMm,
    color: geometry.colorSrgb.map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4),
    metallic: geometry.metallic, roughness: geometry.roughness }])
  const assetPath = '/models/seeed-xiao-esp32-c3-x4-reference-r35.glb'
  const bytes = writeGlb(parts, { rootName: 'xiao-c3-x4-reference-r35', generator: 'Mạch Mở R35 footprint reference box', extras: { approvalSha256, physicalValidation: false } })
  const base = proposal.sources.find(item => item.path === 'public/models/seeed-xiao-esp32-c3.glb')
  const data = { approvalSha256, boardId: proposal.boardId, baseSha256: base.sha256, baseAssetPath: base.path.slice(6),
    assetPath, assetSha256: hash(bytes), featureId: proposal.target.featureId, nodeName: proposal.target.nodeName,
    boundsMm: geometry.boundsMm, source: proposal.publicSource.schematic,
    topArt: { center: geometry.centerXyzMm, size: geometry.sizeXyzMm, color: 'rgb(' + geometry.colorSrgb.map(value => Math.round(value * 255)).join(',') + ')' } }
  return new Map([['public' + assetPath, bytes], ['src/data/xiaoC3X4ReferenceR35.json', Buffer.from(JSON.stringify(data, null, 2) + '\n')]])
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) for (const [path, bytes] of deriveXiaoC3X4R35()) {
  if (process.argv.includes('--verify-only')) assert.ok(readFileSync(path).equals(bytes), path)
  else writeFileSync(path, bytes, { flag: process.argv.includes('--replace-output') ? 'w' : 'wx' })
  console.log(JSON.stringify({ path, sha256: hash(bytes) }))
}
