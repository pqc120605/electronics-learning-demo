import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createServer } from 'vite'

const { bindings } = JSON.parse(readFileSync('docs/software/loose-mandatory-open-contacts-r29-proposal.json'))

test('R29 rejects new restricted endpoints and keeps older violating wires recoverable', async () => {
  const vite = await createServer({ configFile: false, envDir: false, logLevel: 'silent', server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } })
  try {
    const [{ createEmptyFreestyleDoc, placePart }, { validateCircuitDoc }, { addWire, editWireEndpoint, setWireRole, removeWire }, { boardContactRuntimeIssue }, { boardPinConnectionIssue, boardPartPins }] = await Promise.all([
      '/src/lib/freestyle/freestyleCircuit.ts', '/src/lib/circuitDocV2.ts', '/src/lib/circuitDocEdits.ts',
      '/src/lib/nanoEveryUsbTestpointsR26.ts', '/src/lib/boardCircuitPins.ts',
    ].map(path => vite.ssrLoadModule(path)))
    const pin = (partId, pinId) => ({ kind: 'pin', partId, pinId })
    for (const { type, pinId, pad } of bindings) {
      const device = placePart(createEmptyFreestyleDoc(), type)
      const resistor = placePart(device.doc, 'resistor')
      const doc = resistor.doc
      const part = doc.parts.find(part => part.id === device.partId)
      const restricted = pin(part.id, pinId)
      const wire = { id: 'review-wire', role: 'signal', from: pin(resistor.partId, 'a'), to: pin(resistor.partId, 'b') }
      const connected = addWire(doc, wire).doc
      assert.notEqual(connected, doc)
      for (const end of ['from', 'to']) {
        const oldWire = { ...wire, [end]: restricted }
        for (const [original, changed] of [[doc, addWire(doc, oldWire)], [connected, editWireEndpoint(connected, wire.id, end, restricted)]]) {
          assert.equal(changed.doc, original, `${type}/${pinId}/${end}`)
          assert.ok(changed.issues.some(issue => issue.severity === 'error' && issue.message.includes(`pad ${pad}`)))
        }
        const other = end === 'from' ? 'to' : 'from'
        const legacy = { ...connected, wires: [oldWire] }
        const serialized = JSON.stringify(legacy)
        const issues = validateCircuitDoc(legacy)
        assert.ok(issues.some(issue => issue.severity === 'warning' && issue.message.includes(`pad ${pad}`)))
        assert.ok(issues.every(issue => issue.severity !== 'error'))
        assert.match(boardContactRuntimeIssue(legacy), /review-wire/)
        assert.equal(JSON.stringify(legacy), serialized)
        assert.deepEqual(setWireRole(legacy, wire.id, 'ground').doc.wires[0], { ...oldWire, role: 'ground' })
        assert.equal(editWireEndpoint(legacy, wire.id, other, wire[end]).doc.wires[0][end].pinId, pinId)
        const repaired = editWireEndpoint(legacy, wire.id, end, wire[end]).doc
        assert.equal(repaired.wires[0][end].pinId, wire[end].pinId)
        assert.equal(boardContactRuntimeIssue(repaired), undefined)
        assert.equal(boardContactRuntimeIssue(removeWire(legacy, wire.id).doc), undefined)
      }
      assert.match(boardPinConnectionIssue(part, pinId), /để hở/)
      assert.ok(boardPartPins(part).some(pin => pin.id === pinId))
    }
    const controls = [
      ['ref5025-r3', ['nc7']], ['hdc1080-r4', ['nc3', 'nc4']], ['lm4040-r3', ['nc3']],
      ['ds3231-r4', Array.from({ length: 8 }, (_, index) => `nc${index + 5}`)],
    ]
    for (const [type, pins] of controls) {
      const device = placePart(createEmptyFreestyleDoc(), type)
      const resistor = placePart(device.doc, 'resistor')
      assert.ok(device.partId && resistor.partId)
      const part = resistor.doc.parts.find(part => part.id === device.partId)
      for (const pinId of pins) {
        assert.equal(boardPinConnectionIssue(part, pinId), undefined)
        const attempt = addWire(resistor.doc, { id: 'control', from: pin(device.partId, pinId), to: pin(resistor.partId, 'a') })
        assert.notEqual(attempt.doc, resistor.doc, `${type}/${pinId}`)
        assert.equal(boardContactRuntimeIssue(attempt.doc), undefined)
      }
    }
  } finally { await vite.close() }
})
