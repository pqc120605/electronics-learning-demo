import type { CircuitDocV2, CircuitEndpointV2, CircuitPartV2 } from '../lib/circuitDocV2'
import type { BuilderLessonId } from './builderLessons'

/**
 * Read-only breadboard layouts for lessons that have no editable v5 circuit.
 * Part ids and connections follow `circuitForLesson`; tests/lesson-reference-docs
 * compares the nets of both. Legs that share a five-hole strip need no jumper,
 * so these layouts have fewer wires than the logic view.
 */
type Role = 'power' | 'ground' | 'signal'
/** `part.pin` for a loose terminal, or a hole such as `4a` or `T-:1`. */
type WireSpec = [from: string, to: string, role: Role]
type Layout = { parts: CircuitPartV2[]; wires: WireSpec[] }

const onBoard = (id: string, type: string, hole: string, rotation: 0 | 90 | 180 | 270 = 0, ohm?: number): CircuitPartV2 => {
  const col = Number(hole.slice(0, -1)), row = 'abcdefghij'.indexOf(hole.slice(-1))
  return { id, type, ...(ohm ? { value: { ohm } } : {}), mount: { kind: 'breadboard', board: 'bb1', col, row, rotation } }
}
/** Places in the 3D scene, in millimetres. They keep bench parts apart from the breadboard and each other. */
const benchSpots: Record<string, { x: number; z: number }> = {
  battery: { x: 0, z: 75 },
  'dc-motor': { x: 75, z: 65 },
  'buck-converter': { x: -75, z: 30 },
  'ir-sensor': { x: 100, z: 0 },
}
const onBench = (id: string, type: string, order: number, lane: 'left' | 'right' = 'right'): CircuitPartV2 =>
  ({ id, type, mount: { kind: 'bench', lane, order, ...(benchSpots[type] ? { positionMm: benchSpots[type] } : {}) } })

const mcu = onBench('board-1', 'board', 0, 'left')
/** Resistor 4b to 8b, LED anode in the same strip as the resistor's far leg. */
const ledBranch = [onBoard('res-1', 'resistor', '4b', 0, 220), onBoard('led-1', 'led', '9e', 180)]

