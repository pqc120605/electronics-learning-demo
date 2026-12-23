import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, sep } from 'node:path'
import { before, after, test } from 'node:test'
import { createServer } from 'vite'

let server, inspect, parse, classify, load, loadGeometry, sourceGeometry
before(async () => {
  server = await createServer({ configFile: 'vite.config.ts', envDir: false, logLevel: 'silent', server: { middlewareMode: true } })
  inspect = await server.ssrLoadModule('/src/lib/boardInspection.ts')
  parse = (await server.ssrLoadModule('/src/components/board/glbParser.ts')).parseBoardGlb
  classify = (await server.ssrLoadModule('/src/lib/boardPrimitiveParts.ts')).classifyBoardPrimitiveParts
  load = (await server.ssrLoadModule('/src/lib/boardCatalogModels.ts')).loadBoardCatalogModel
  loadGeometry = (await server.ssrLoadModule('/src/components/board/loadBoardGeometry.ts')).loadBoardGeometry
  sourceGeometry = await server.ssrLoadModule('/src/lib/sourcePrimitiveInspection.ts')
})
after(async () => { await server?.close() })
const snapshot = JSON.parse(readFileSync('docs/research/2026-11-29-bench-full-pin-inspection-r1-snapshot.json'))
const inspectedGeometry = bytes => classify(parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)), createHash('sha256').update(bytes).digest('hex'))
const partitionedSource = new Map(['arduinoSourceInspectionR23', 'adafruitSourceInspectionR24', 'nanoEverySourceInspectionR25', 'xiaoS3SourceInspectionR27']
  .flatMap(file => JSON.parse(readFileSync(`src/data/${file}.json`))).map(source => [source.boardId, source]))
const nanoEveryR32 = JSON.parse(readFileSync('src/data/nanoEverySot363ReferenceR32.json'))
const nanoEveryR31 = JSON.parse(readFileSync('src/data/nanoEveryReferenceR31.json'))

test('Blue Pill boot and SWD descriptions separate MCU facts from unbound connector pads',async()=>{
  const model=await load('stm32-blue-pill-f103')
  const boot=model.features.find(feature=>feature.id==='component-j4'),swd=model.features.find(feature=>feature.id==='component-j5')
  assert.ok(boot&&swd)
  assert.match(boot.technicalRole,/BOOT0\s*=\s*1.*BOOT1\s*=\s*0/)
  assert.match(boot.technicalRole,/USART1/)
  assert.match(boot.technicalRole,/chưa xác minh.*J4/i)
  assert.match(swd.technicalRole,/SWDIO.*PA13/)
  assert.match(swd.technicalRole,/SWCLK.*PA14/)
  assert.match(swd.technicalRole,/chưa.*(gán|xác minh)/i)
  for(const feature of [boot,swd]){assert.equal(feature.roleEvidence,'unverified');assert.equal(feature.placementEvidence,'principle')}
  const urls=model.audit.sourceRefs.map(ref=>ref.url)
  assert.ok(urls.includes('https://www.st.com/resource/en/datasheet/stm32f103c8.pdf'))
  assert.ok(urls.includes('https://www.st.com/resource/en/application_note/cd00167594-stm32-microcontroller-system-memory-boot-mode-stmicroelectronics.pdf'))
  const pinModule=await server.ssrLoadModule('/src/lib/boardCircuitPins.ts')
  const unresolved=pinModule.getBenchBoardProfile('stm32-blue-pill-f103').pins.filter(pin=>/^aux-j[45]-/.test(pin.id))
  assert.equal(unresolved.length,10)
  for(const pin of unresolved){assert.equal(pinModule.canWireBoardPin(pin),false);assert.equal(pin.inspectionOnly,true);assert.equal(pin.role,'unresolved')}
})

test('source identities explain passive and crystal types without claiming their circuit role',async()=>{
  for(const id of ['adafruit-qtpy-esp32-c3-5405','adafruit-feather-esp32-s3-5323','adafruit-feather-esp32-s3-tft-5483']){
    const model=await load(id)
    const checks=id.includes('qtpy')?[['C8','Tụ điện'],['R5','Điện trở'],['Y1','Thạch anh']]:[['R3','Mạng điện trở'],['CHG','LED SMD'],['D3','LED SMD']]
    for(const [reference,type]of checks){
      const feature=model.features.find(feature=>feature.designator===reference)
      assert.ok(feature,id+':'+reference)
      assert.ok(feature.name.startsWith(type+' · '),feature.name)
      assert.ok(feature.name.includes(reference),feature.name)
      assert.equal(feature.roleEvidence,'unverified','type identity is not circuit-role verification')
      assert.match(feature.technicalRole,/chưa|cần/)
    }
  }
  const pico=await load('raspberry-pi-pico-2-h')
  const capacitors=pico.features.filter(feature=>feature.name.includes('SMD')&&feature.name.includes('package')&&/Tụ/.test(feature.name))
  assert.ok(capacitors.length)
  for(const capacitor of capacitors){assert.match(capacitor.name,/^Tụ điện SMD/);assert.doesNotMatch(capacitor.name,/gốm/);assert.equal(capacitor.roleEvidence,'unverified')}
})

