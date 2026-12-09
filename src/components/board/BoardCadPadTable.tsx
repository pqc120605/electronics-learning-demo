import type { BoardFeature } from './boardSceneTypes'
import { getBoardSourcePadLookup, getBoardSourcePadLookupFailure } from '../../lib/boardSourcePadLookup'
import {getEsp32CloneCaveatR22} from '../../lib/esp32CloneSourceCaveatR22'
import { getAdditionalSourcePadLookup } from '../../lib/sourceBoardInspection'

/** Source lookup only: deliberately no selection, terminal or wiring callbacks. */
export function BoardCadPadTable({ feature, boardId }: { feature?: BoardFeature; boardId: string }) {
  return <><BoardSourceCaveatR22 feature={feature} boardId={boardId}/><PadTable feature={feature} boardId={boardId}/>
    {feature?.topReference && <p className="board-pad-net-note"><a href={feature.topReference.source} target="_blank" rel="noreferrer">{feature.topReference.sourceLabel ?? 'Tài liệu kích thước package C190'} ↗</a></p>}</>
}
export function BoardSourceCaveatR22({ feature, boardId }: { feature?: BoardFeature; boardId: string }) {
  const caveat=getEsp32CloneCaveatR22(feature,boardId)
  return caveat?<p className="board-pad-net-note" data-source-caveat-r22={feature!.id}><a href={caveat.sourceUrl} target="_blank" rel="noreferrer">Nguồn giới hạn VDD/REGIN/VBUS · Silicon Labs CP2102/9 Rev.1.8, trang6/11 ↗</a></p>:null
}
function PadTable({ feature, boardId }: { feature?: BoardFeature; boardId: string }) {
  const lookup = getBoardSourcePadLookup(feature, boardId), failure = getBoardSourcePadLookupFailure(feature, boardId)
  if (!lookup) return failure
    ? <p role="note">Không tải được bảng pad/net {failure} của đúng nguồn. Hình board và các chân đã có vẫn dùng được; không dùng dữ liệu board khác để thay thế.</p>
    : <AdditionalSourcePadTable feature={feature} boardId={boardId}/>
  if (lookup.kind === 'R19.1') return <details key={`${boardId}:${feature!.id}`} className="board-pad-net-details" data-cad-pad-lookup-r19={feature!.id} data-reference={lookup.reference} style={{ width: '100%', minWidth: 0, maxWidth: '100%', overflowWrap: 'anywhere' }}>
    <summary>Pad và net CAD · {lookup.reference} · {lookup.sourcePads.length} dòng pad</summary>
    {lookup.sourcePads.length ? <div className="board-pad-net-scroll" role="region" aria-label={`Bảng pad ${lookup.reference} có thể cuộn`} tabIndex={0}>
      <table><caption>{lookup.reference} · {lookup.footprint} · chỉ PCB</caption><thead><tr><th scope="col">Pad</th><th scope="col">Dòng nguồn</th><th scope="col">Net PCB</th></tr></thead>
        <tbody>{lookup.sourcePads.map(pad => <tr key={pad.sourceRow}><th scope="row">{pad.number}</th><td>{pad.sourceRow}</td><td>{pad.net ?? 'Không có net trong PCB'}</td></tr>)}</tbody>
      </table></div> : <p className="board-pad-net-note">Hình vẽ nguồn không có pad, chỉ tra cứu qua danh sách; không phải linh kiện thiếu chân điện.</p>}
    <p className="board-pad-net-note">Tra cứu nguồn R19.1 · {lookup.revision} · chỉ PCB. Chưa đối chiếu độc lập đồ thị schematic. Số pad lặp được giữ từng dòng nguồn, không phải GPIO bổ sung. Không thêm chân nối dây, hình học, mô phỏng điện hoặc firmware; không xác nhận board thật.</p>
    <p className="board-pad-net-note">Nguồn: {lookup.sourceFiles.map(file => file.path.split('/').at(-1)).join(' · ')}. Chỉ áp dụng thiết kế clone Brij Modi; giữ ghi công và giới hạn model nguồn.</p>
  </details>
  const revision = lookup.kind
  return <details key={`${boardId}:${feature!.id}`} className="board-pad-net-details" data-cad-pad-lookup-r17={revision === 'R17' ? feature!.id : undefined} data-cad-pad-lookup-r18={revision === 'R18' ? feature!.id : undefined} data-reference={lookup.reference} style={{ width: '100%', minWidth: 0, maxWidth: '100%', overflowWrap: 'anywhere' }}>
    <summary>Pad và net CAD · {lookup.reference} · {lookup.pads.length} pad</summary>
    {lookup.pads.length ? <div className="board-pad-net-scroll" role="region" aria-label={`Bảng pad ${lookup.reference} có thể cuộn`} tabIndex={0}>
      <table><caption>{lookup.reference} · {lookup.package} · PCB đối chiếu schematic</caption>
        <thead><tr><th scope="col">Pad</th><th scope="col">Loại pad nguồn</th><th scope="col">Net CAD</th><th scope="col">Gate.pin schematic</th></tr></thead>
        <tbody>{lookup.pads.map(pad => <tr key={pad.number}><th scope="row">{pad.number}</th><td>{pad.padKind}</td><td>{pad.net ?? 'Không có net trong hai nguồn'}</td><td>{pad.schematicPins.length ? pad.schematicPins.map(p => `${p.gate}.${p.pin}`).join(', ') : 'Không có pin schematic được gán'}</td></tr>)}</tbody>
      </table></div> : <p className="board-pad-net-note">Dấu in CAD không có pad, không phải linh kiện thiếu chân điện.</p>}
    <p className="board-pad-net-note">Tra cứu nguồn {revision} · {lookup.revision}. Các dòng là pad hàn trong PCB đối chiếu schematic; không thêm chân nối dây, marker hoặc mô phỏng điện/firmware. Footprint có trong CAD không xác nhận linh kiện được lắp thật, kể cả các vị trí cảm biến dự phòng. “Không có net trong hai nguồn” khác với chân chưa hỗ trợ trong mô phỏng.</p>
    {lookup.kind === 'R18' && lookup.sourcePlacement && <p className="board-pad-net-note">Lớp package {lookup.sourceLayers?.join(', ')} · mặt {lookup.sourcePlacement.side === 'back' ? 'dưới' : 'trên'} · {lookup.sourcePlacement.rotationLiteral}. Đây là lớp package và mặt đặt trên board, không phải hai khái niệm tương đương. Các lớp 200/201 là hình tài liệu nguồn, không xác nhận thân linh kiện được lắp.</p>}
    {lookup.kind === 'R18' && lookup.recordClass.startsWith('source-documentation-drawing-layer') && <p className="board-pad-net-note">Hình tài liệu CAD · lớp {lookup.sourceLayers?.join(', ')} · chỉ tra cứu qua danh sách.</p>}
    <p className="board-pad-net-note">Nguồn: {lookup.sourceFiles.map(file => file.path.split('/').at(-1)).join(' · ')}. Danh tính, net và tên gate/pin giữ nguyên từ CAD Adafruit; xem tài liệu/ghi công của board để đối chiếu revision.</p>
  </details>
}

