import { compileSketch, type SketchBoard } from '../sketchInterpreter'
import { createNetIndexV2 } from '../circuitNetsV2'
import type { LivePinState } from '../avrLiveMachine'
import {
  controlsFor, evaluateFreestyleCircuit, peripheralControls, sampleCppProgram, sampleTopology,
  SIGNAL_PINS, type ControlState, type PinMap, type SignalPin,
} from './freestyleCircuit'
import { findFreestyleSample, type FreestyleSampleId } from './freestyleSampleLibrary'

// This is an exercise about the recipe, NOT a runtime for the selected board.
// Input is a known exercise ID only. Never import a workspace, saved program,
// manufacturer pin map, firmware fixture, or its signal values into this lab.
const symbols: Record<SignalPin, string> = {
  ledOut: 'OUT_A', input: 'IN_A', trig: 'OUT_B', echo: 'IN_B',
  seg0: 'SEG_A', seg1: 'SEG_B', seg2: 'SEG_C', seg3: 'SEG_D',
  seg4: 'SEG_E', seg5: 'SEG_F', seg6: 'SEG_G',
}
const channelIds = Object.fromEntries(SIGNAL_PINS.map((role, index) => [role, index])) as PinMap

export function virtualRecipe(id: FreestyleSampleId) {
  const sample = findFreestyleSample(id)
  if (!sample) throw new Error('Không có bài logic ảo này.')
  const doc = sampleTopology(id, false)
  const netIndex = createNetIndexV2(doc)
  const used = SIGNAL_PINS.filter(role => netIndex.netOf('board:' + role)?.wireIds.size)
  const inputs = controlsFor(doc)
  const sensors = doc.parts.flatMap(part => {
    const fields: (keyof typeof peripheralControls)[] = part.type === 'ultrasonic' ? ['distance']
      : part.type === 'dht22-bare' ? ['temperature', 'humidity'] : []
    return fields.map(field => ({ key: part.id + ':' + field, ...peripheralControls[field] }))
  })
  const code = sampleCppProgram(id, role => symbols[role], 1023, 9600)
    .replace('   // chân GPIO LED trên bàn lắp mạch', '')
  const logic: SketchBoard = {
    id: 'recipe-only', name: 'Mô hình logic', mcu: 'Không có MCU',
    note: 'Chỉ các kênh ảo của bài tập.', adcBits: 10, pwmBits: 8,
    pins: used.map(role => channelIds[role]), analogAliases: {},
    adcPins: id === 'pot-dimmer' || id === 'night-light' ? [channelIds.input] : [],
    nameAliases: Object.fromEntries(used.map(role => [symbols[role], channelIds[role]])),
  }
  function begin() {
    const compiled = compileSketch(code, logic)
    if (!compiled.ok) throw new Error(compiled.error.message)
    const { run } = compiled
    let pins: Record<number, LivePinState> = {}
    const evaluate = (controls: ControlState) => evaluateFreestyleCircuit(doc, channelIds, pins, controls, undefined, netIndex)
    return {
      advance(milliseconds: number, controls: ControlState = {}) {
        if (!Number.isFinite(milliseconds) || milliseconds < 0 || milliseconds > 5000) throw new Error('Khoảng thời gian ảo không hợp lệ.')
        const before = evaluate(controls)
        run.setPeripherals(before.peripherals)
        for (const input of before.inputs) {
          if (input.source === 'hở mạch' && !pins[input.pin]) continue
          run.setDigitalInput(input.pin, input.digital)
          run.setAnalogInput(input.pin, input.analog)
        }
        const state = run.advance(milliseconds)
        if (state.error) throw new Error(state.error.message)
        pins = {}
        for (const [number, pin] of Object.entries(state.pins)) {
          if (pin.mode !== 'unset') pins[Number(number)] = { ...pin, mode: pin.mode }
        }
        const result = evaluate(controls)
        return {
          time: state.simulatedMilliseconds,
          outputs: result.outputs,
          serial: state.serial,
          warnings: [...new Set([...state.warnings, ...result.warnings])],
          stopped: state.phase === 'stopped',
        }
      },
      stop: () => run.stop(),
    }
  }
  return { sample, code, inputs, sensors, begin }
}

export type LogicFrame = ReturnType<ReturnType<ReturnType<typeof virtualRecipe>['begin']>['advance']>
