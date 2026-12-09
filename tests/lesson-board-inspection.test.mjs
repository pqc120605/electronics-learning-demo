import assert from 'node:assert/strict'
import fs from 'node:fs'
import {before,after,test} from 'node:test'
import {createServer} from 'vite'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
let server,models,PinFlowExplorer
before(async()=>{
 server=await createServer({configFile:'.tmp/persona-vite.config.mjs',envDir:false,logLevel:'silent',server:{middlewareMode:true,hmr:false},optimizeDeps:{noDiscovery:true,include:[]}})
 const {esp32DevkitModel}=await server.ssrLoadModule('/src/data/esp32DevkitModel.ts');models=[esp32DevkitModel]
 for(const name of ['arduinoBoardModels','raspberryPiBoardModels','adafruitBoardModels','seeedBoardModels','espressifBoardModels'])models.push(...(await server.ssrLoadModule('/src/data/'+name+'.ts'))[name])
 ;({PinFlowExplorer}=await server.ssrLoadModule('/src/components/board/PinFlowExplorer.tsx'))
})
after(async()=>server?.close())
const render=model=>renderToStaticMarkup(createElement(PinFlowExplorer,{manifest:model,selectedPinId:'',onSelectPin(){},activeFlowId:'power',onSelectFlow(){}}))
test('a board with no sample flow retains its complete selectable pin list',()=>{
 const model=models.find(m=>m.id==='raspberry-pi-pico-2-h'),html=render(model)
 assert.equal(model.signalFlows.length,0);assert.match(html,/Chưa có luồng tín hiệu mẫu/)
 assert.equal((html.match(/data-board-pin-id=/g)??[]).length,model.pins.length)
})
test('reference-side and duplicate-label pins remain distinct selectable source IDs',()=>{
 const model=models.find(m=>m.id==='arduino-uno-r3'),html=render(model)
 assert.ok(model.pins.some(p=>p.side==='reference'));assert.equal((html.match(/data-board-pin-id=/g)??[]).length,model.pins.length)
 for(const pin of model.pins)assert.ok(html.includes(`data-board-pin-id="${pin.id}"`),pin.id)
})
test('all14 lesson choices use exactly their approved catalog revision plus anchored auxiliaries without mutating raw sources',async()=>{
 assert.ok(fs.existsSync('src/lib/lessonBoardInspection.ts'),'shared lesson inspection loader missing')
 const {loadLessonBoardInspection}=await server.ssrLoadModule('/src/lib/lessonBoardInspection.ts'),{loadBoardCatalogModel}=await server.ssrLoadModule('/src/lib/boardCatalogModels.ts'),{getAnchoredAuxPins}=await server.ssrLoadModule('/src/lib/boardAuxConnectors.ts')
 assert.equal(models.length,14)
 for(const raw of models){
  const original=JSON.stringify(raw),id=raw.id==='esp32-devkit-v1-30pin'?'esp32-devkit':raw.id,expected=await loadBoardCatalogModel(id),actual=await loadLessonBoardInspection(raw)
  assert.equal(actual.id,raw.id);assert.equal(actual.assetUrl,raw.assetUrl);assert.equal(actual.assetVersion,raw.assetVersion);assert.equal(actual.audit?.revision,raw.audit?.revision)
  const pins=[...expected.pins,...getAnchoredAuxPins(id,expected.audit?.revision??'')]
  assert.deepEqual(actual.pins.map(p=>p.id),pins.map(p=>p.id));assert.equal(new Set(actual.pins.map(p=>p.id)).size,actual.pins.length)
  assert.equal((render(actual).match(/data-board-pin-id=/g)??[]).length,pins.length,raw.id)
  assert.equal(JSON.stringify(raw),original,raw.id+' raw immutable')
 }
})
test('wrong source identity/revision and cancelled requests never inherit a different model',async()=>{
 assert.ok(fs.existsSync('src/lib/lessonBoardInspection.ts'),'shared lesson inspection loader missing')
 const {loadLessonBoardInspection}=await server.ssrLoadModule('/src/lib/lessonBoardInspection.ts'),raw=models[0]
 for(const patch of [{id:'unknown-educational-variant'},{assetUrl:'/models/another-board.glb'},{assetVersion:'other'},{audit:{...raw.audit,revision:'different'}}])await assert.rejects(loadLessonBoardInspection({...raw,...patch}))
 const controller=new AbortController();controller.abort();await assert.rejects(loadLessonBoardInspection(raw,controller.signal),e=>e.name==='AbortError')
})
