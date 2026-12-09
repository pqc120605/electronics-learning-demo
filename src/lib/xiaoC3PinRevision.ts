import r5 from '../data/xiaoC3PinCorrectionR5.json'
export const XIAO_C3 = 'seeed-xiao-esp32c3'
export const XIAO_C3_R5 = 'MM-XIAO-C3-PIN-SEAT-CORRECTION-R5'
export const XIAO_C3_R5_SHA = r5.approvalSha256
export const xiaoC3Correction = r5
export type XiaoC3Mapping = { mappingRevision?: string; mappingSha256?: string; auxiliaryRevision?:string; auxiliarySha256?:string }
export const r5Mapping = { mappingRevision: XIAO_C3_R5, mappingSha256: XIAO_C3_R5_SHA } as const
export function isR5Mapping(value: XiaoC3Mapping | undefined) {
  return value?.mappingRevision === XIAO_C3_R5 && value.mappingSha256 === XIAO_C3_R5_SHA
}
export function mappingIssue(value: XiaoC3Mapping) {
  return (value.mappingRevision !== undefined || value.mappingSha256 !== undefined) && !isR5Mapping(value)
}
type MappingPart = { type: string; boardProfile?: XiaoC3Mapping & { boardId: string }; boardSeat?: { profile: string; boardId?: string } }
export function xiaoC3DocIssue(doc: { parts: MappingPart[] }, boardId?: string) {
  const board = doc.parts.find(part => part.type === 'board')
  if (boardId !== XIAO_C3 && board?.boardProfile?.boardId !== XIAO_C3 && board?.boardSeat?.boardId !== XIAO_C3) return undefined
  if (!isR5Mapping(board?.boardProfile) || (board?.boardSeat && board.boardSeat.profile !== XIAO_C3_R5))
    return 'Ánh xạ XIAO C3 cũ: chỉ xem/xuất. Tạo bản sao R5, rà soát và nối lại các net trước khi chấp nhận.'
}
