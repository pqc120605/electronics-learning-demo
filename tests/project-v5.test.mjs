import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let server, codec, guided, legacy, migrate, workspaceIO, v4
before(async () => {
  server = await createServer({
    configFile: false, envDir: false, logLevel: 'silent',
    cacheDir: '.tmp/agent-checks/project-v5/unit-vite',
    server: { middlewareMode: true, watch: null },
  })
  codec = await server.ssrLoadModule('/src/lib/projectBundleV5.ts')
  guided = await server.ssrLoadModule('/src/lib/guidedV5LessonDraft.ts')
  legacy = await server.ssrLoadModule('/src/data/lessonCircuits.ts')
  migrate = await server.ssrLoadModule('/src/lib/migrateV1toV2.ts')
  workspaceIO = await server.ssrLoadModule('/src/lib/circuitStorageV5.ts')
  v4 = await server.ssrLoadModule('/src/lib/projectBundle.ts')
})
after(async () => { await server?.close() })

function store(initial = {}, fail = false) {
  const data = new Map(Object.entries(initial))
  return { data, get length() { return data.size }, key: i => [...data.keys()][i] ?? null,
    getItem: key => data.get(key) ?? null, setItem: (key,value) => {
      if (fail) throw new DOMException('full','QuotaExceededError')
      data.set(key,String(value))
    }, removeItem: key => data.delete(key) }
}
function envelope(lessonId, boardId, circuit, workspaceFields) {
  return { schemaVersion:5, circuit, boardId, lessonId, workspaceFields, updatedAt:1797270000000,
    layout:Object.fromEntries(circuit.parts.map((part,index)=>[part.id,{ x:index*21.5, y:-8.25 }])),
    source:{key:workspaceIO.V4_WORKSPACE_KEY,schemaVersion:4} }
}
function analog() {
  const lesson = 'analog-potentiometer'
  const board = 'arduino-uno-r3'
  const circuit = guided.getGuidedV5LessonDraft(lesson,board)
  assert.ok(circuit)
  return envelope(lesson,board,circuit,{
    code:'// bản học hiện tại',codeMode:'cpp',analogCppDraft:'// analog riêng\r\n',analogMode:'cpp',
    analogThreshold:61,analogBlockOrder:['compare','read','above','otherwise','below'],
  })
}
function led() {
  const migrated = migrate.migrateWorkspaceV1ToV2({schemaVersion:4,lesson:'blink',...legacy.circuitForLesson('blink')})
  assert.equal(migrated.status,'migrated')
  return envelope('blink','esp32-devkit',migrated.doc,{
    code:'// riêng',codeMode:'blocks',blockProgram:{pin:23,setup:[{kind:'pinMode',pin:23}],
      loop:[{kind:'write',pin:23,value:'HIGH'},{kind:'delay',milliseconds:750,pin:23},{kind:'write',pin:23,value:'LOW'},{kind:'delay',milliseconds:500}]},
  })
}

test('keeps exact V5 circuit, layout, metadata and active analog prefs while excluding local state', () => {
  const ws = analog()
  const input = structuredClone(ws)
  Object.assign(input.workspaceFields,{projectId:'private-entry',libraryEntryId:'private-library',projectName:'private-name',unrelatedDrafts:{secret:'other draft'}})
  const bundle = codec.makeProjectBundleV5('Uno · biến trở',input)
  assert.deepEqual(bundle.workspace,ws)
  const { raw,fileName } = codec.writeProjectV5File(bundle)
  assert.equal(fileName,'uno-biến-trở.machmo-v5.json')
  assert.doesNotMatch(raw,/private-entry|private-library|private-name|unrelatedDrafts|other draft/)
  assert.equal(v4.decode(raw).status,'unsupported')
  assert.deepEqual(codec.decodeProjectV5(raw),{status:'valid',document:bundle})
  assert.ok(bundle.board.usedPins.length >= 3)
  assert.ok(bundle.board.usedPins.every(pin=>pin.anchorMm.length===3))
  const blink = codec.makeProjectBundleV5('Dây và khối',led())
  assert.deepEqual(codec.decodeProjectV5(codec.writeProjectV5File(blink).raw).document.workspace.workspaceFields.blockProgram,led().workspaceFields.blockProgram)
})

