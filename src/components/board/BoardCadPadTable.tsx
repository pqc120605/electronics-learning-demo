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
      <table><caption>{lookup.reference} · {lookup.footprint}</caption><thead><tr><th scope="col">Pad</th><th scope="col">Dòng nguồn</th><th scope="col">Net PCB</th></tr></thead>
        <tbody>{lookup.sourcePads.map(pad => <tr key={pad.sourceRow}><th scope="row">{pad.number}</th><td>{pad.sourceRow}</td><td>{pad.net ?? 'Không có net trong PCB'}</td></tr>)}</tbody>
      </table></div> : <p className="board-pad-net-note">Không có pad điện.</p>}
    <p className="board-pad-net-note">Nguồn: {lookup.sourceFiles.map(file => file.path.split('/').at(-1)).join(' · ')}</p>
  </details>
  const revision = lookup.kind
  return <details key={`${boardId}:${feature!.id}`} className="board-pad-net-details" data-cad-pad-lookup-r17={revision === 'R17' ? feature!.id : undefined} data-cad-pad-lookup-r18={revision === 'R18' ? feature!.id : undefined} data-reference={lookup.reference} style={{ width: '100%', minWidth: 0, maxWidth: '100%', overflowWrap: 'anywhere' }}>
    <summary>Pad và net CAD · {lookup.reference} · {lookup.pads.length} pad</summary>
    {lookup.pads.length ? <div className="board-pad-net-scroll" role="region" aria-label={`Bảng pad ${lookup.reference} có thể cuộn`} tabIndex={0}>
      <table><caption>{lookup.reference} · {lookup.package}</caption>
        <thead><tr><th scope="col">Pad</th><th scope="col">Loại pad nguồn</th><th scope="col">Net CAD</th><th scope="col">Gate.pin schematic</th></tr></thead>
        <tbody>{lookup.pads.map(pad => <tr key={pad.number}><th scope="row">{pad.number}</th><td>{pad.padKind}</td><td>{pad.net ?? 'Không có net trong hai nguồn'}</td><td>{pad.schematicPins.length ? pad.schematicPins.map(p => `${p.gate}.${p.pin}`).join(', ') : 'Không có pin schematic được gán'}</td></tr>)}</tbody>
      </table></div> : <p className="board-pad-net-note">Không có pad điện.</p>}
    <p className="board-pad-net-note">Nguồn: {lookup.sourceFiles.map(file => file.path.split('/').at(-1)).join(' · ')}</p>
  </details>
}

function AdditionalSourcePadTable({ feature, boardId }: { feature?: BoardFeature; boardId: string }) {
  const lookup = getAdditionalSourcePadLookup(feature, boardId)
  if (!lookup) return null
  const { reference, pads, packageLabel, source, drawingOnly } = lookup
  return <details key={`${boardId}:${reference}`} className="board-pad-net-details" data-cad-pad-lookup-additional={reference}>
    <summary>Pad và net CAD · {reference} · {pads.length} dòng pad</summary>
    {pads.length > 0 ? <div className="board-pad-net-scroll" role="region" aria-label={`Bảng pad ${reference} có thể cuộn`} tabIndex={0}>
      <table>
        <caption>{reference} · {packageLabel}</caption>
        <thead><tr><th scope="col">Pad</th><th scope="col">Net nguồn</th></tr></thead>
        <tbody>{pads.map((pad, index) => <tr key={`${pad.number}:${index}`}><th scope="row">{pad.number}</th><td>{pad.net || 'Không ghi net trong nguồn'}</td></tr>)}</tbody>
      </table>
    </div> : <p>{drawingOnly ? 'Dấu căn chỉnh quang học trong PCB.' : 'Hồ sơ nguồn không có dòng pad cho mục này.'}</p>}
    <p className="board-pad-net-note">Nguồn {source}</p>
  </details>
}
