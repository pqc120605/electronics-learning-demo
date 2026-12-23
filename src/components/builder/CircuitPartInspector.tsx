import { lazy, Suspense, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { getComponentDefinition, type ComponentDefinition, type ComponentPin } from '../../data/componentRegistry'
import { getApprovedRemainingPart } from '../../data/approvedRemainingParts'
import { getCatalogPart } from '../../data/catalogParts'
import { getKitPartProfile } from '../../data/kitPartProfiles'
import type { CircuitPartV2 } from '../../lib/circuitDocV2'
import { circuitPartLabel, circuitPartValueText } from '../../lib/breadboardDiagram'
import { calculateLedResistor } from '../../lib/electronicsCalculators'
import { boardPinMatchesAnchor, type BoardDiagramPresentation } from '../../lib/boardTopView'
import { boardPartPins } from '../../lib/boardCircuitPins'
import { mandatoryOpenPinReason } from '../../lib/mandatoryOpenContactsR29'
import { useInspectionPointerMotion } from '../../lib/useInspectionPointerMotion'

const BoardTopInspector = lazy(() => import('../board/BoardTopInspector'))

// A preview must never change focus, the selected terminal or a pending wire.
// Use actual motion so scrolling a focused list under the mouse doesn't pick a neighbour.
export function useInspectionListHover(items: readonly unknown[]) {
  const pointerMotion = useInspectionPointerMotion()
  const [preview, setPreview] = useState<{ items: readonly unknown[]; id: string }>()
  const clear = () => setPreview(undefined)
  return {
    id: preview?.items === items ? preview.id : undefined,
    clear,
    handlers: (id: string) => ({
      onPointerMoveCapture(event: React.PointerEvent<HTMLButtonElement>) {
        if (event.pointerType === 'touch' || event.buttons || !pointerMotion.current?.moved) return
        if (preview?.items !== items || preview.id !== id) setPreview({ items, id })
      },
      onPointerLeave: clear,
      onPointerCancelCapture: clear,
      onClickCapture: clear,
    }),
  }
}

const pinRoles: Record<ComponentPin['electricalType'], string> = {
  input: 'Tín hiệu vào', output: 'Tín hiệu ra', bidirectional: 'Tín hiệu hai chiều',
  passive: 'Tiếp điểm thụ động', power: 'Nguồn', ground: 'Mass (GND)',
}

type SourcePartPad = { number: string | number; label: string; id?: string; sourceRole?: string }

function sourcePartPadRole(label: string) {
  if (/^NC\d*$/i.test(label)) return 'NC · xem hướng dẫn hãng'
  if (label === 'DNC') return 'Để hở theo tài liệu'
  if (label === '* · để hở') return 'Để hở trong mô hình'
  return undefined
}

function loosePartPinout(type: string): { source: string; revision: string; model: string; pads: SourcePartPad[] } | undefined {
  const kit = getKitPartProfile(type)
  if (kit) {
    const approved = getApprovedRemainingPart(type)
    const pads = approved?.pins.map(pin => ({ number: pin.pad, label: pin.label, id: pin.label === 'NC' ? undefined : pin.id }))
      ?? kit.pins.map(pin => ({ number: pin.physicalPin, label: pin.name, id: pin.id })).sort((a, b) => a.number - b.number)
    return { source: kit.url, revision: kit.revision, model: kit.model, pads }
  }
  const part = getCatalogPart(type)
  if (part?.id === type) return { source: part.source, revision: part.revision, model: `${part.mpn} · ${part.packageName}`,
    pads: part.pins.map(pin => ({ number: pin.pad, label: pin.label, id: pin.id, sourceRole: sourcePartPadRole(pin.label) })) }
  return undefined
}

function isVirtualPart(definition: ComponentDefinition | undefined) {
  return Boolean(definition?.virtualDc || definition?.virtualSignal)
}

export function loosePartPin(parts: readonly CircuitPartV2[], endpointKey: string | null) {
  if (!endpointKey) return undefined
  const separator = endpointKey.lastIndexOf(':')
  if (separator < 0) return undefined
  const part = parts.find(item => item.id === endpointKey.slice(0, separator))
  if (!part || part.type === 'board' || part.type === 'breadboard') return undefined
  const pin = boardPartPins(part).find(item => item.id === endpointKey.slice(separator + 1))
  if (!pin) return undefined
  const pad = loosePartPinout(part.type)?.pads.find(item => item.id === pin.id)
  return { part, pin, label: `${circuitPartLabel(part.type)} · ${part.id} · ${pin.label}`, physicalNumber: pad?.number, sourceRole: mandatoryOpenPinReason(part, pin.id) ?? pad?.sourceRole }
}

export function CircuitPartPinPreview({ terminal }: { terminal: NonNullable<ReturnType<typeof loosePartPin>> }) {
  return <aside className="freestyle-inspection-info" role="status" aria-label="Thông tin chân linh kiện rời">
    <strong>{terminal.label}</strong>
    <p>{terminal.physicalNumber !== undefined && `Chân ${terminal.physicalNumber} · `}{terminal.sourceRole ?? pinRoles[terminal.pin.electricalType]}</p>
  </aside>
}

export function CircuitPartPreview({ part, selected, overlay }: { part: CircuitPartV2; selected?: boolean; overlay?: boolean }) {
  const definition = getComponentDefinition(part.type)
  const value = circuitPartValueText(part)
  return <aside className={overlay ? 'freestyle-part-preview-overlay' : 'freestyle-inspection-info'}
    role="status" aria-label="Thông tin linh kiện rời" data-loose-part-info={part.id} data-inspection={selected ? 'selected' : 'preview'}>
    <strong>{circuitPartLabel(part.type, definition?.label)} · {part.id}{value && ` · ${value}`}</strong>
    <p>{definition?.explanation || 'Chưa có mô tả chức năng cho linh kiện này.'}</p>
    {isVirtualPart(definition) && <p>Phần tử ảo · hình học đại diện.</p>}
  </aside>
}

type Props = {
  part: CircuitPartV2
  presentation?: BoardDiagramPresentation
  onSave?: (value: CircuitPartV2['value']) => boolean | void
  ledSeries?: { resistorId: string; volts: number }
  onApplyResistor?: (id: string, value: CircuitPartV2['value']) => boolean | void
  selectedBoardPin?: string
  onInspectBoardPin?: (pinId: string) => void
  onClose: () => void
  actions?: ReactNode
}

export function CircuitPartInspector({ part, presentation, onSave, ledSeries, onApplyResistor, selectedBoardPin, onInspectBoardPin, onClose, actions }: Props) {
  const id = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])
  const definition = getComponentDefinition(part.type)
  const isCapacitor = part.type === 'capacitor'
  const savedValueText = part.value && circuitPartValueText(part)
  const canEdit = part.type === 'resistor' || isCapacitor
  const existing = isCapacitor ? part.value?.farad : part.value?.ohm ?? (part.type === 'resistor' ? 220 : undefined)
  const [text, setText] = useState(existing === undefined ? '' : String(existing))
  const [unit, setUnit] = useState(isCapacitor ? 'F' : 'Ω')
  const [notice, setNotice] = useState('')
  const [forwardVolts, setForwardVolts] = useState('2')
  const [currentMa, setCurrentMa] = useState('5')
  const [ledFeedback, setLedFeedback] = useState('')
  const [cadOpen, setCadOpen] = useState(false)
  const [cadPin, setCadPin] = useState<string>()
  const [cadRef, setCadRef] = useState('')
  const multipliers: Record<string, number> = isCapacitor
    ? { 'pF': 1e-12, 'nF': 1e-9, 'µF': 1e-6, 'F': 1 }
    : { 'Ω': 1, 'kΩ': 1e3, 'MΩ': 1e6 }
  const title = part.type === 'board' ? presentation?.name : circuitPartLabel(part.type, definition?.label)
  const boardFeatures = part.type === 'board' ? presentation?.model?.features : undefined
  const partPinout = part.type === 'board' || part.type === 'breadboard' ? undefined : loosePartPinout(part.type)
  const model = part.type === 'board' ? presentation?.model : undefined
  const cadModel = model?.pinPicking === false ? undefined : model
  const mappedId = selectedBoardPin && (part.boardProfile?.aliases[selectedBoardPin] ?? selectedBoardPin)
  const mappedPin = mappedId && (cadModel?.pins.find(pin => pin.id === mappedId)
    ?? cadModel?.pins.find(pin => boardPinMatchesAnchor(pin, presentation?.pinAnchors[mappedId])))

  function inspectCadPin(pinId: string) {
    setCadPin(pinId)
    const profile = part.boardProfile
    const pin = cadModel?.pins.find(item => item.id === pinId)
    if (profile && pin && boardPartPins(part).some(item => item.id === pinId)) {
      const aliases = Object.keys(profile.aliases).filter(alias => profile.aliases[alias] === pinId)
      onInspectBoardPin?.(selectedBoardPin === pinId || aliases.length !== 1 ? pinId : aliases[0])
      return
    }
    const matches = pin ? Object.entries(presentation?.pinAnchors ?? {}).filter(([, anchor]) => boardPinMatchesAnchor(pin, anchor)) : []
    const logical = matches.filter(([key]) => key !== pinId)
    onInspectBoardPin?.(logical.length === 1 ? logical[0][0] : matches.some(([key]) => key === pinId) ? pinId : '')
  }

  function save(event: FormEvent) {
    event.preventDefault()
    const value = Number(text.trim().replace(',', '.')) * multipliers[unit]
    if (!text.trim() || !Number.isFinite(value) || value <= 0) {
      setNotice('Nhập trị số lớn hơn 0 và chọn đúng đơn vị.')
      return
    }
    const label = `${text.trim()} ${unit}`
    const saved = onSave?.(isCapacitor ? { farad: value, label } : { ohm: value, label })
    if (saved !== false) setNotice(`Đã đổi thành ${label}.`)
  }

  function applyLedResistor(event: FormEvent) {
    event.preventDefault()
    if (!ledSeries || !onApplyResistor) return
    try {
      const { standardOhms } = calculateLedResistor(ledSeries.volts, Number(forwardVolts.replace(',', '.')), Number(currentMa.replace(',', '.')))
      const label = `${standardOhms} Ω`
      if (onApplyResistor(ledSeries.resistorId, { ohm: standardOhms, label }) === false) return
      if (part.id === ledSeries.resistorId) { setText(String(standardOhms)); setUnit('Ω'); setNotice('') }
      setLedFeedback(`Đã áp dụng ${label} cho ${ledSeries.resistorId}.`)
    } catch (error) {
      setLedFeedback(error instanceof Error ? error.message : 'Không tính được điện trở.')
    }
  }

  return <aside className="circuit-part-popup" aria-labelledby={id}>
    <header><h3 id={id} ref={heading} tabIndex={-1}>{title ?? part.type} <small>{part.id}</small></h3><button type="button" onClick={onClose} aria-label="Đóng thông tin linh kiện">×</button></header>
    {actions}
    <p>{part.type === 'board' && presentation ? presentation.revision : definition?.explanation}</p>
    {isVirtualPart(definition) && <p>Phần tử ảo · hình học đại diện.</p>}
    {part.type === 'board' && presentation ? <details><summary>Chân trên board</summary>
      <ul>{Object.entries(presentation.pinLabels).map(([pin, label]) => <li key={pin}>{label} <small>({pin})</small></li>)}</ul>
    </details> : partPinout ? <details>
      <summary>Sơ đồ chân nguồn</summary>
      <div className="board-pad-net-scroll" tabIndex={0} role="region" aria-label="Bảng sơ đồ chân linh kiện">
        <table>
          <caption>{partPinout.model}</caption>
          <thead><tr><th scope="col">Chân</th><th scope="col">Ký hiệu</th><th scope="col">Vai trò</th></tr></thead>
          <tbody>{partPinout.pads.map(({ number, label, id, sourceRole }, index) => {
            const pin = definition?.pins.find(candidate => candidate.id === id)
            return <tr key={`${number}:${index}`}><th scope="row">{number}</th><td>{label}</td>
              <td>{sourceRole ?? (pin ? pinRoles[pin.electricalType] : 'Chỉ tra cứu')}</td></tr>
          })}</tbody>
        </table>
      </div>
      <p><a href={partPinout.source} target="_blank" rel="noreferrer">Tài liệu chân nguồn · {partPinout.revision}</a></p>
    </details> : definition && <p>Chân: {definition.pins.map(pin => pin.label).join(' · ')}</p>}
    {boardFeatures && boardFeatures.length > 0 && <details>
      <summary>Linh kiện và cổng trên board</summary>
      <ul>{boardFeatures.map(feature => <li key={feature.id}><details>
        <summary>{feature.name}{feature.designator ? ` · ${feature.designator}` : ''}</summary>
        <p>{feature.plainDescription}</p>
        {feature.connection && <p>{feature.connection}</p>}
      </details></li>)}</ul>
    </details>}
    {cadModel && presentation?.topView && <details onToggle={event => setCadOpen(event.currentTarget.open)}>
      <summary>Tra chân và linh kiện theo CAD</summary>
      {cadOpen && <Suspense fallback={<p role="status">Đang tải thuộc tính CAD…</p>}>
        <BoardTopInspector top={presentation.topView} assetUrl={cadModel.assetUrl} pins={cadModel.pins} selectedPinId={cadPin ?? (mappedPin ? mappedPin.id : '')} featureRef={cadRef}
          onSelectComponent={ref => { setCadRef(ref); setCadPin(''); onInspectBoardPin?.('') }}
          onSelectPin={inspectCadPin} />
      </Suspense>}
    </details>}
    {savedValueText && <p>Trị số: {savedValueText}</p>}
    {canEdit && onSave && <form onSubmit={save} className="circuit-part-value">
      <label htmlFor={`${id}-value`}>Trị số {isCapacitor ? 'tụ điện' : 'điện trở'}</label>
      <div>
        <input id={`${id}-value`} inputMode="decimal" maxLength={24} value={text} onChange={event => { setText(event.target.value); setNotice('') }} />
        <select aria-label="Đơn vị trị số" value={unit} onChange={event => { setUnit(event.target.value); setNotice('') }}>
          {Object.keys(multipliers).map(value => <option key={value}>{value}</option>)}
        </select>
        <button type="submit">Áp dụng</button>
      </div>
      <small>Mô phỏng logic giữ nguyên. Trị số hiển thị trên mạch và sơ đồ.</small>
      {notice && <p role="status">{notice}</p>}
    </form>}
    {ledSeries && onApplyResistor && <details className="circuit-part-calculator">
      <summary>Tính điện trở LED</summary>
      <form onSubmit={applyLedResistor}>
        <p>Mức HIGH danh định của board là {ledSeries.volts.toLocaleString('vi-VN')} V. Vf và dòng mặc định là ví dụ. Dùng thông số linh kiện và giới hạn GPIO thực tế khi lắp ngoài web.</p>
        <label>Vf LED (V)<input inputMode="decimal" value={forwardVolts} onChange={event => { setForwardVolts(event.target.value); setLedFeedback('') }} /></label>
        <label>Dòng dự kiến (mA)<input inputMode="decimal" value={currentMa} onChange={event => { setCurrentMa(event.target.value); setLedFeedback('') }} /></label>
        <button type="submit">Tính và áp dụng giá trị E24</button>
        {ledFeedback && <p role="status">{ledFeedback}</p>}
      </form>
    </details>}
  </aside>
}