test('Feather U$53 is a source silkscreen marking, never a connector or wire endpoint',async()=>{
  const model=await load('adafruit-feather-esp32-s3-5323')
  const mark=model.features.find(feature=>feature.designator==='U$53')
  assert.ok(mark)
  assert.match(mark.name,/silkscreen/)
  assert.doesNotMatch(mark.name,/Đầu nối/)
  assert.match(mark.plainDescription,/0 pad|không có pad/)
  assert.match(mark.connection,/không.*(điện|nối dây)/i)
  const connector=model.features.find(feature=>feature.designator==='CONN1')
  assert.match(connector.name,/Đầu nối/)
})

test('Feather connector pad descriptions agree with the newly identified existing source body',async()=>{
 const {getAnchoredAuxPins}=await server.ssrLoadModule('/src/lib/boardAuxConnectors.ts')
 for(const board of ['adafruit-feather-esp32-s3-5323','adafruit-feather-esp32-s3-tft-5483']){
  const pin=getAnchoredAuxPins(board,'source').find(pin=>pin.id==='aux-conn1-2')
  assert.ok(pin)
  assert.doesNotMatch(pin.safetyNote,/Chưa có mesh thân đầu cắm/)
  assert.match(pin.safetyNote,/STEP\/GLB/)
  assert.match(pin.safetyNote,/pad hàn|Pad .*hàn/)
 }
})

test('Feather inspection copy distinguishes existing header and connector lookup from internal module pins',async()=>{
 const {getAnchoredAuxPins}=await server.ssrLoadModule('/src/lib/boardAuxConnectors.ts')
 for(const [id,reference] of [['adafruit-feather-esp32-s3-5323','U1'],['adafruit-feather-esp32-s3-tft-5483','U6']]){
  const model=await load(id),module=model.features.find(f=>f.designator===reference),connector=model.features.find(f=>f.designator==='CONN1')
  assert.equal(model.pinPicking,true)
  assert.equal(model.pins.length,28)
  const signals=getAnchoredAuxPins(id,'source').filter(pin=>/^aux-conn1-[1-4]$/.test(pin.id))
  assert.equal(signals.length,4,'four existing signal/power pads, not cable contact geometry')
  assert.ok(signals.every(pin=>pin.label&&pin.anchor))
  assert.doesNotMatch(module.connection,/viewer không biểu diễn pin\/net|Model không hiển thị chân, net/)
  assert.match(module.connection,/header/)
  assert.match(module.connection,/nội bộ/)
  assert.doesNotMatch(connector.connection,/chưa hiển thị net của từng chân|Không hiển thị ánh xạ từng chân/)
  assert.match(connector.connection,/pad hàn CONN1/)
  assert.match(connector.connection,/cáp/)
  assert.match(connector.connection,/không mô phỏng I²C/i)
 }
})

