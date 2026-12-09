import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'

const sha = value => createHash('sha256').update(value).digest('hex')
const approvals = {
  'adafruit-source-subpart-inspection-r24': '32917ee130614d849277171425da98b07b1a395c877524711898466e36052ce3',
  'nanoevery-source-inspection-r25-2': '8c4a01812b60558a9c780842f07167ae717f42b1df876195ceeae19e0458cbc2',
  'xiao-s3-step-connector-inspection-r27': '8eb20b0ccbef079359ae1047472e99d096b2da755ccbd80f3fc39a0cffe5f3ba',
}
async function checked(path, expected) {
  const bytes = await readFile(path)
  assert.equal(sha(bytes), expected, path)
  return bytes
}
async function proposal(name) {
  const approval = approvals[name]
  return { ...JSON.parse(await checked(`.tmp/${name}-proposal.json`, approval)), approval }
}
async function source(asset, node) {
  const buffer = await checked(asset.path, asset.sha256)
  const end = 20 + buffer.readUInt32LE(12)
  const json = JSON.parse(buffer.subarray(20, end))
  const matches = json.nodes.filter(entry => entry.name === node)
  assert.equal(matches.length, 1, node)
  const primitives = json.meshes[matches[0].mesh].primitives
  assert.equal(new Set(primitives.map(p => p.material)).size, primitives.length, node)
  function bytes(index) {
    const a = json.accessors[index], v = json.bufferViews[a.bufferView]
    assert.ok(!a.sparse && !a.byteOffset && !v.byteStride && v.buffer === 0)
    const offset = end + 8 + v.byteOffset
    return buffer.subarray(offset, offset + v.byteLength)
  }
  function verify(index, expected) {
    const p = primitives[index]
    assert.equal(sha(bytes(p.attributes.POSITION)), expected.positions, `${node} ${index} POSITION`)
    assert.equal(sha(bytes(p.attributes.NORMAL)), expected.normals, `${node} ${index} NORMAL`)
    assert.equal(sha(bytes(p.indices)), expected.indices, `${node} ${index} indices`)
    return p.material
  }
  return { assetPath: asset.path.replace(/^public/, ''), sha256: asset.sha256, primitives, json, verify }
}
function validateGroups(groups, count) {
  const materials = groups.flatMap(item => item.materials)
  assert.equal(new Set(groups.map(item => item.nodeName)).size, groups.length)
  assert.equal(materials.length, count)
  assert.equal(new Set(materials).size, count)
}
const r24 = await proposal('adafruit-source-subpart-inspection-r24')
const adafruit = []
for (const target of r24.targets) {
  const { boardId, revision, baseGlb, sourceNode, assignments, components, legacyGroupFeatureId } = target
  const model = await source(baseGlb, sourceNode)
  assert.equal(model.primitives.length, target.sourcePrimitiveCount)
  for (const a of assignments) assert.equal(model.verify(a.primitiveIndex, a.bufferHashes), a.materialIndex)
  const items = components.map(({ nodeName, existingFeatureId, reference, materialIndices, sourceOccurrence }) => {
    const materials = assignments.filter(a => a.inspectionNodeName === nodeName).map(a => a.materialIndex)
    assert.deepEqual(materials, materialIndices)
    return { featureId: existingFeatureId, reference, nodeName, materials, sourceOccurrence }
  })
  validateGroups(items, model.primitives.length)
  adafruit.push({ boardId, revision, approval: r24.approval, assetPath: model.assetPath, sha256: model.sha256,
    sourceNode, groupId: legacyGroupFeatureId, items })
}

const r25 = await proposal('nanoevery-source-inspection-r25-2')
const nanoModel = await source(r25.target.baseGLB, r25.target.sourceSMTNode)
assert.equal(nanoModel.primitives.length, r25.target.sourceSMTPrimitiveCount)
const nanoItems = r25.components.map(({ reference, featureId, nodeName, sourceValuePackage, sourcePopulation, sourcePlacementMm, sourceRotationDeg, pads, existingSMTPrimitives }) => ({
  reference, featureId, nodeName, value: sourceValuePackage, population: sourcePopulation, sourcePlacementMm, sourceRotationDeg,
  pads: pads.map(({ number, net }) => ({ number, net })), materials: existingSMTPrimitives.map(({ index, actualBoundsMm }) => {
    const p = nanoModel.primitives[index]
    const box = nanoModel.json.accessors[p.attributes.POSITION]
    for (const end of ['min','max']) assert.ok(box[end].every((n, axis) => Math.abs(n * 1000 - actualBoundsMm[end][axis]) < 0.00001), `${reference} ${index} bounds`)
    return p.material
  }),
}))
const nanoGroups = nanoItems.filter(item => item.materials.length)
validateGroups(nanoGroups, nanoModel.primitives.length)
assert.deepEqual(nanoGroups.map(item => item.featureId), r25.groupCompatibility.members)
assert.equal(nanoItems.length, 52)
assert.equal(nanoItems.flatMap(item => item.pads).length, 216)
const nano = { boardId: r25.target.boardId, revision: r25.target.revision, approval: r25.approval,
  assetPath: nanoModel.assetPath, sha256: nanoModel.sha256, sourceNode: r25.target.sourceSMTNode, groupId: r25.groupCompatibility.featureId,
  items: nanoItems }

const r27 = await proposal('xiao-s3-step-connector-inspection-r27')
const xiaoNode = 'CAD_GEOMETRY_UNIDENTIFIED'
const xiaoModel = await source(r27.existingWebModel, xiaoNode)
const xiaoItems = r27.groups.map(({ featureId, label, role, sourceInstance, assemblyOccurrences, occurrenceEntityId, meshes }) => ({
  featureId, nodeName: featureId, label, role, sourceInstance,
  occurrences: assemblyOccurrences ?? [occurrenceEntityId],
  materials: meshes.flatMap(mesh => mesh.primitives.map(p => xiaoModel.verify(p.primitiveIndex, { positions: p.positionsSha256, normals: p.normalsSha256, indices: p.indicesSha256 }))),
}))
assert.deepEqual(xiaoItems.map(item => item.materials.length), [24, 5, 5])
validateGroups(xiaoItems, xiaoModel.primitives.length)
const xiao = { boardId: r27.boardId, revision: 'STEP XIAO-ESP32S3 v2 · lắp ráp XIAO ESP32-S3 (Sense)', approval: r27.approval,
  assetPath: xiaoModel.assetPath, sha256: xiaoModel.sha256, sourceNode: xiaoNode, groupId: r27.oldGroupId, items: xiaoItems }

for (const [file, data] of Object.entries({ adafruitSourceInspectionR24: adafruit, nanoEverySourceInspectionR25: nano, xiaoS3SourceInspectionR27: xiao })) {
  await writeFile(`src/data/${file}.json`, JSON.stringify(data, null, 2) + '\n')
}
console.log('R24: 318 original primitives; R25.2: 105 originals and 216 literal pad rows; R27: 34 originals')
