import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import occtFactory from 'occt-import-js'
import { primitivesFromStepMesh } from './glb-writer.mjs'

const approval = '1c88c71a7ca715b251a706822821d807da798f2595e37afa5802c45b1b04987b'
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
async function verified(path, hash) {
  const bytes = await readFile(path)
  assert.equal(sha(bytes), hash, path)
  return bytes
}

function decode(glb) {
  assert.equal(glb.readUInt32LE(0), 0x46546c67)
  assert.equal(glb.readUInt32LE(4), 2)
  assert.equal(glb.readUInt32LE(8), glb.length)
  const end = 20 + glb.readUInt32LE(12)
  assert.equal(glb.readUInt32LE(16), 0x4e4f534a)
  assert.equal(glb.readUInt32LE(end + 4), 0x004e4942)
  return { json: JSON.parse(glb.subarray(20, end)), binaryChunk: glb.subarray(end) }
}

function encode(json, original, binaryChunk) {
  const data = Buffer.from(JSON.stringify(json))
  const length = Math.ceil(data.length / 4) * 4
  const head = Buffer.alloc(20 + length, 0x20)
  original.copy(head, 0, 0, 20)
  head.writeUInt32LE(head.length + binaryChunk.length, 8)
  head.writeUInt32LE(length, 12)
  data.copy(head, 20)
  return Buffer.concat([head, binaryChunk])
}

const { targets, sources } = JSON.parse(await verified('docs/software/arduino-source-individual-inspection-r23-proposal.json', approval))
// The queue preflight verifies the pre-implementation viewer snapshot. It is
// an integration constraint, not an input to the reproducible CAD transform.
await Promise.all(sources.filter(({ path }) => path !== 'src/lib/boardInspection.ts').map(({ path, sha256 }) => verified(path, sha256)))
const occt = await occtFactory()
const collect = node => [...node.meshes, ...node.children.flatMap(collect)]
const data = []
const outputs = []

