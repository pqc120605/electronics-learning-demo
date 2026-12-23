import type { partsGallery } from '../data/partsGallery'
import { getBoardModelEvidence } from '../data/boardModelSources'
import { componentMeshKindLabels, getComponentMeshForCatalog } from '../data/componentModels'
import { componentSourceLevels, getComponentSourceLevel } from '../data/componentReferences'
import { motionModels, type MotionModel } from '../data/motionSignalModels'
import { getCatalogModel } from './componentCatalog'
import { getSchematicSymbolKind } from './schematicLayoutV2'
import { getFreestylePartId } from './catalogPracticeLinks'

type Part = typeof partsGallery[number]
const scopes = {
  reference: 'Tham chiếu chân và hình dạng; không suy ra trạng thái điện.',
  'visual-only': 'Hình và chân để lắp. Chỉ xét hành vi trong bài có hỗ trợ riêng.',
  supported: 'Có hỗ trợ trong bài mẫu. Kết quả phụ thuộc cách nối và bài chạy.',
  analog: 'Mô hình tương tự trong phạm vi bài hỗ trợ, không phải mọi đặc tính của chip.',
  spice: 'Có mô hình SPICE theo bài. Phải chạy bộ giải mới có kết quả.',
  digital: 'Logic số trong bài được hỗ trợ, không suy ra điện áp hoặc dòng tải.',
  behavioral: 'Hành vi rút gọn theo tình huống, không mô phỏng đầy đủ IC.',
  interface: 'Mô hình giao tiếp theo bài, không thay thế chip hay firmware.',
  catalog: 'Tra cứu; chưa có linh kiện đặt riêng trên bàn tự do.',
  board: 'Tra hồ sơ board để xem ánh xạ chân và mức hỗ trợ chạy code.',
  breadboard: 'Đặt được trên bàn, dùng mạng lỗ nối. Không mô phỏng tiếp xúc vật lý.',
}

// Related teaching concepts do not imply a software driver or a specific module implementation.
export function conceptParts(m: MotionModel) {
  return m.id === 'encoder' ? ['rotary-encoder'] : m.parts
}

/** Keep package, pin, source, schematic, and behavior evidence separate. Variant scope beats generic registry defaults. */
export function catalogEvidence(item: Part) {
  const id = item.part.id, board = item.board?.id, breadboard = item.breadboard?.catalogId
  const placement = getFreestylePartId(id)
  const model = placement ? getCatalogModel(id) : undefined
  const mesh = getComponentMeshForCatalog(id)
  const boardEvidence = board ? getBoardModelEvidence(board) : undefined
  const scope = board ? 'board' : breadboard ? 'breadboard'
    : !placement ? 'catalog' : item.variant?.simulation ?? model?.simulation ?? 'reference'
  const geometry = board
    ? boardEvidence?.status === 'source-verified-cad' ? 'Board đối chiếu CAD nguồn' :
      boardEvidence?.status === 'educational-reconstruction' ? 'Board tái dựng giáo dục' : 'Hồ sơ board tham khảo'
    : mesh ? componentMeshKindLabels[mesh.kind] : 'Hình tham khảo'
  const symbol = placement ? getSchematicSymbolKind(placement) : undefined
  const pinCount = model?.pins.length ?? 0
  const anchorCount = model?.pins.filter(p => mesh?.pinsMm[p.id]?.every(Number.isFinite)).length ?? 0
  return {
    id, board, breadboard, placement, scope, geometry, symbol, pinCount, anchorCount,
    use: scopes[scope], meshId: mesh?.id, source: componentSourceLevels[getComponentSourceLevel(id)].label,
    related: motionModels.filter(m => conceptParts(m).includes(id)),
  }
}