test('native import rejects unresolved revision, shapes, malicious keys, duplicated keys, unknown fields and size', () => {
  const base = codec.makeProjectBundleV5('Fixture V5',analog())
  const cases = [
    ['future', b=>b.version=2, 'unsupported'],
    ['future workspace', b=>b.workspace.schemaVersion=6, 'unsupported'],
    ['cross board', b=>b.workspace.boardId='arduino-mega-2560-r3', 'unsupported'],
    ['legacy board alias', b=>b.workspace.boardId='uno', 'unsupported'],
    ['revision', b=>b.board.revision='other revision', 'unsupported'],
    ['anchor', b=>b.board.usedPins[0].anchorMm[0]+=.01, 'unsupported'],
    ['dangling pin', b=>{b.workspace.circuit.wires[0].from={kind:'pin',partId:'board-1',pinId:'missing'}},'invalid'],
    ['self loop', b=>b.workspace.circuit.wires[0].to=b.workspace.circuit.wires[0].from,'invalid'],
    ['duplicate wire', b=>b.workspace.circuit.wires[1].id=b.workspace.circuit.wires[0].id,'invalid'],
    ['unknown fields', b=>b.workspace.workspaceFields.libraryEntryId='other-project','invalid'],
    ['prototype', b=>Object.defineProperty(b.workspace.layout,'__proto__',{value:{x:0,y:0},enumerable:true}),'invalid'],
    ['count', b=>b.workspace.circuit.wires=Array(501).fill(b.workspace.circuit.wires[0]),'invalid'],
    ['layout', b=>b.workspace.layout['missing-part']={x:2,y:3},'invalid'],
    ['wrong source', b=>b.workspace.source.key='session-token','invalid'],
    ['mode', b=>b.workspace.workspaceFields.analogMode='eval','invalid'],
    ['block duplicates', b=>b.workspace.workspaceFields.analogBlockOrder=Array(5).fill('compare'),'invalid'],
  ]
  for (const [label,edit,status] of cases) {
    const bad = structuredClone(base)
    edit(bad)
    const result = codec.decodeProjectV5(JSON.stringify(bad))
    assert.equal(result.status,status,label + ': '+result.reason)
    assert.equal(result.document,undefined,label)
  }
  const raw = codec.writeProjectV5File(base).raw
  const duplicate = raw.replace('"version": 1','"version": 1, "\\u0076ersion": 1')
  assert.match(codec.decodeProjectV5(duplicate).reason,/khóa trùng/)
  assert.match(codec.decodeProjectV5(raw + ' '.repeat(5*1024*1024)).reason,/5 MiB/)
  assert.equal(codec.decodeProjectV5('bogus').status,'invalid')
})

test('new library IDs and scoped session isolate all originals; failed writes and bad file leave store exact', () => {
  const initial = {'machmo-builder-session':'byte-copy v4','machmo-saved-projects':'legacy unchanged','machmo-lesson-drafts':'unrelated other draft'}
  const local = store(initial), session = store({'machmo-guided-workspace-v5-analog-potentiometer':'unrelated session'})
  const b = codec.makeProjectBundleV5('Saved',analog())
  const first = codec.saveProjectV5Copy('Original',b,local)
  const imported = codec.saveProjectV5Copy('Copy',first.bundle,local)
  assert.notEqual(first.id,imported.id)
  assert.deepEqual(codec.listSavedProjectsV5(local).map(x=>x.bundle.workspace),[b.workspace,b.workspace])
  const snapshot = [...local.data]
  assert.throws(()=>codec.saveProjectV5Copy('Invalid',{...b,version:999},local),/phiên bản/i)
  assert.deepEqual([...local.data],snapshot)
  const full = store(initial,true)
  assert.throws(()=>codec.saveProjectV5Copy('Full',b,full),/bộ nhớ/i)
  assert.deepEqual(Object.fromEntries(full.data),initial)
  const path = new URL(codec.openProjectV5Copy(imported.bundle,session),'http://localhost')
  const id = path.searchParams.get('v5Copy')
  const key = codec.resolveProjectV5Copy(id,'arduino-uno-r3','analog-potentiometer',session)
  assert.ok(key)
  assert.equal(codec.resolveProjectV5Copy(id,'esp32-devkit','analog-potentiometer',session),undefined)
  assert.equal(codec.resolveProjectV5Copy(id,'arduino-uno-r3','blink',session),undefined)
  assert.equal(codec.resolveProjectV5Copy(id,'arduino-uno-r3','analog-potentiometer',store()),undefined)
  const opened = JSON.parse(session.getItem(key))
  assert.deepEqual(opened,{...b.workspace,workspaceFields:{...b.workspace.workspaceFields,projectName:'Copy'}})
  assert.equal(session.getItem('machmo-guided-workspace-v5-analog-potentiometer'),'unrelated session')
  codec.renameProjectV5(imported.id,'Copy 2',local)
  assert.equal(codec.listSavedProjectsV5(local).find(x=>x.id===imported.id).bundle.name,'Copy 2')
  codec.removeProjectV5(imported.id,local)
  assert.deepEqual(codec.listSavedProjectsV5(local),[first])
  for (const [name,value] of Object.entries(initial)) assert.equal(local.getItem(name),value)
})