function AdditionalSourcePadTable({ feature, boardId }: { feature?: BoardFeature; boardId: string }) {
  const lookup = getAdditionalSourcePadLookup(feature, boardId)
  if (!lookup) return null
  const { reference, revision, pads, packageLabel, rotation, source, drawingOnly } = lookup
  return <details key={`${boardId}:${reference}`} className="board-pad-net-details" data-cad-pad-lookup-additional={reference}>
    <summary>Pad và net CAD · {reference} · {pads.length} dòng pad</summary>
    {pads.length > 0 ? <div className="board-pad-net-scroll" role="region" aria-label={`Bảng pad ${reference} có thể cuộn`} tabIndex={0}>
      <table>
        <caption>{reference} · {packageLabel}</caption>
        <thead><tr><th scope="col">Pad</th><th scope="col">Net nguồn</th></tr></thead>
        <tbody>{pads.map((pad, index) => <tr key={`${pad.number}:${index}`}><th scope="row">{pad.number}</th><td>{pad.net || 'Không ghi net trong nguồn'}</td></tr>)}</tbody>
      </table>
    </div> : <p>{drawingOnly ? 'Dấu căn chỉnh quang học trong PCB.' : 'Hồ sơ nguồn không có dòng pad cho mục này.'}</p>}
    <p className="board-pad-net-note">Nguồn {source} · {revision} · Góc đặt theo hồ sơ {rotation}°. Chỉ dùng để tra cứu.</p>
  </details>
}