const layouts: Partial<Record<BuilderLessonId, Layout>> = {
  'analog-potentiometer': {
    parts: [mcu, ...ledBranch, onBoard('pot-1', 'potentiometer', '18d')],
    wires: [
      ['board-1.gnd', 'T-:1', 'ground'], ['board-1.vcc', 'T+:1', 'power'], ['board-1.ledOut', '4d', 'signal'],
      ['9a', 'T-:9', 'ground'], ['18c', 'T+:18', 'power'], ['20a', 'T-:20', 'ground'], ['board-1.input', '19b', 'signal']],
  },
  'analog-ldr': {
    parts: [mcu, ...ledBranch, onBoard('ldr-1', 'ldr', '16d'), onBoard('resistor-ldr-1', 'resistor', '17b', 0, 10_000)],
    wires: [
      ['board-1.gnd', 'T-:1', 'ground'], ['board-1.vcc', 'T+:1', 'power'], ['board-1.ledOut', '4e', 'signal'],
      ['9a', 'T-:9', 'ground'], ['16a', 'T+:16', 'power'], ['21a', 'T-:21', 'ground'], ['board-1.input', '17c', 'signal']],
  },
  'ir-alert': {
    parts: [mcu, ...ledBranch, onBench('ir-1', 'ir-sensor', 0)],
    wires: [
      ['board-1.gnd', 'T-:1', 'ground'], ['board-1.vcc', 'T+:1', 'power'], ['board-1.ledOut', '4a', 'signal'],
      ['9d', 'T-:9', 'ground'], ['ir-1.vcc', 'T+:2', 'power'], ['ir-1.gnd', 'T-:22', 'ground'],
      ['board-1.input', 'ir-1.out', 'signal']],
  },
  'ultrasonic-distance': {
    // ECHO drops from 5 V to about 3.3 V at strip 24, between 1 kΩ and 2 kΩ.
    parts: [mcu, ...ledBranch, onBoard('sonar-1', 'ultrasonic', '18j'),
      onBoard('echo-res-top', 'resistor', '20g', 0, 1000), onBoard('echo-res-bottom', 'resistor', '24f', 90, 2000)],
    wires: [
      ['board-1.gnd', 'T-:1', 'ground'], ['board-1.ledOut', '4a', 'signal'], ['9a', 'T-:9', 'ground'],
      ['board-1.v5', '18h', 'power'], ['21f', 'T-:18', 'ground'], ['board-1.trig', '19h', 'signal'],
      ['24a', 'T-:21', 'ground'], ['board-1.echo', '24h', 'signal']],
  },
  'seven-segment-counter': {
    parts: [mcu, onBoard('display-1', 'seven-segment', '13g', 90),
      onBoard('seg-res-0', 'resistor', '20b', 180, 220), onBoard('seg-res-1', 'resistor', '21a', 180, 220),
      onBoard('seg-res-2', 'resistor', '20i', 180, 220), onBoard('seg-res-3', 'resistor', '10j', 0, 220),
      onBoard('seg-res-4', 'resistor', '9i', 0, 220), onBoard('seg-res-5', 'resistor', '10a', 0, 220),
      onBoard('seg-res-6', 'resistor', '9b', 0, 220)],
    wires: [
      ['board-1.gnd', 'T-:1', 'ground'], ['T-:25', 'B-:25', 'ground'], ['15a', 'T-:15', 'ground'],
      ['15j', 'B-:15', 'ground'], ['board-1.seg0', '20a', 'signal'], ['board-1.seg1', '21e', 'signal'],
      ['board-1.seg2', '20f', 'signal'], ['board-1.seg3', '10f', 'signal'], ['board-1.seg4', '9f', 'signal'],
      ['board-1.seg5', '10e', 'signal'], ['board-1.seg6', '9e', 'signal']],
  },
  'source-led': {
    parts: [onBench('battery-1', 'battery', 0, 'left'), ...ledBranch],
    wires: [
      ['battery-1.positive', '4e', 'power'], ['9c', 'battery-1.negative', 'ground']],
  },
  'buck-boost-concept': {
    parts: [onBench('battery-1', 'battery', 0, 'left'), onBench('converter-1', 'buck-converter', 1, 'left'), ...ledBranch],
    wires: [
      ['battery-1.positive', 'converter-1.inPlus', 'power'], ['battery-1.negative', 'converter-1.inMinus', 'ground'],
      ['converter-1.outPlus', '4e', 'power'], ['9a', 'converter-1.outMinus', 'ground']],
  },
  'dc-motor-driver': {
    parts: [mcu, onBoard('tb6612-1', 'tb6612', '12c'), onBench('battery-1', 'battery', 0), onBench('motor-1', 'dc-motor', 1)],
    wires: [
      ['board-1.gnd', 'T-:1', 'ground'], ['14a', 'T-:14', 'ground'], ['battery-1.negative', 'T-:24', 'ground'],
      ['board-1.vcc', '13a', 'power'], ['battery-1.positive', '12a', 'power'], ['board-1.input', '14j', 'signal'],
      ['board-1.ledOut', '13f', 'signal'], ['board-1.echo', '12j', 'signal'], ['board-1.seg6', '15j', 'signal'],
      ['15a', 'motor-1.positive', 'signal'], ['16b', 'motor-1.negative', 'signal']],
  },
  'mosfet-switch': {
    // Gate strip 8, drain strip 9, source strip 10; the flyback diode sits across the motor.
    parts: [mcu, onBoard('resistor-1', 'resistor', '4b', 0, 220), onBoard('mosfet-1', 'mosfet', '8d'),
      onBoard('resistor-pd-1', 'resistor', '8e', 270, 10_000), onBoard('diode-1', 'diode', '18b', 180),
      onBench('battery-1', 'battery', 0), onBench('dc-motor-1', 'dc-motor', 1)],
    wires: [
      ['board-1.gnd', 'T-:1', 'ground'], ['board-1.ledOut', '4a', 'signal'], ['10c', 'T-:10', 'ground'],
      ['8f', '10e', 'ground'], ['battery-1.negative', 'T-:20', 'ground'], ['battery-1.positive', '18c', 'power'],
      ['18e', 'dc-motor-1.positive', 'power'], ['14e', 'dc-motor-1.negative', 'signal'], ['9a', '14a', 'signal']],
  },
}

const endpoint = (value: string): CircuitEndpointV2 => {
  const [partId, pinId] = value.split('.')
  return pinId ? { kind: 'pin', partId, pinId } : { kind: 'hole', holeId: `bb1:${value}` }
}

/** A fresh reference circuit, or null for lessons that own an editable circuit. */
export function getLessonReferenceDoc(lessonId: string): CircuitDocV2 | null {
  const layout = layouts[lessonId as BuilderLessonId]
  if (!layout) return null
  return structuredClone({
    schema: 2 as const, lessonId: 'freestyle', breadboards: [{ id: 'bb1', spec: '400-30' as const, railSplit: false }],
    parts: layout.parts,
    wires: layout.wires.map(([from, to, role], index) => ({ id: `ref-${index + 1}`, from: endpoint(from), to: endpoint(to), role })),
    expect: { partCount: layout.parts.length, wireCount: layout.wires.length, netCount: 0 },
  })
}
