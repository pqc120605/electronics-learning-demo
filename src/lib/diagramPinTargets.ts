export type PinHitAnchor = Readonly<{ key: string; x: number; y: number }>
export type PinHitArea = Readonly<{ radius: number; points?: string }>

/** Partition enlarged visual hit areas by nearest physical anchor. Never shift the actual candidate. */
export function buildPinHitAreas(pins: readonly PinHitAnchor[], boundary: readonly PinHitAnchor[], radius: number) {
  const areas = new Map<string, PinHitArea>()
  if (!Number.isFinite(radius) || radius <= 0) return areas
  const reach = radius * 2
  const buckets = new Map<string, PinHitAnchor[]>()
  const cell = (v: number) => Math.floor(v / reach)
  for (const p of [...pins, ...boundary]) {
    if (!Number.isFinite(p.x + p.y)) continue
    const key = cell(p.x) + ':' + cell(p.y)
    const group = buckets.get(key)
    if (group) group.push(p)
    else buckets.set(key, [p])
  }
  for (const pin of pins) {
    if (!Number.isFinite(pin.x + pin.y)) continue
    let poly = [{ x: -radius, y: -radius }, { x: radius, y: -radius },
      { x: radius, y: radius }, { x: -radius, y: radius }]
    let clipped = false, coincident = false
    const px = cell(pin.x), py = cell(pin.y)
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const q of buckets.get((px + dx) + ':' + (py + dy)) ?? []) {
        if (q.key === pin.key) continue
        const vx = q.x - pin.x, vy = q.y - pin.y, dist = Math.hypot(vx, vy)
        if (dist < .001) { coincident = true; continue }
        if (dist >= reach) continue
        clipped = true
        // Leave a narrow neutral seam for truly ambiguous clicks, not an arbitrary adjacent choice.
        const bound = dist * (dist / 2 - Math.min(.4, dist * .04))
        const edge = (p: {x:number;y:number}) => p.x * vx + p.y * vy - bound
        poly = poly.flatMap((p, i) => {
          const prev = poly[(i + poly.length - 1) % poly.length]
          const a = edge(prev), b = edge(p)
          if ((a <= 0) === (b <= 0)) return b <= 0 ? [p] : []
          const t = a / (a - b), crossing = { x: prev.x + (p.x - prev.x) * t, y: prev.y + (p.y - prev.y) * t }
          return b <= 0 ? [crossing, p] : [crossing]
        })
      }
    }
    // An exact coincidence cannot be decided by geometry. Use the explicit pin-name picker.
    areas.set(pin.key, coincident ? { radius: 0 } : { radius, points: clipped ? poly.map(p => (p.x + pin.x) + ',' + (p.y + pin.y)).join(' ') : undefined })
  }
  return areas
}
