import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'
let vite, a
before(async () => {
  vite=await createServer({configFile:false,envFile:false,envDir:false,logLevel:'silent',server:{middlewareMode:true,hmr:false,watch:null}})
  a=Object.assign({},...await Promise.all(['lib/circuitDocV2','lib/guidedBoardPinScope','lib/circuitStorageV5','lib/projectBundleV5','lib/educationalProgram','lib/circuitNetsV2','lib/guidedV5BoardView','lib/boardCircuitPins','lib/breadboardDiagram','lib/schematicLayoutV2','lib/assemblyLayout','lib/guidedV5LessonDraft','lib/guidedEsp32V5Pins','lib/lessonBoardPresentation','data/lessonCircuitDocs','data/simulationTargets','data/builderLessons'].map(p=>vite.ssrLoadModule('/src/'+p+'.ts'))))
})
after(async()=> vite?.close())
test('51 editable lesson matrix uses same source and declared topology; fails closed on unbound inputs',()=>{
  let available=0, restricted=0, legacy=0, wireCount=0, unavailableInputs=0, drawn=0
  const missing=[]
  for(const target of a.simulationTargets)for(const {id:lessonId} of a.builderLessons) {
    const boardId=target.boardId
    if(!a.getLessonBoardSupport(target,lessonId).supported){restricted++;continue}
    const raw=a.getGuidedV5LessonDraft(lessonId,boardId)??a.getLessonCircuitDoc(lessonId)
    if(!raw){legacy++;continue}
    const doc=a.newGuidedSTM32ButtonDoc(raw,boardId)
    available++;wireCount+=doc.wires.length
    const scope=boardId==='esp32-devkit'&&lessonId==='blink'
      ? a.guidedEsp32PinView(doc,a.lessonBoardPresentation(target,lessonId))
      : a.guidedV5BoardView(doc,boardId)
    if(!scope){missing.push(boardId+':'+lessonId+' no source projection');continue}
    assert.deepEqual(scope.doc.wires,doc.wires)
    assert.deepEqual(scope.doc.openPins,doc.openPins)
    const physical=a.getBenchBoardProfile(boardId)
    assert.equal(scope.presentation.topView.assetSha256.toLowerCase(),physical.assetSha256.toLowerCase())
    if(scope.readonlyReason) assert.match(scope.readonlyReason,/Dây input /)
    if (doc.guidedInput) {
      const older=a.guidedV5BoardView(raw,boardId)
      assert.match(older.readonlyReason,/Dây input/)
      assert.equal(a.buildBreadboardDiagram(older.doc,older.presentation).wires.some(w=>w.id==='w-input-to-button'),false)
      assert.deepEqual(older.doc.wires,doc.wires)
      const symbol=a.encodeGuidedSTM32Sample(a.getBuilderLesson(lessonId).code(target,10))
      assert.match(symbol,/buttonPin = PA10;/)
      assert.match(symbol,/ledPin = PA5;/)
      assert.equal(a.translateGuidedSTM32Sample(symbol.replace('PA10','10'),target.codePin),undefined)
      const code=a.translateGuidedSTM32Sample(symbol,target.codePin)
      const parsed=a.parseEducationalProgram(code,lessonId)
      assert.equal(parsed.ok,true)
      assert.equal(parsed.program.inputPin,10)
      assert.equal(parsed.program.outputPin,target.codePin)
      const workspace={schemaVersion:5,circuit:scope.doc,boardId,lessonId,layout:{},workspaceFields:{code:symbol,codeMode:'cpp'},source:{key:a.V4_WORKSPACE_KEY,schemaVersion:4},updatedAt:1}
      const bundle=a.makeProjectBundleV5('R1',workspace)
      assert.deepEqual(a.decodeProjectV5(a.writeProjectV5File(bundle).raw).document?.workspace,workspace)
      const clone=structuredClone(bundle);clone.workspace.circuit.guidedInput.boardId='esp32-devkit'
      assert.notEqual(a.decodeProjectV5(JSON.stringify(clone)).status,'valid')
    }
    if(scope.readonlyReason) unavailableInputs++
    const diagram=a.buildBreadboardDiagram(scope.doc,scope.presentation)
    const plan=a.getAssemblyPlanV2(scope.doc,{boardId,target,lessonId})
    const sheet=a.layoutSchematicV2(scope.readonlyReason?doc:scope.doc)
    const schematic=new Set(sheet.nets.flatMap(n=>n.wireIds))
    const valid=scope.readonlyReason?doc:scope.doc
    assert.equal(a.validateCircuitDoc(valid).filter(issue=>issue.severity==='error').length,0,boardId+':'+lessonId)
    for(const wire of doc.wires){
      assert.ok(schematic.has(wire.id),boardId+':'+wire.id)
      if(scope.readonlyReason&&wire.id==='w-input-to-button')continue
      const two=diagram.wires.find(w=>w.id===wire.id), three=plan.wireEnds[wire.id]
      if(!two||!three){missing.push(boardId+':'+lessonId+' '+wire.id+' '+!!two+' '+!!three);continue}
      assert.equal(two.fromKey,a.circuitEndpointId(wire.from))
      assert.equal(two.toKey,a.circuitEndpointId(wire.to))
      assert.ok(three.flat().every(Number.isFinite))
      drawn++
    }
  }
  assert.deepEqual(missing,[])
  assert.deepEqual([available,restricted,legacy,wireCount,unavailableInputs,drawn],[51,71,109,267,0,267])
})

test('STM32 profile activation matches the exact approved immutable JSON hash',()=> {
  const bytes=readFileSync(new URL('../docs/research/2026-12-15-guided-stm32-button-r1-approved.json',import.meta.url))
  assert.equal(createHash('sha256').update(bytes).digest('hex'),a.GUIDED_STM32_BUTTON_SHA)
})