test('all 28 inspection maps match source geometry plus approved overlays and keep no-mesh components list-only', async () => {
  const savedFetch=globalThis.fetch, publicRoot=resolve('public'), fetched=[]
  globalThis.fetch=async source=>{
    assert.equal(typeof source,'string')
    assert.ok(source.startsWith('/models/'),'Only local model assets may be loaded')
    const path=resolve(publicRoot,'.'+new URL(source,'https://local.invalid').pathname)
    assert.ok(path.startsWith(publicRoot+sep),'Model request must remain inside public')
    fetched.push(source)
    // Exercise the documented original-GLB fallback without loading a remote decoder.
    if(source.startsWith('/models/optimized/'))return new Response(null,{status:503})
    return new Response(readFileSync(path),{status:200})
  }
  try {
  for (const board of snapshot.boards) {
    const manifest = await load(board.id)
    const original = await loadGeometry(manifest.assetUrl)
    const parsed = sourceGeometry.inspectionDisplayGeometry(original)
    const model = inspect.boardInspectionModel(manifest, parsed.nodeBounds, sourceGeometry.hasVerifiedSourceInspection(original))
    const source = partitionedSource.get(board.id)
    const features = inspect.boardInspectionFeatures(model, parsed.nodeBounds)
    assert.equal(features.length, model.features.length, board.id)
    for (const feature of features) {
      assert.ok(model.features.some(f => f.id === feature.id))
      if (board.id === 'raspberry-pi-pico-w' && feature.id === 'component-cad-geometry-005') {
        // Approved R40 exposes the five source fragments as one selectable LED in 2D.
        const names = ['004', '005', '006', '007', '008'].map(suffix => `CAD_GEOMETRY_${suffix}`)
        const nodes = parsed.nodeBounds.filter(node => names.includes(node.nodeName))
        const hotspots = model.scenes.find(scene => scene.id === 'pcb').hotspots
        assert.deepEqual(hotspots.filter(spot => spot.featureId === feature.id).flatMap(spot => spot.nodeNames).sort(), names)
        assert.equal(nodes.length, names.length)
        assert.equal(feature.boxesMm.length, 1)
        const [box] = feature.boxesMm
        assert.ok(names.includes(box.nodeName))
        const axes = [0, 1, 2]
        assert.deepEqual(box.min, axes.map(axis => Math.min(...nodes.map(node => node.min[axis] * 1000))))
        assert.deepEqual(box.max, axes.map(axis => Math.max(...nodes.map(node => node.max[axis] * 1000))))
        continue
      }
      for (const box of feature.boxesMm) {
        const node = parsed.nodeBounds.find(n => n.nodeName === box.nodeName)
        assert.ok(node)
        assert.deepEqual(box.min, node.min.map(x => x * 1000))
        assert.deepEqual(box.max, node.max.map(x => x * 1000))
      }
    }
    for (const hotspot of model.scenes.find(scene => scene.id === 'pcb').hotspots) {
      for (const node of hotspot.nodeNames) assert.ok(parsed.nodeBounds.some(n => n.nodeName === node), board.id + ':' + node)
      for (const node of hotspot.nodeNames.filter(name => parsed.nodeBounds.some(n => n.nodeName === name))) {
        // Approved R16 keeps an explicitly selectable two-body parent while a
        // surface hit resolves its exact child. Other hotspot identities stay exact.
        const children={INSPECT_R16_C1:'pico-r3-source-c1',INSPECT_R16_C2:'pico-r3-source-c2'}
        if(board.id==='raspberry-pi-pico'&&hotspot.featureId==='component-pico-murata'){
          assert.equal(inspect.picoC1C2InspectionR16Approval,'10f962d01110853b1784d76de39d0c3c403f101ad6560b607927ad7b150bd301')
          assert.deepEqual(hotspot.nodeNames,Object.keys(children))
          assert.equal(inspect.boardFeatureAtNode(model,node)?.id,children[node])
        }else if(board.id==='esp32-devkit'&&['pin-headers','board-passives','boot-reset-control'].includes(hotspot.featureId)){
          // R19.1 explicitly keeps these three source groups while their real
          // body nodes resolve the individually approved child identities.
          const data=JSON.parse(readFileSync('src/data/esp32IndividualInspectionR19.json'))
          assert.equal(data.approvalSha256,'cdc3f3227c716c40b7187f4c7d27ac5b1bcfd3d1acda57e00b52cb2f7252b7d5')
          const child=data.board.records.find(r=>r.recordMode==='new-child-of-existing-group'&&r.originalFeatureId===hotspot.featureId&&r.sourceNodeName===node)
          assert.ok(child,'exact approved group/child ownership '+node)
          assert.equal(inspect.boardFeatureAtNode(model,node)?.id,child.featureId)
        }else if(source?.groupId === hotspot.featureId) {
          // R31/R32 approved display-only bodies retain the original source
          // aggregate while their surfaces resolve individual feature IDs.
          const overlayChild = board.id === nanoEveryR32.boardId
            ? [...nanoEveryR32.parts, ...nanoEveryR31.parts].find(part => part.meshName === node) : undefined
          const child = overlayChild ?? source.items.find(item=>item.nodeName===node)
          assert.ok(child, board.id + ':' + node)
          assert.equal(inspect.boardFeatureAtNode(model,node)?.id,child.featureId)
        }else assert.equal(inspect.boardFeatureAtNode(model, node)?.id, hotspot.featureId)
      }
    }
    if (board.id === nanoEveryR32.boardId) {
      assert.equal(nanoEveryR32.approvalSha256, '82eb7c78fe12178da57243853b63632f5e2bc8d03b1f591ef059dece9d0f85ee')
      assert.equal(nanoEveryR31.approvalSha256, '61a18e93d93aa8eb4a695d9a3179b4b34bbd242e1ca11df080c97c7c95836f25')
      const group = model.scenes.find(scene => scene.id === 'pcb').hotspots.find(hotspot => hotspot.featureId === source.groupId)
      for (const part of nanoEveryR32.parts) assert.ok(group.nodeNames.includes(part.meshName), part.meshName)
      for (const part of nanoEveryR31.parts) assert.ok(group.nodeNames.includes(part.meshName), part.meshName)
      for (const removed of nanoEveryR32.removals) assert.ok(!group.nodeNames.includes(removed.nodeName), removed.nodeName)
    }
    assert.equal(inspect.boardFeatureAtNode(model, 'not-an-existing-node'), undefined)
  }
  for(const board of ['arduino-uno-r3','arduino-mega-2560-r3'])assert.ok(fetched.some(path=>path.startsWith('/models/'+board+'-usb-protection-r7.glb')),'R7 must be tested through the actual geometry loader')
  } finally {globalThis.fetch=savedFetch}
})

