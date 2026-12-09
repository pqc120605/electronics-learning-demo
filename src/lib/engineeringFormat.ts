/** Display only: solver numbers and machine-readable exports keep their values. */
export function formatEngineering(value: number | undefined, unit: string): string {
  if (value === undefined || !Number.isFinite(value)) return '—'
  if (value === 0) return `0 ${unit}`
  const scales: readonly [number, string][] = [[1e12, 'T'], [1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']]
  const magnitude = Math.abs(value)
  if (magnitude < 1e-12 || magnitude >= 1e15) return `${value.toExponential(3).replace('.', ',')} ${unit}`
  let index = scales.findIndex(([scale]) => magnitude >= scale)
  let scaled = value / scales[index][0]
  // Promote a rounded boundary instead of displaying e.g. 1000 mA.
  if (Math.abs(Number(scaled.toPrecision(4))) >= 1000 && index > 0) {
    index -= 1
    scaled = value / scales[index][0]
  }
  return `${scaled.toLocaleString('vi-VN', { useGrouping: false, maximumFractionDigits: Math.abs(scaled) >= 100 ? 1 : Math.abs(scaled) >= 10 ? 2 : 3 })} ${scales[index][1]}${unit}`
}
