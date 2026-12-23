import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let vite, layout, registry, parts, netIndex
before(async () => {
  vite = await createServer({ configFile: false, envDir: false, logLevel: 'silent',
    server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } })
  const load = path => vite.ssrLoadModule('/src/' + path + '.ts')
  ;({ layoutSchematicV2: layout } = await load('lib/schematicLayoutV2'))
  ;({ componentRegistry: registry } = await load('data/componentRegistry'))
  ;({ createNetIndexV2: netIndex } = await load('lib/circuitNetsV2'))
  parts = await load('lib/freestyle/freestyleCircuit')
})
after(async () => { await vite?.close() })

function check(doc) {
  const unchanged = structuredClone(doc)
  const sheet = layout(doc)
  assert.deepEqual(doc, unchanged)
  assert.deepEqual(sheet.diagnostics.filter(d => ['UNSUPPORTED_SYMBOL','UNRESOLVED_ENDPOINT'].includes(d.code)), [])
  const graph = netIndex(doc, registry)
  for (const net of sheet.nets) {
    const source = graph.netOf(net.key)
    assert.deepEqual(new Set(net.endpoints), source.endpoints)
    assert.deepEqual(new Set(net.wireIds), source.wireIds)
  }
  assert.deepEqual(sheet.nets.flatMap(n => n.wireIds).sort(), doc.wires.map(w => w.id).sort())
  return sheet
}

test('every placed catalog variant keeps its actual pin IDs without overlapping terminals', () => {
  let count = 0, terminals = 0
  for (const def of registry.filter(d => d.catalogId && !['board','breadboard'].includes(d.id))) {
    const { doc, partId } = parts.placePart(parts.createEmptyFreestyleDoc(), def.id)
    assert.ok(partId, def.id)
    const p = check(doc).parts.find(item => item.partId === partId)
    assert.deepEqual(p.terminals.map(t => t.key).sort(), def.pins.map(pin => partId + ':' + pin.id).sort())
    assert.equal(new Set(p.terminals.map(t => t.x + ':' + t.y)).size, def.pins.length)
    assert.ok(p.terminals.every(t => t.label && !t.label.includes('undefined')))
    count++; terminals += p.terminals.length
  }
  assert.ok(count >= 108 && terminals >= 1049, count + ' parts / ' + terminals + ' terminals')
})

test('direction, contact pairing, module sides and polarity agree with the terminal IDs', () => {
  for (const [type, sides] of Object.entries({
    'limit-switch': [['com'], ['no', 'nc']], 'slide-switch': [['common'], ['a', 'b']],
    transistor: [['base'], ['collector', 'emitter']], battery: [['positive'], ['negative']],
    capacitor: [['plus'], ['minus']], ultrasonic: [['trig', 'vcc'], ['echo', 'gnd']],
    relay: [['in', 'vcc', 'gnd'], ['com', 'no', 'nc']],
  })) {
    const { doc, partId } = parts.placePart(parts.createEmptyFreestyleDoc(), type)
    const part = check(doc).parts.find(p => p.partId === partId)
    for (const [index, expected] of sides.entries()) {
      const terminals = part.terminals.filter(t => index ? t.x > part.x : t.x < part.x)
      assert.deepEqual(terminals.sort((a,b) => a.y-b.y).map(t => t.key.split(':').at(-1)), expected)
    }
  }
})

test('former fallback samples have real symbols but unknown components still report diagnostics', () => {
  for (const sample of ['ultrasonic','servo-pulse','motor','relay-led']) {
    const { doc } = parts.freshFreestyleSampleWorkspace('esp32-devkit', sample)
    const sheet = check(doc)
    assert.ok(sheet.parts.length > 1)
    for (const a of sheet.parts) for (const b of sheet.parts) {
      if (a !== b) assert.ok(Math.abs(a.x-b.x) > (a.width+b.width)/2 || Math.abs(a.y-b.y) > (a.height+b.height)/2)
    }
  }
  const unknown = parts.createEmptyFreestyleDoc()
  unknown.parts.push({ id: 'missing', type: 'missing-part', mount: { kind:'bench', lane:'right', order:7 } })
  assert.ok(layout(unknown).diagnostics.some(d => d.code === 'UNSUPPORTED_SYMBOL' && d.partId === 'missing'))
})


test('KW11 educational anchors coincide with the three mesh faces, project and preserve saved nets', async () => {
  const { readFile } = await import('node:fs/promises')
  const { createHash } = await import('node:crypto')
  const { getComponentMeshForCatalog } = await vite.ssrLoadModule('/src/data/componentModels.ts')
  const { projectTopViewPoint } = await vite.ssrLoadModule('/src/lib/boardTopView.ts')
  const mesh = getComponentMeshForCatalog('limit-switch')
  const bytes = await readFile('public' + mesh.file)
  assert.equal(mesh.sha256, 'f4579ec8ddcec992543ab331a439994ab1814e04a49bc13e7f8088bd69ac006b')
  assert.equal(createHash('sha256').update(bytes).digest('hex'), mesh.sha256)
  const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'))
  const image = JSON.parse(await readFile('src/data/componentTopViews.json', 'utf8'))[mesh.sha256]
  const placed = parts.placePart(parts.createEmptyFreestyleDoc(), 'limit-switch')
  let doc = placed.doc
  const ids = ['com', 'no', 'nc']
  assert.deepEqual(Object.keys(mesh.pinsMm), ids)
  for (const [i, pinId] of ids.entries()) {
    const node = gltf.nodes.find(n => n.name === 'tab' + i)
    const {min,max} = gltf.accessors[gltf.meshes[node.mesh].primitives[0].attributes.POSITION]
    const face = min.map((v,j) => j === 1 ? max[j] : (v+max[j])/2)
    const anchor = mesh.pinsMm[pinId]
    face.forEach((v,j) => assert.ok(Math.abs(v*1000 - anchor[j]) < 0.0001, pinId + ':' + j))
    const p = projectTopViewPoint(image.boundsMm, {x:0,y:0,width:image.width,height:image.height}, anchor)
    assert.ok(p && p.x > 0 && p.y > 0 && p.x < image.width && p.y < image.height)
    doc = parts.addFreestyleWire(doc, {kind:'pin',partId:placed.partId,pinId}, {kind:'hole',holeId:'bb1:'+(i+1)+'a'})
  }
  assert.equal(doc.wires.length, 3)
  const loaded = JSON.parse(JSON.stringify(doc))
  const sheet = check(loaded)
  assert.deepEqual(loaded.wires, doc.wires)
  for (const [i,id] of ids.entries()) {
    const net = sheet.nets.find(n => n.endpoints.includes(placed.partId + ':' + id))
    assert.deepEqual(net.wireIds, [doc.wires[i].id])
    assert.ok(net.holes.includes('bb1:'+(i+1)+'a'))
  }
})