test('repeated Uno R4 WiFi surface lookups do not rescan the CAD hotspot table', async () => {
  const board = await load('arduino-uno-r4-wifi')
  const pcb = board.scenes.find(scene => scene.id === 'pcb')
  const probes = [...new Set(pcb.hotspots.flatMap(spot => spot.nodeNames))].slice(-16)
  assert.ok(pcb.hotspots.length > 70)
  probes.push('absent-component-mesh')
  const expected = probes.map(node => inspect.boardFeatureAtNode(board, node)?.id)
  let hotspotReads = 0
  const trackedHotspots = pcb.hotspots.map(hotspot => ({ ...hotspot, get nodeNames() {
    hotspotReads++
    return hotspot.nodeNames
  } }))
  const trackedBoard = { ...board, scenes: [{ ...pcb, hotspots: trackedHotspots }] }
  inspect.boardFeatureAtNode(trackedBoard, probes[0])
  hotspotReads = 0
  for (let i = 0; i < 5; i++) {
    assert.deepEqual(probes.map(node => inspect.boardFeatureAtNode(trackedBoard, node)?.id), expected)
  }
  console.log(JSON.stringify({ hotspots: pcb.hotspots.length, lookups: probes.length * 5, hotspotReads }))
  assert.equal(hotspotReads, 0)

  const replaced = { ...trackedBoard, scenes: [{ ...pcb, hotspots: [] }] }
  assert.equal(inspect.boardFeatureAtNode(replaced, probes[0]), undefined)
})

test('assembly exposes a stable set of node names for each loaded asset', async () => {
  const { AssemblyScene } = await server.ssrLoadModule('/src/components/builder/AssemblyScene.ts')
  const instance = { placement: { partId: 'board' }, asset: { nodes: [{ nodeName: 'SW1' }, { nodeName: 'SW2' }] } }
  const scene = Object.assign(Object.create(AssemblyScene.prototype), { instances: [instance] })
  const names = scene.loadedNodeNames('board')
  assert.deepEqual([...names], ['SW1', 'SW2'])
  assert.equal(scene.loadedNodeNames('board'), names)
  assert.equal(scene.loadedNodeNames('missing').size, 0)
  scene.nodeNames('board').clear()
  assert.deepEqual([...names], ['SW1', 'SW2'])
  instance.asset = { nodes: [{ nodeName: 'Q1' }] }
  assert.notEqual(scene.loadedNodeNames('board'), names)
  assert.deepEqual([...scene.loadedNodeNames('board')], ['Q1'])
  assert.deepEqual([...names], ['SW1', 'SW2'])
})

test('3D picker keeps exact nearest triangle selection and skips bodies outside the ray bounds', async () => {
  const { AssemblyScene } = await server.ssrLoadModule('/src/components/builder/AssemblyScene.ts')
  const identity = new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1])
  let reads = 0
  const batch = { nodeName:'IC1', indices:new Uint32Array([0,1,2]), get positions(){reads++;return new Float32Array([-1,0,-1,1,0,-1,0,0,1])} }
  const asset = { min:[-1,0,-1],max:[1,0,1],nodes:[{nodeName:'IC1',min:[-1,0,-1],max:[1,0,1]}],batches:[batch] }
  const scene = Object.assign(Object.create(AssemblyScene.prototype), { instances:[{model:identity,asset,placement:{partId:'board'}}],ray:()=>({origin:[0,1,0],direction:[0,-1,0]}) })
  assert.deepEqual(scene.pick(0,0),{partId:'board',nodeName:'IC1',pointMm:[0,0,0]})
  const before=reads
  scene.ray=()=>({origin:[2,1,0],direction:[0,-1,0]})
  assert.equal(scene.pick(0,0),null)
  assert.equal(reads,before,'missed board must not scan its triangles')
})

