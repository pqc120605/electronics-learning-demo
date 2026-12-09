import type { CircuitDocV2, CircuitEndpointV2, CircuitPartV2 } from './circuitDocV2'

const contacts: Record<string, Readonly<Record<string, { pad: number; model: string }>>> = {
  'ref5025-r3': { dnc1: { pad: 1, model: 'REF5025' }, dnc8: { pad: 8, model: 'REF5025' } },
  'vl53l0x-r4': { dnc: { pad: 8, model: 'VL53L0X' } },
  'drv8825-r5': { nc23: { pad: 23, model: 'DRV8825' } },
}

export function mandatoryOpenPinReason(part: Pick<CircuitPartV2, 'type'> | undefined, pinId: string) {
  const pins = part && Object.hasOwn(contacts, part.type) ? contacts[part.type] : undefined
  const contact = pins && Object.hasOwn(pins, pinId) ? pins[pinId] : undefined
  if (contact) return `${contact.model} · pad ${contact.pad} phải để hở theo tài liệu hãng.`
}

export function mandatoryOpenEndpointReason(parts: readonly CircuitPartV2[], endpoint: CircuitEndpointV2) {
  if (endpoint.kind === 'pin') return mandatoryOpenPinReason(parts.find(part => part.id === endpoint.partId), endpoint.pinId)
}

export function mandatoryOpenWireMessage(wireId: string, reason: string) {
  return `Dây ${wireId}: ${reason} Xóa dây hoặc chuyển đầu dây sang chân được phép trước khi chạy.`
}

export function mandatoryOpenRuntimeIssue(doc: Pick<CircuitDocV2, 'parts' | 'wires'>) {
  for (const wire of doc.wires) for (const endpoint of [wire.from, wire.to]) {
    const reason = mandatoryOpenEndpointReason(doc.parts, endpoint)
    if (reason) return mandatoryOpenWireMessage(wire.id, reason)
  }
}
