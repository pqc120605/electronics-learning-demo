import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let server, reference, lessons, circuits, nets, mounts, documents
before(async () => {
  server = await createServer({ configFile: 'vite.config.ts', logLevel: 'silent', server: { middlewareMode: true } })
  ;[reference, lessons, circuits, nets, mounts, documents] = await Promise.all([
    '/src/data/lessonReferenceDocs.ts', '/src/data/builderLessons.ts', '/src/data/lessonCircuits.ts',
    '/src/lib/circuitNetsV2.ts', '/src/lib/mountResolve.ts', '/src/lib/circuitDocV2.ts',
  ].map(path => server.ssrLoadModule(path)))
})
after(() => server?.close())

const editable = ['blink', 'button-led']
const pinKey = end => `${end.partId}:${end.pinId}`

/** Groups of lesson pins that are joined, written as sorted text so both views can be compared. */
function lessonGroups(wires) {
  const parent = new Map()
  const root = key => { if (!parent.has(key)) parent.set(key, key); const up = parent.get(key); return up === key ? key : root(up) }
  for (const wire of wires) parent.set(root(pinKey(wire.from)), root(pinKey(wire.to)))
  const groups = new Map()
  for (const key of parent.keys()) groups.set(root(key), [...groups.get(root(key)) ?? [], key])
  return [...groups.values()].map(group => group.sort().join(' ')).sort()
}

function docGroups(doc, pins) {
  const index = nets.createNetIndexV2(doc), groups = new Map()
  for (const key of pins) {
    const net = index.netOf(key)?.key ?? `alone:${key}`
    groups.set(net, [...groups.get(net) ?? [], key])
  }
  return [...groups.values()].map(group => group.sort().join(' ')).sort()
}

test('every lesson has a breadboard circuit', () => {
  for (const lesson of lessons.builderLessons)
    assert.equal(Boolean(reference.getLessonReferenceDoc(lesson.id)), !editable.includes(lesson.id), lesson.id)
})

test('breadboard nets equal the lesson wiring, pin for pin', () => {
  for (const lesson of lessons.builderLessons.filter(item => !editable.includes(item.id))) {
    const { wires, placed } = circuits.circuitForLesson(lesson.id), doc = reference.getLessonReferenceDoc(lesson.id)
    const pins = new Set(wires.flatMap(wire => [pinKey(wire.from), pinKey(wire.to)]))
    assert.deepEqual(docGroups(doc, pins), lessonGroups(wires), lesson.id)
    for (const part of doc.parts) assert.equal(placed.find(item => item.id === part.id)?.type, part.type, `${lesson.id} ${part.id}`)
  }
})

test('every leg and wire end has its own hole', () => {
  for (const lesson of lessons.builderLessons.filter(item => !editable.includes(item.id))) {
    const doc = reference.getLessonReferenceDoc(lesson.id)
    for (const part of doc.parts) {
      const others = { ...doc, parts: doc.parts.filter(item => item !== part), wires: [] }
      const result = mounts.canMount(part, part.mount, others)
      assert.ok(result.ok, `${lesson.id} ${part.id}: ${result.reason}`)
    }
    const used = mounts.occupancy(doc, 'freestyle')
    for (const [hole, use] of Object.entries(used))
      assert.ok(use.legs.length + use.wireEndpoints.length <= 1, `${lesson.id} ${hole} is used twice`)
    const errors = documents.validateCircuitDoc(doc)
    assert.deepEqual((Array.isArray(errors) ? errors : errors.errors ?? []).filter(item => (item.severity ?? 'error') === 'error'), [], lesson.id)
  }
})

test('resistor values match the lesson', () => {
  const ohm = { '1 kΩ': 1000, '2 kΩ': 2000, '10 kΩ': 10_000, '220 Ω': 220 }
  for (const lesson of lessons.builderLessons.filter(item => !editable.includes(item.id)))
    for (const part of circuits.circuitForLesson(lesson.id).placed.filter(item => item.type === 'resistor' && item.value))
      assert.equal(reference.getLessonReferenceDoc(lesson.id).parts.find(item => item.id === part.id)?.value?.ohm, ohm[part.value], `${lesson.id} ${part.id}`)
})