test('3D pin projection reuses the last camera and invalidates after every pose or viewport change', async () => {
  const { AssemblyScene } = await server.ssrLoadModule('/src/components/builder/AssemblyScene.ts')
  const scene = Object.assign(Object.create(AssemblyScene.prototype), {
    azimuth: .55, elevation: .82, distance: .16, target: [0, 0, 0], width: 1440, height: 800,
  })
  const realCamera = scene.camera
  let cameraCalls = 0
  scene.camera = function () { cameraCalls++; return realCamera.call(this) }
  const pins = [[-.01, .01, .02], [.02, -.01, .015], [2, 2, 2]]
  let screens = scene.projectPoints(pins)
  assert.deepEqual(screens, pins.map(point => scene.project(point)))
  assert.equal(cameraCalls, 1)
  assert.strictEqual(scene.projectPoints(pins), screens)
  assert.equal(cameraCalls, 1)
  const views = [
    { azimuth: 1 },
    { elevation: -1.5 },
    { distance: .11 },
    { target: [.001, -.002, .003] },
    { width: 375 },
    { height: 420 },
  ]
  for (const [index, change] of views.entries()) {
    Object.assign(scene, change)
    const fresh = scene.projectPoints(pins)
    assert.notStrictEqual(fresh, screens)
    assert.deepEqual(fresh, pins.map(point => scene.project(point)))
    assert.strictEqual(scene.projectPoints(pins), fresh)
    assert.equal(cameraCalls, index + 2)
    screens = fresh
  }
  const moved = [...pins, [.004, .003, .002]]
  assert.deepEqual(scene.projectPoints(moved), moved.map(point => scene.project(point)))
  assert.equal(cameraCalls, 1 + views.length, 'a new pin set uses the current camera without reusing old coordinates')
})

test('bench surface picking distinguishes opaque jumper geometry from visible parts and empty space', async () => {
  const { AssemblyScene } = await server.ssrLoadModule('/src/components/builder/AssemblyScene.ts')
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
  const indices = new Uint16Array([0, 1, 2])
  const triangle = y => ({ positions: new Float32Array([-.01, y, -.01, .01, y, -.01, 0, y, .01]), indices })
  const range = y => ({ min: [-.01, y, -.01], max: [.01, y, .01] })
  const batch = { ...triangle(0), nodeName: 'resistor-body' }
  const asset = { ...range(0), nodes: [], batches: [batch] }
  const wire = (y, id = 'wire1') => ({ id, ...triangle(y), bounds: range(y) })
  const plug = y => ({ ...range(y), batches: [triangle(y)], wireId: 'wire2' })
  const scene = Object.assign(Object.create(AssemblyScene.prototype), {
    instances: [{ model: identity, asset, placement: { partId: 'resistor1' } }],
    ray: () => ({ origin: [0, .02, 0], direction: [0, -1, 0], forward: [0, -1, 0] }),
    distance: .02, plugs: [], jumperPlugCount: 0, wireMeshes: [],
  })
  const visible = { kind: 'part', hit: { partId: 'resistor1', nodeName: 'resistor-body', pointMm: [0, 0, 0] } }

  assert.deepEqual(scene.pickSurface(0, 0), visible)
  scene.wireMeshes = [wire(.005)]
  assert.deepEqual(scene.pickSurface(0, 0), { kind: 'jumper', wireId: 'wire1' })
  assert.deepEqual(scene.pick(0, 0), visible.hit, 'projected contact queries keep the existing model-only result')
  scene.wireMeshes = [wire(-.005)]
  assert.deepEqual(scene.pickSurface(0, 0), visible, 'a wire behind the part does not hide it')
  scene.wireMeshes = [wire(.0198)]
  assert.deepEqual(scene.pickSurface(0, 0), visible, 'a tube clipped by the near plane is not an occluder')
  scene.wireMeshes = [{
    id: 'wire1',
    bounds: { min: [-.01, .0185, -.01], max: [.01, .0198, .01] },
    positions: new Float32Array([...triangle(.0198).positions, ...triangle(.0185).positions]),
    indices: new Uint16Array([0, 1, 2, 3, 4, 5]),
  }]
  assert.deepEqual(scene.pickSurface(0, 0), { kind: 'jumper', wireId: 'wire1' }, 'a visible rear surface still occludes beyond the near plane')
  scene.wireMeshes = []
  scene.plugs = [plug(.005)]
  assert.deepEqual(scene.pickSurface(0, 0), visible, 'board header helpers are not jumper plugs')
  scene.jumperPlugCount = 1
  assert.deepEqual(scene.pickSurface(0, 0), { kind: 'jumper', wireId: 'wire2' })
  scene.wireMeshes = [wire(.010, 'wire3'), wire(.007)]
  assert.deepEqual(scene.pickSurface(0, 0), { kind: 'jumper', wireId: 'wire3' }, 'the front wire wins across housings and tubes')
  scene.wireMeshes = [wire(.007), wire(.010, 'wire3')]
  assert.deepEqual(scene.pickSurface(0, 0), { kind: 'jumper', wireId: 'wire3' }, 'tube render order does not change which wire is in front')
  scene.wireMeshes = []
  scene.instances = []
  assert.deepEqual(scene.pickSurface(0, 0), { kind: 'jumper', wireId: 'wire2' }, 'wire or plug over empty space is not an empty click')
  scene.ray = () => ({ origin: [.009, .02, .009], direction: [0, -1, 0], forward: [0, -1, 0] })
  assert.equal(scene.pickSurface(0, 0), null, 'inside the bounds but outside the real triangle')
  scene.ray = () => ({ origin: [.04, .02, 0], direction: [0, -1, 0], forward: [0, -1, 0] })
  scene.wireMeshes = [{ bounds: range(.005), get positions() { throw Error('off-ray wire scanned') }, indices }]
  assert.equal(scene.pickSurface(0, 0), null)

  scene.instances = [{ model: identity, asset, placement: { partId: 'resistor1' } }]
  scene.plugs = []
  scene.jumperPlugCount = 0
  scene.ray = () => ({ origin: [-.0009, .002, 0], direction: [.6, -.8, 0], forward: [0, -1, 0] })
  scene.wireMeshes = [wire(.0011)]
  assert.equal(scene.pickSurface(0, 0)?.kind, 'part', 'clipping uses camera-space depth for oblique rays')
  scene.wireMeshes = [wire(.0009)]
  assert.deepEqual(scene.pickSurface(0, 0), { kind: 'jumper', wireId: 'wire1' })
})

