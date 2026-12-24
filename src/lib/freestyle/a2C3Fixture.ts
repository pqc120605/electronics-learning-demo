import type { CircuitDocV2 } from '../circuitDocV2'
import { getFreestyleBoard, type PinMap } from './freestyleBoards'
import { buttonLedCircuit } from './buttonLedCircuit'

export const a2BoardId = 'esp32-c3-devkitm-1'
export const a2FixtureId = 'a2-c3-button-led'
export const a2ButtonId = 'a2-button'
export const a2LedId = 'a2-led'
const circuit = buttonLedCircuit('a2', 4)
const a2Pads = {
  id: a2BoardId, power: { pinId: 'j1-2' }, ground: { pinId: 'j1-1' },
  button: { gpio: 4, pinId: 'j3-11' }, led: { gpio: 10, pinId: 'j1-11' },
}

/** The board alone is not the fixture: it can also hold an ordinary sample. */
export const isA2FixtureOpen = (boardId: string, doc: CircuitDocV2) => boardId === a2BoardId
  && doc.parts.some(part => part.id === a2ButtonId || part.id === a2LedId)

export function buildA2C3Fixture() {
  return { boardId: a2BoardId, doc: circuit.build(), pinMap: { ...getFreestyleBoard(a2BoardId).defaultPins } }
}

export function validateA2C3Circuit(doc: CircuitDocV2, boardId: string, pinMap: PinMap): string[] {
  if (boardId !== a2BoardId || pinMap.input !== 4 || pinMap.ledOut !== 10) return ['Chọn ESP32-C3-DevKitM-1 với GPIO4 vào và GPIO10 ra.']
  return circuit.validate(doc, a2Pads)
}

export const a2DcNetlist = circuit.dcNetlist
