import { placePart, removePartAndWires, rotatedBreadboardPart, type FreestyleWorkspace } from './freestyleCircuit'
import { reseatBreadboardParts, translateBreadboardParts } from '../breadboardMove'
import type { CircuitDocV2 } from '../circuitDocV2'

type Snapshot = Pick<FreestyleWorkspace, 'doc' | 'wireLayout' | 'wireContactFaces' | 'sampleId'> & Partial<Pick<FreestyleWorkspace, 'pinMap'>>
export type CircuitHistory = { past: Snapshot[]; future: Snapshot[] }
export const emptyCircuitHistory = (): CircuitHistory => ({past:[],future:[]})
// Pin aliases and seated contacts belong to the same circuit revision. Code is
// deliberately excluded so an undo can never restore an older user program.
const snapshot = ({doc,wireLayout,wireContactFaces,sampleId,pinMap}: Snapshot): Snapshot => ({doc,wireLayout,wireContactFaces:structuredClone(wireContactFaces),sampleId,...(pinMap?{pinMap:{...pinMap}}:{})})

export function recordCircuitEdit(history: CircuitHistory, current: Snapshot): CircuitHistory {
  return {past:[...history.past.slice(-29),snapshot(current)],future:[]}
}

export function takeCircuitHistory(history: CircuitHistory, current: Snapshot, direction: 'undo' | 'redo') {
  const entry = direction === 'undo' ? history.past.at(-1) : history.future.at(-1)
  if (!entry) return null
  return { entry, history: direction === 'undo'
    ? {past:history.past.slice(0,-1),future:[...history.future,snapshot(current)]}
    : {past:[...history.past,snapshot(current)],future:history.future.slice(0,-1)} }
}

type SelectionAction = 'duplicate' | 'remove' | 'rotate' | { column: number; row: number }

export function editParts(doc: CircuitDocV2, ids: readonly string[], action: SelectionAction): { doc: CircuitDocV2; ids: string[]; error?: string } {
  const selected = doc.parts.filter(part => ids.includes(part.id) && !['board','breadboard'].includes(part.type))
  if (!selected.length) return {doc,ids:[]}
  const selection = selected.map(part => part.id)
  let next = doc
  if (action === 'remove') {
    for (const id of selection) next=removePartAndWires(next,id)
    return {doc:next,ids:[]}
  }
  if (action === 'duplicate') {
    const copies: string[]=[]
    for (const part of selected) {
      const result=placePart(next,part.type)
      if (!result.partId) return {doc,ids:selection,error:result.error}
      next={...result.doc,parts:result.doc.parts.map(item=>item.id===result.partId?{...item,value:part.value}:item)}
      copies.push(result.partId)
    }
    return {doc:next,ids:copies}
  }

  if (selected.some(part => part.mount.kind !== 'breadboard')) return {doc,ids:selection,error:'Chọn linh kiện đang cắm breadboard để xoay hoặc di chuyển theo lỗ.'}
  const result = action === 'rotate'
    ? reseatBreadboardParts(doc,selected.map(part => rotatedBreadboardPart(doc,part)))
    : translateBreadboardParts(doc,selection,action.column,action.row)
  return {...result, ids:selection}
}