test('assembly anchor visibility uses the current model and jumper depth within camera clipping', async () => {
  const { AssemblyScene } = await server.ssrLoadModule('/src/components/builder/AssemblyScene.ts')
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
  const triangle = y => ({
    min: [-.01, y, -.01], max: [.01, y, .01],
    positions: new Float32Array([-.01, y, -.01, .01, y, -.01, 0, y, .01]),
    indices: new Uint16Array([0, 1, 2]),
    nodeName: 'front',
  })
  const instance = y => {
    const batch = triangle(y)
    return { model: identity, asset: { ...batch, nodes: [], batches: [batch] }, placement: { partId: 'board' } }
  }
  const scene = Object.assign(Object.create(AssemblyScene.prototype), {
    azimuth: 0, elevation: 1.5, distance: .02, target: [0, 0, 0], width: 800, height: 500,
    instances: [], plugs: [], jumperPlugCount: 0, wireMeshes: [],
  })
  const anchor = [0, 0, 0]
  assert.equal(scene.isPointVisible(anchor), true)
  scene.instances = [instance(.00005)]
  assert.equal(scene.isPointVisible(anchor), true, 'keep the tolerance for an anchor at its own contact surface')
  scene.instances = [instance(.0016)]
  assert.equal(scene.isPointVisible(anchor), false)
  assert.equal(scene.isPointVisible(anchor, { partId: 'board', nodes: ['front'] }), true, 'the known connector can surround its own anchor')
  assert.equal(scene.isPointVisible(anchor, { partId: 'other-board', nodes: ['front'] }), false)
  assert.equal(scene.isPointVisible(anchor, { partId: 'board', nodes: ['other-header'] }), false)
  const frontWire = triangle(.003)
  scene.wireMeshes = [{ ...frontWire, bounds: frontWire, id: 'front-wire' }]
  assert.equal(scene.isPointVisible(anchor, { partId: 'board', nodes: ['front'] }), false)
  scene.wireMeshes = []
  scene.instances = [instance(-.0016)]
  assert.equal(scene.isPointVisible(anchor), true)
  const wire = triangle(.002)
  scene.wireMeshes = [{ ...wire, bounds: wire, id: 'visible-wire' }]
  assert.equal(scene.isPointVisible(anchor), false)
  const clipped = triangle(.0198)
  scene.wireMeshes = [{ ...clipped, bounds: clipped, id: 'clipped-wire' }]
  assert.equal(scene.isPointVisible(anchor), true)
})

