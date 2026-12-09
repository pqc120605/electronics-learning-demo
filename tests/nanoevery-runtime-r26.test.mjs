import assert from 'node:assert/strict'
import {before,after,test} from 'node:test'
import {createServer} from 'vite'
let server
before(async()=>{server=await createServer({configFile:false,envDir:false,logLevel:'silent',server:{middlewareMode:true,watch:null,hmr:false},optimizeDeps:{noDiscovery:true,include:[]}})})
after(async()=>server?.close())
const document=()=>({schema:2,lessonId:'freestyle',breadboards:[],parts:[{id:'board',type:'board',mount:{kind:'bench',lane:'left',order:0}}],wires:[{id:'usb',from:{kind:'pin',partId:'board',pinId:'aux-usb-d-plus'},to:{kind:'pin',partId:'board',pinId:'gnd'}}],expect:{partCount:1,wireCount:1,netCount:0}})
const map={ledOut:13,input:2,pwm:3,analog:0}
test('freestyle evaluator stops at USB branch before returning lesson LED or educational trace results',async()=>{
 const {evaluateFreestyleCircuit}=await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts')
 for(const id of ['aux-usb-d-plus','aux-usb-d-minus']){
  const doc=document();doc.wires[0].from.pinId=id;const raw=JSON.stringify(doc)
  const result=evaluateFreestyleCircuit(doc,map,{}, {},'arduino-nano-every')
  assert.match(result.warnings.join(' '),/USB/);assert.deepEqual(result.outputs,[]);assert.deepEqual(result.inputs,[]);assert.equal(result.activeWireIds.size,0);assert.equal(JSON.stringify(doc),raw)
 }
})
test('firmware entrypoint refuses USB branch before engine choice or Worker construction',async()=>{
 const {startFreestyleRun}=await server.ssrLoadModule('/src/lib/freestyle/freestyleRuntime.ts')
 const errors=[],statuses=[],doc=document()
 const controller=await startFreestyleRun({boardId:'arduino-nano-every',language:'arduino',code:'void setup(){} void loop(){}',tools:null,inputs:[],circuit:doc,onError:e=>errors.push(e),onStatus:s=>statuses.push(s),onSnapshot:()=>{throw Error('Unexpected execution snapshot')},onSerial:()=>{throw Error('Unexpected serial execution')}})
 assert.equal(controller,null);assert.equal(errors.length,1);assert.match(errors[0],/USB/);assert.equal(statuses.length,0)
})
test('trace, analog and coupled compilers refuse unsupported USB instead of dropping wires',async()=>{
 const {traceCircuitDocV2}=await server.ssrLoadModule('/src/lib/logicTraceV2.ts')
 const {compileFreestyleAnalog}=await server.ssrLoadModule('/src/lib/freestyle/freestyleAnalogSpice.ts')
 const {compileCoupledCircuit}=await server.ssrLoadModule('/src/lib/freestyle/coupledCircuit.ts')
 const doc=document(),trace=traceCircuitDocV2({doc,lessonId:'blink'})
 assert.equal(trace.supported,false);assert.match(trace.reason,/USB/);assert.equal(trace.wireIds.size,0)
 const analog=compileFreestyleAnalog(doc,'5 V',25)
 assert.equal(analog.ok,false);assert.match(JSON.stringify(analog),/USB/)
 const coupled=compileCoupledCircuit(doc,'arduino-nano-every',map)
 assert.equal(coupled.ok,false);assert.match(coupled.issues.join(' '),/USB/)
})
test('fixture and catalog solver adapters preserve the USB refusal',async()=>{
 const {validateA3Circuit}=await server.ssrLoadModule('/src/lib/freestyle/a3EspFixture.ts')
 const {buttonLedCircuit}=await server.ssrLoadModule('/src/lib/freestyle/buttonLedCircuit.ts')
 const {createR4Lab}=await server.ssrLoadModule('/src/simulation/catalogR4Lab.ts')
 const {createR5Circuit}=await server.ssrLoadModule('/src/simulation/catalogR5Circuit.ts')
 const doc=document()
 assert.match(JSON.stringify(validateA3Circuit(doc,'arduino-nano-every',map)),/USB/)
 assert.match(JSON.stringify(buttonLedCircuit('a12',2,13,5).validate(doc,map)),/USB/)
 const lab=createR4Lab(doc)
 assert.match(JSON.stringify(lab.exercise('absent',0)),/USB/)
 assert.match(JSON.stringify(lab.i2c(0x27,[],0)),/USB/)
 assert.equal(lab.signal('absent','value'),'Z')
 assert.throws(()=>createR5Circuit(doc,'absent'),/USB/)
})

test('A12 accepts the profiled bench board and rejects additional wired terminals',async()=>{
 const {a12Boards}=await server.ssrLoadModule('/src/lib/freestyle/a12Profiles.ts')
 const {buildA12Fixture,validateA12Circuit}=await server.ssrLoadModule('/src/lib/freestyle/a12Fixture.ts')
 const {freestylePresentation}=await server.ssrLoadModule('/src/lib/freestyle/freestylePresentation.ts')
 const {withBoardPinProfile,getBenchBoardProfile}=await server.ssrLoadModule('/src/lib/boardCircuitPins.ts')
 const {nanoEveryR26Scope}=await server.ssrLoadModule('/src/lib/nanoEveryUsbTestpointsR26.ts')
 for(const board of a12Boards){
  const {boardId,doc,pinMap}=buildA12Fixture(board.fixtureId)
  const anchors=freestylePresentation(boardId,pinMap,doc).pinAnchors
  const scoped=withBoardPinProfile(doc,boardId,anchors,boardId==='arduino-nano-every'?nanoEveryR26Scope:undefined)
  const profile=scoped.parts.find(p=>p.id==='board').boardProfile
  assert.ok(profile)
  assert.deepEqual(validateA12Circuit(scoped,boardId,pinMap),[])
  const physical=structuredClone(scoped)
  for(const wire of physical.wires)for(const end of [wire.from,wire.to])if(end.partId==='board')end.pinId=profile.aliases[end.pinId]
  assert.deepEqual(validateA12Circuit(physical,boardId,pinMap),[])
  const extra=getBenchBoardProfile(boardId,profile).pins.find(pin=>pin.role==='signal'&&!Object.values(profile.aliases).includes(pin.id))
  assert.ok(extra)
  physical.wires.push({id:'extra',from:{kind:'pin',partId:'board',pinId:extra.id},to:physical.wires[0].to})
  assert.ok(validateA12Circuit(physical,boardId,pinMap).length)
 }
})
