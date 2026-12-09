import assert from 'node:assert/strict'
import {after,before,test} from 'node:test'
import {createServer} from 'vite'

let vite, edit, circuit
before(async()=>{
  vite=await createServer({logLevel:'silent',server:{middlewareMode:true,hmr:false}})
  ;[edit,circuit]=await Promise.all(['freestyleEditHistory','freestyleCircuit'].map(id=>vite.ssrLoadModule(`/src/lib/freestyle/${id}.ts`)))
})
after(async()=>{await vite?.close()})

test('group duplication is atomic and uses new part ids without copying wires',()=>{
  const {doc}=circuit.defaultFreestyleWorkspace('arduino-uno-r3','blink')
  const selected=doc.parts.filter(part=>part.type!=='board').map(part=>part.id)
  const added=edit.editParts(doc,selected,'duplicate')
  assert.equal(added.ids.length,2)
  assert.ok(added.ids.every(id=>!selected.includes(id)))
  assert.equal(added.doc.parts.length,doc.parts.length+2)
  assert.deepEqual(added.doc.wires,doc.wires)
  const rejected=edit.editParts(doc,selected,{column:-99,row:0})
  assert.ok(rejected.error)
  assert.equal(rejected.doc,doc)
})

test('group moves and rotations check the final footprints together', () => {
  const pin = (partId, pinId) => ({ kind: 'pin', partId, pinId })
  const addResistor = (doc, col) => {
    const result = circuit.placePart(doc, 'resistor', { col, row: 2 })
    assert.ok(result.partId, result.error)
    return result
  }
  const connect = (doc, first, second) => circuit.addFreestyleWire(doc, pin(first, 'b'), pin(second, 'a'))
  const mounts = doc => doc.parts.filter(part => part.type === 'resistor').map(part => [part.mount.col, part.mount.rotation])

  const first = addResistor(circuit.createEmptyFreestyleDoc(), 12)
  const reversed = circuit.rotatePart(first.doc, first.partId)
  assert.equal(reversed.error, undefined)
  const second = addResistor(reversed.doc, 9)
  const wired = connect(second.doc, first.partId, second.partId)
  const original = structuredClone(wired)
  const moved = edit.editParts(wired, [first.partId, second.partId], { column: 1, row: 0 })
  assert.equal(moved.error, undefined)
  assert.deepEqual(mounts(moved.doc), [[13, 180], [10, 0]])
  assert.deepEqual(moved.doc.wires, original.wires)
  assert.deepEqual(wired, original)

  const leading = addResistor(circuit.createEmptyFreestyleDoc(), 16)
  const trailing = addResistor(leading.doc, 8)
  const layout = connect(trailing.doc, leading.partId, trailing.partId)
  const rotated = edit.editParts(layout, [leading.partId, trailing.partId], 'rotate')
  assert.equal(rotated.error, undefined)
  assert.deepEqual(mounts(rotated.doc), [[16, 180], [8, 180]])
  assert.deepEqual(rotated.doc.wires, layout.wires)

  const blocker = addResistor(wired, 14)
  const rejected = edit.editParts(blocker.doc, [first.partId, second.partId], { column: 1, row: 0 })
  assert.ok(rejected.error)
  assert.equal(rejected.doc, blocker.doc)
})

test('undo/redo preserves snapshots and a new edit discards only future operations',()=>{
  const original=circuit.defaultFreestyleWorkspace('arduino-uno-r3','blink')
  let history=edit.emptyCircuitHistory()
  for(let i=0;i<34;i++) history=edit.recordCircuitEdit(history,original)
  assert.equal(history.past.length,30)
  const next={...original,doc:edit.editParts(original.doc,['led1'],'remove').doc}
  const undone=edit.takeCircuitHistory(history,next,'undo')
  assert.equal(undone.entry.doc,original.doc)
  const redone=edit.takeCircuitHistory(undone.history,original,'redo')
  assert.equal(redone.entry.doc,next.doc)
  assert.equal(edit.recordCircuitEdit(undone.history,original).future.length,0)
  assert.ok(!Object.hasOwn(undone.entry,'code'))
})

test('seating history restores its pin map atomically without retaining or replacing user code',()=>{
  const original=circuit.workspaceWithFreestyleBoard(circuit.blankFreestyleWorkspace(),'esp32-s3-devkitc-1')
  const before={...original,pinMap:{...original.pinMap,ledOut:4}}
  const after={...original,pinMap:{...original.pinMap,ledOut:6},code:'custom code'}
  const previous=edit.recordCircuitEdit(edit.emptyCircuitHistory(),before)
  const undo=edit.takeCircuitHistory(previous,after,'undo')
  assert.deepEqual(undo.entry.pinMap,before.pinMap)
  assert.notEqual(undo.entry.pinMap,before.pinMap)
  assert.ok(!Object.hasOwn(undo.entry,'code'))
  const redo=edit.takeCircuitHistory(undo.history,before,'redo')
  assert.deepEqual(redo.entry.pinMap,after.pinMap)
  assert.ok(!Object.hasOwn(redo.entry,'code'))
})
