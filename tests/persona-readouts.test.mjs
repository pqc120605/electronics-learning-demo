import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { createServer } from 'vite'
let server, probes
before(async()=>{
  server=await createServer({configFile:'vite.config.ts',logLevel:'silent',server:{middlewareMode:true}})
  probes=await server.ssrLoadModule('/src/simulation/spiceProbes.ts')
})
after(async()=>{await server?.close()})
test('engineering readouts distinguish kilo values from decimal quantities without grouping',()=>{
  for(const [value,unit,text] of [[5000,'A','5 kA'],[1995,'Ω','1,995 kΩ'],[2.75,'V','2,75 V'],[.01081,'A','10,81 mA'],[-5e6,'Hz','-5 MHz']]) assert.equal(probes.formatEngineering(value,unit),text)
  assert.equal(probes.formatEngineering(0,'A'),'0 A')
  assert.equal(probes.formatEngineering(Number.NaN,'V'),'—')
  assert.equal(probes.formatEngineering(0.99999,'A'),'1 A')
})
test('guided palette offers lesson parts while preserving the full registry as an explicit choice',async()=>{
  const {getLessonPaletteIds}=await server.ssrLoadModule('/src/lib/lessonPalette.ts')
  const ldr=getLessonPaletteIds('analog-ldr')
  for(const id of ['board','breadboard','led','resistor','ldr']) assert.ok(ldr.has(id),id)
  assert.ok(!ldr.has('drv8825'))
  const motor=getLessonPaletteIds('dc-motor-driver')
  for(const id of ['tb6612','dc-motor','battery']) assert.ok(motor.has(id),id)
})
test('classic ESP32 caveats are attached to the exact existing pad without changing mapping',async()=>{
  const {esp32DevkitModel:model}=await server.ssrLoadModule('/src/data/esp32DevkitModel.ts')
  assert.equal(model.pins.length,30)
  const adc=model.pins.find(p=>p.gpio===25)
  assert.ok(adc.functions.includes('ADC2'))
  assert.match(adc.safetyNote,/ADC2.*Wi-Fi/)
  assert.match(model.pins.find(p=>p.gpio===12).safetyNote,/VDD_SDIO 1,8 V/)
  assert.match(model.pins.find(p=>p.gpio===34).plainDescription,/chỉ nhận.*không xuất/)
})