test('catalog3D visible geometry occludes source components even when the front mesh has no feature identity',async()=>{
 const {BoardScene}=await server.ssrLoadModule('/src/components/board/BoardScene.ts'),{makeCamera,rayTriangle}=await server.ssrLoadModule('/src/components/board/sceneMath.ts')
 let tested=0,hidden=0
 for(const [id,reference]of [['esp32-devkit','C1'],['adafruit-qtpy-esp32-c3-5405','C8']]){
  const model=await load(id),bytes=readFileSync('public'+model.assetUrl.split('?')[0]),parsed=parse(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)),feature=model.features.find(f=>f.designator===reference),nodes=new Map()
  for(const h of model.scenes.find(s=>s.id==='pcb').hotspots)nodes.set(h.featureId,[...(nodes.get(h.featureId)??[]),...h.nodeNames])
  const bounds=parsed.nodeBounds.filter(n=>nodes.get(feature.id).includes(n.nodeName)),target=[0,1,2].map(i=>(Math.min(...bounds.map(b=>b.min[i]))+Math.max(...bounds.map(b=>b.max[i])))/2)
  for(const elevation of [1.5,-1.5]){
   const scene=Object.assign(Object.create(BoardScene.prototype),{canvas:{getBoundingClientRect:()=>({left:0,top:0,width:1000,height:800})},azimuth:.48,elevation,distance:.09,target,batches:parsed.batches,bounds:parsed.nodeBounds,featureNodes:nodes}),camera=makeCamera(scene.azimuth,elevation,scene.distance,target)
   let nearest=Infinity,frontNode
   for(const batch of parsed.batches){const p=batch.positions,idx=batch.indices;for(let i=0;i+2<idx.length;i+=3){const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3,d=rayTriangle(camera.eye,camera.forward,[p[a],p[a+1],p[a+2]],[p[b],p[b+1],p[b+2]],[p[c],p[c+1],p[c+2]]);if(d!==null&&d<nearest){nearest=d;frontNode=batch.nodeName}}}
   const frontFeature=[...nodes].find(([,names])=>names.includes(frontNode))?.[0],actual=scene.pick(500,400)
   if(frontFeature===feature.id)assert.equal(actual,feature.id,'visible source body remains selectable')
   else {hidden++;assert.notEqual(actual,feature.id,`${id}:${reference} must not be selected through ${frontNode}`)}
   tested++
  }
 }
 assert.equal(tested,4);assert.ok(hidden>=2)
})

test('catalog3D projected tolerance cannot choose a component wholly hidden behind an unlabelled solid',async()=>{
 const {BoardScene}=await server.ssrLoadModule('/src/components/board/BoardScene.ts')
 const triangle=(nodeName,y,size)=>({nodeName,positions:new Float32Array([-size,y,-size,size,y,-size,0,y,size]),indices:new Uint32Array([0,1,2])})
 const part=triangle('IC1',0,.001),wall=triangle('unlabelled-opaque-solid',.002,.01)
 const bounds=[{nodeName:'IC1',center:[0,0,0],min:[-.001,0,-.001],max:[.001,0,.001],radius:.0015},{nodeName:wall.nodeName,center:[0,.002,0],min:[-.01,.002,-.01],max:[.01,.002,.01],radius:.015}]
 const scene=Object.assign(Object.create(BoardScene.prototype),{canvas:{getBoundingClientRect:()=>({left:0,top:0,width:1000,height:800})},azimuth:0,elevation:1.5,distance:.09,target:[0,0,0],batches:[part,wall],bounds,featureNodes:new Map([['ic',['IC1']]])})
 for(const x of [500,505,510])assert.equal(scene.pick(x,400),null,'opaque unnamed source geometry must block the body and its enlarged target')
 scene.batches=[part];scene.bounds=[bounds[0]];assert.equal(scene.pick(500,400),'ic','the same visible geometry remains selectable')
})

