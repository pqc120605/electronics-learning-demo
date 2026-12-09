/** Describe source CAD identity only. A reference/package does not prove circuit
 * purpose, electrical ratings, population, polarity or a physical board variant. */
export function cadComponentLabel(reference: string, value: string, footprint: string): string {
  const type = /^R\d+$/.test(reference) && /RESPACK/i.test(footprint) ? 'Mạng điện trở'
    : /^R\d+$/.test(reference) ? 'Điện trở'
    : /^C\d+$/.test(reference) ? 'Tụ điện'
    : /CHIPLED/i.test(footprint) ? 'LED SMD'
    : /CRYSTAL|XTAL/i.test(footprint) ? 'Thạch anh' : undefined
  return [type, reference, value.trim() || 'chưa ghi trị số'].filter(Boolean).join(' · ')
}