for (const target of targets) {
  const { boardId, sourceStep, sourcePcb, derivedPcb, license, baseAsset, candidates, preservedGroupNode } = target
  const [source, original, licenseText] = await Promise.all([
    verified(sourceStep.path, sourceStep.sha256), verified(baseAsset.path, baseAsset.sha256), verified(license.path, license.sha256),
    verified(sourcePcb.path, sourcePcb.sha256), verified(derivedPcb.path, derivedPcb.sha256),
  ])
  const { json, binaryChunk } = decode(original)
  const model = occt.ReadStepFile(source, { linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.001, angularDeflection: 0.32 })
  assert.ok(model.success && model.root.children.length === 1, boardId)
  const sourceChildren = model.root.children[0].children
  const uniqueChild = name => {
    const matches = sourceChildren.filter(node => node.name === name)
    assert.equal(matches.length, 1, `${boardId}: ${name}`)
    return collect(matches[0])
  }
  const min = [Infinity, Infinity], max = [-Infinity, -Infinity]
  for (const i of uniqueChild('Board')) model.meshes[i].attributes.position.array.forEach((value, n) => {
    if (n % 3 === 2) return
    min[n % 3] = Math.min(min[n % 3], value)
    max[n % 3] = Math.max(max[n % 3], value)
  })
  const center = min.map((value, axis) => (value + max[axis]) / 2000)
  const node = json.nodes.find(node => node.name === preservedGroupNode)
  assert.ok(node && !node.children && Number.isInteger(node.mesh), boardId)
  const oldMesh = json.meshes[node.mesh]
  const ownership = new Map()
  for (const candidate of candidates) {
    assert.deepEqual(uniqueChild(candidate.reference), candidate.sourceMeshIndices)
    for (const index of candidate.sourceMeshIndices) {
      assert.ok(!ownership.has(index), `${boardId}: duplicate STEP mesh ${index}`)
      ownership.set(index, candidate.nodeName)
    }
  }
  const curveGroups = new Map(candidates.map(candidate => [candidate.nodeName, []]))
  const accessorBytes = index => {
    const accessor = json.accessors[index]
    const view = json.bufferViews[accessor.bufferView]
    assert.ok(!accessor.sparse && !accessor.byteOffset && !view.byteStride && view.buffer === 0)
    return binaryChunk.subarray(8 + view.byteOffset, 8 + view.byteOffset + view.byteLength)
  }
  let next = 0
  for (const index of [...ownership.keys()].sort((a, b) => a - b)) {
    const sourcePrimitives = primitivesFromStepMesh(model.meshes[index], (x, y, z) => [x, z, -y], undefined, [...center, 0])
    for (const { positions, normals, indices, color } of sourcePrimitives) {
      const primitive = oldMesh.primitives[next++]
      assert.ok(primitive && primitive.mode === 4, `${boardId}: primitive ${next}`)
      for (const [accessor, array] of [[primitive.attributes.POSITION, positions], [primitive.attributes.NORMAL, normals], [primitive.indices, indices]]) {
        assert.ok(accessorBytes(accessor).equals(Buffer.from(array.buffer, array.byteOffset, array.byteLength)), `${boardId}: primitive ${next}, accessor ${accessor}`)
      }
      const material = json.materials[primitive.material]
      assert.deepEqual(material.pbrMetallicRoughness, { baseColorFactor: [...color, 1], metallicFactor: 0.08, roughnessFactor: 0.72 })
      assert.equal(material.doubleSided, true)
      curveGroups.get(ownership.get(index)).push(primitive)
    }
  }
  assert.equal(next, oldMesh.primitives.length, `${boardId}: uncovered source primitives`)
  const childNodes = []
  const firstMesh = node.mesh
  delete node.mesh
  for (const [name, primitives] of curveGroups) {
    assert.ok(primitives.length && !json.nodes.some(node => node.name === name), `${boardId}: ${name}`)
    const mesh = childNodes.length ? json.meshes.length : firstMesh
    json.meshes[mesh] = { name, primitives }
    childNodes.push(json.nodes.length)
    json.nodes.push({ name, mesh })
  }
  node.children = childNodes
  json.asset.extras.sourceInspectionR23 = { approval, baseSha256: baseAsset.sha256 }
  const output = encode(json, original, binaryChunk)
  assert.ok(decode(output).binaryChunk.equals(binaryChunk), 'BIN chunk was altered')
  const sha256 = sha(output)
  const path = target.newAssetPath
  const noticeUrl = `/models/arduino-inspection-r23/${target.sku}.NOTICE.txt`
  const notice = Buffer.concat([Buffer.from(`Arduino ${target.sku} · ${target.sourceRevision}\nSTEP: ${sourceStep.publisherUrl}\nPCB: ${sourcePcb.publisherUrl}\nOriginal GLB SHA-256: ${baseAsset.sha256}\nR23: source-owned node names only; source geometry is unchanged.\n\n`), licenseText])
  outputs.push(['public' + path, output], ['public' + noticeUrl, notice])
  data.push({ boardId, revision: target.sourceRevision, approval, baseSha256: baseAsset.sha256, sha256,
    basePath: baseAsset.path.replace(/^public/, ''), assetUrl: `${path}?v=${sha256.slice(0, 12)}`, noticeUrl,
    groupId: target.preservedGroupId, groupNode: preservedGroupNode, sourcePrimitiveCount: next,
    items: candidates.map(({ sourceMeshIndices, ...candidate }) => candidate) })
  console.log(`${boardId}: ${candidates.length} groups / ${next} original primitives verified`)
}
await mkdir('public/models/arduino-inspection-r23', { recursive: true })
await Promise.all(outputs.map(([path, output]) => writeFile(path, output)))
await writeFile('src/data/arduinoSourceInspectionR23.json', JSON.stringify(data, null, 2) + '\n')