test('catalog3D keeps enlarged empty-space targets for visible bodies and invalidates visibility after camera changes',async()=>{
 const {BoardScene}=await server.ssrLoadModule('/src/components/board/BoardScene.ts')
 const part={nodeName:'IC1',positions:Float32Array.from([-.001,0,-.001,.001,0,-.001,0,0,.001]),indices:Uint32Array.from([0,1,2])},s=.0012,y=.002
 const blocker={nodeName:'unlabelled-opaque-solid',positions:Float32Array.from([-s,y,-s,s,y,-s,s,y,s,-s,y,s]),indices:Uint32Array.from([0,1,2,0,2,3])}
 const bodyBound={nodeName:'IC1',center:[0,0,0],min:[-.001,0,-.001],max:[.001,0,.001],radius:.0015},wallBound={nodeName:blocker.nodeName,center:[0,y,0],min:[-s,y,-s],max:[s,y,s],radius:.0018}
 const create=(batches,bounds)=>Object.assign(Object.create(BoardScene.prototype),{canvas:{getBoundingClientRect:()=>({left:0,top:0,width:1000,height:800})},azimuth:0,elevation:1.5,distance:.09,target:[0,0,0],batches,bounds,featureNodes:new Map([['ic',['IC1']]])})
 assert.equal(create([part],[bodyBound]).pick(518,400),'ic','visible small source body retains the forgiving target beside its triangles')
 const scene=create([part,blocker],[bodyBound,wallBound]),before=scene.batches
 for(let i=0;i<3;i++){
  scene.elevation=1.5;assert.equal(scene.pick(518,400),null,'the same empty-space target cannot select a covered body')
  scene.elevation=-1.5;assert.equal(scene.pick(518,400),'ic','camera-side change must invalidate cached visibility')
 }
 assert.equal(scene.batches,before,'view changes do not mutate body geometry')
 assert.equal(create([part,blocker],[bodyBound]).pick(500,400),null,'a rendered solid with no bound metadata remains an occluder')
})

test('bench camera can inspect the underside without changing any assembly placement',async()=>{
  const {AssemblyScene}=await server.ssrLoadModule('/src/components/builder/AssemblyScene.ts')
  const placements=[{partId:'board',model:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]}]
  const scene={azimuth:0,elevation:.82,distance:1,fitDistance:1,homeTarget:[0,.006,0],target:[0,.006,0],instances:placements,render(){},onViewChange(){}}
  AssemblyScene.prototype.rotate.call(scene,0,-3)
  assert.ok(scene.elevation<0,'A positive-only orbit makes underside source bodies unreachable')
  assert.equal(AssemblyScene.prototype.isUnderneath.call(scene),true)
  AssemblyScene.prototype.setPreset.call(scene,'bottom')
  assert.equal(scene.elevation,-1.5)
  assert.equal(AssemblyScene.prototype.isUnderneath.call(scene),true)
  AssemblyScene.prototype.setPreset.call(scene,'top')
  assert.equal(AssemblyScene.prototype.isUnderneath.call(scene),false)
  assert.equal(scene.instances,placements,'Camera inspection must never flip the actual board or its wires')
})

test('coarse source component groups remain inspectable without inventing identities or counting PCB layers as components', async () => {
  let examined = 0, fallback = 0
  for (const board of snapshot.boards) {
    const model = await load(board.id), original = JSON.stringify(model)
    const bytes = readFileSync('public' + model.assetUrl.split('?')[0])
    const parsed = inspectedGeometry(bytes)
    const enriched = inspect.boardInspectionModel(model, parsed.nodeBounds)
    assert.equal(JSON.stringify(model), original)
    const features = inspect.boardInspectionFeatures(enriched, parsed.nodeBounds)
    for (const node of parsed.nodeBounds.filter(node => ['CAD_GEOMETRY_UNIDENTIFIED', 'SMT'].includes(node.nodeName))) {
      const feature = inspect.boardFeatureAtNode(enriched, node.nodeName)
      assert.ok(feature, board.id + ':' + node.nodeName)
      assert.ok(features.find(item => item.id === feature.id).boxesMm.some(box => box.nodeName === node.nodeName))
      examined++
      if (!model.features.some(item => item.id === feature.id)) {
        assert.equal(feature.roleEvidence, 'unverified')
        assert.match(feature.technicalRole, /Chưa xác minh/)
        assert.match(feature.plainDescription, /nhóm hình học/)
        assert.equal(feature.cadFootprint, undefined, 'mesh group must not acquire an invented footprint')
      }
    }
    assert.deepEqual(inspect.boardInspectionModel(enriched, parsed.nodeBounds), enriched, 'no duplicate fallback groups on repeated loads')
    const source = partitionedSource.get(board.id)
    if (!source || !('sourceNode' in source)) continue
    const groupNode = parsed.nodeBounds.find(node => node.nodeName === source.sourceNode)
    if (!groupNode) continue
    const base = { ...model, features: model.features.filter(feature => feature.id !== source.groupId),
      scenes: model.scenes.map(scene => ({ ...scene, hotspots: scene.hotspots.filter(hotspot => hotspot.featureId !== source.groupId) })) }
    const recovered = inspect.boardInspectionModel(base, parsed.nodeBounds)
    const group = inspect.boardFeatureAtNode(recovered, groupNode.nodeName)
    assert.equal(group.id, `source-group:${groupNode.nodeName}`)
    assert.equal(group.roleEvidence, 'unverified')
    assert.equal(group.cadFootprint, undefined)
    fallback++
  }
  assert.ok(examined > 0)
  assert.ok(fallback > 0)
})
