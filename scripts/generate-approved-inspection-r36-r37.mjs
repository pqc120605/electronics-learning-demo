import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const locked = ({ path, sha256 }) => {
  const bytes = readFileSync(path)
  assert.equal(hash(bytes), sha256.toLowerCase(), path)
  return JSON.parse(bytes)
}
export function deriveInspectionR36R37() {
  const r36Hash = '5cd4876f938197a8ed8efa37b6bf5fb93d8f0dfa7cba669a883e99b7818aa98c'
  const r37Hash = '34b9e985a99e63b62e15d616c1c7e369da280e96d49d5834d7d8da0dbfc39067'
  const r36 = locked({ path: 'docs/software/uno-r4-assembly-variant-r36-proposal.json', sha256: r36Hash })
  const audit = locked(r36.lockedAudit), lookup = locked(r36.lockedLookup)
  const targets = r36.targets.map(target => {
    for (const file of target.sourceFiles) assert.equal(hash(readFileSync(file.path)), file.sha256.toLowerCase(), file.path)
    const base = lookup.targets.find(row => row.boardId === target.boardId)
    const assembly = audit.results.find(row => row.boardId === target.boardId)
    assert.equal(assembly.sku, target.sku)
    for (const entry of target.entries) {
      const row = assembly.rows.find(row => row.featureId === entry.featureId)
      const item = base.items.find(item => item.featureId === entry.featureId)
      assert.equal(row.variant.kind, 1); assert.equal(row.variant.uniqueId, entry.sourceVariantId)
      assert.equal(row.bom, null); assert.equal(item.pads.length, entry.padCount)
      assert.equal(item.reference, entry.reference)
    }
    assert.equal(target.entries.length, assembly.rows.length)
    return { boardId: target.boardId, sku: target.sku, assetUrl: base.assetUrl,
      assetVersion: base.assetUrl.split('?v=')[1], revision: base.revision,
      featureIds: target.entries.map(entry => entry.featureId) }
  })
  const r37 = locked({ path: 'docs/software/xiao-s3-step-switch-roles-r37-proposal.json', sha256: r37Hash })
  for (const file of r37.lockedSources) assert.equal(hash(readFileSync(file.path)), file.sha256.toLowerCase(), file.path)
  const records = JSON.parse(readFileSync('src/data/xiaoS3SourceInspectionR27.json'))
  for (const entry of r37.entries) {
    const item = records.items.find(item => item.featureId === entry.featureId)
    assert.equal(item.nodeName, entry.nodeName); assert.deepEqual(item.occurrences, [entry.occurrence])
  }
  const outputs = [
    ['src/data/arduinoAssemblyVariantR36.json', { approvalSha256: r36Hash, targets }],
    ['src/data/xiaoS3SwitchRolesR37.json', { approvalSha256: r37Hash, boardId: r37.boardId,
      assetPath: records.assetPath, assetSha256: r37.assetSha256.toLowerCase(), entries: r37.entries }],
  ]
  return new Map(outputs.map(([path, data]) => [path, Buffer.from(JSON.stringify(data, null, 2) + '\n')]))
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [path, bytes] of deriveInspectionR36R37()) {
    if (process.argv.includes('--verify-only')) assert.ok(readFileSync(path).equals(bytes), path)
    else writeFileSync(path, bytes, { flag: process.argv.includes('--replace-output') ? 'w' : 'wx' })
    console.log(JSON.stringify({ path, sha256: hash(bytes) }))
  }
}
