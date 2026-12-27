export type RouterPoint = readonly [x: number, y: number]
export type RouterObstacle = { id: string; x: number; y: number; width: number; height: number }
export type RouterWire = { id: string; from: RouterPoint; to: RouterPoint; fromExit?: 'N' | 'E' | 'S' | 'W'; toExit?: 'N' | 'E' | 'S' | 'W'; fromObstacleId?: string; toObstacleId?: string; fromEndpointKey?: string; toEndpointKey?: string; fromPhysicalKey?: string; toPhysicalKey?: string; role?: 'power' | 'ground' | 'signal' }
export type RoutedWire = { id: string; points: RouterPoint[]; bends: number; warning?: string }
export type WireRouteResult = { routes: RoutedWire[]; errors: Array<{ wireId: string; reason: string }>; elapsedMs: number }
export type WireRouterOptions = { pitchMm?: number; clearanceMm?: number; maxExpandedNodes?: number; /** Free cells around the endpoints that a route may use. */ marginCells?: number; /** Cost of a cell shared with another wire. Without it, wires never share a cell. */ sharedCellCost?: number }

type Direction = 0 | 1 | 2 | 3
type Cell = { x: number; y: number; direction: Direction | -1; g: number; f: number; parent?: string }
type OccupiedEdges = { all: Set<string>; horizontal: Set<string>; vertical: Set<string> }
const DIRECTIONS: ReadonlyArray<{ name: 'N' | 'E' | 'S' | 'W'; dx: number; dy: number }> = [
  { name: 'N', dx: 0, dy: -1 }, { name: 'E', dx: 1, dy: 0 }, { name: 'S', dx: 0, dy: 1 }, { name: 'W', dx: -1, dy: 0 },
]
const keyOf = (x: number, y: number, direction: number) => `${x},${y},${direction}`
const compare = (a: Cell, b: Cell) => a.f - b.f || b.g - a.g || a.direction - b.direction || a.y - b.y || a.x - b.x
const manhattan = (x: number, y: number, goalX: number, goalY: number) => Math.abs(goalX - x) + Math.abs(goalY - y)
const samePoint = (a: RouterPoint, b: RouterPoint) => Math.abs(a[0] - b[0]) < 1e-8 && Math.abs(a[1] - b[1]) < 1e-8

function heapPush(heap: Cell[], value: Cell): void {
  let index = heap.push(value) - 1
  while (index > 0) {
    const parent = Math.floor((index - 1) / 2)
    if (compare(heap[parent], value) <= 0) break
    heap[index] = heap[parent]
    index = parent
  }
  heap[index] = value
}

function heapPop(heap: Cell[]): Cell | undefined {
  const first = heap[0]
  const last = heap.pop()
  if (!first || !last || heap.length === 0) return first
  let index = 0
  while (true) {
    const left = index * 2 + 1, right = left + 1
    if (left >= heap.length) break
    const child = right < heap.length && compare(heap[right], heap[left]) < 0 ? right : left
    if (compare(last, heap[child]) <= 0) break
    heap[index] = heap[child]
    index = child
  }
  heap[index] = last
  return first
}

function inside(point: RouterPoint, obstacle: RouterObstacle, padding: number): boolean {
  return point[0] >= obstacle.x - padding && point[0] <= obstacle.x + obstacle.width + padding
    && point[1] >= obstacle.y - padding && point[1] <= obstacle.y + obstacle.height + padding
}

const hKey = (x: number, y: number) => `h:${x}:${y}`
const vKey = (x: number, y: number) => `v:${x}:${y}`

function edgeCost(x: number, y: number, dx: number, dy: number, occupied: OccupiedEdges, shared?: number): number | null {
  if (dx !== 0) {
    const key = hKey(Math.min(x, x + dx), y)
    if (occupied.all.has(key)) return shared ?? null
    const crossings = [x, x + dx].reduce((count, px) => count + (occupied.vertical.has(vKey(px, y - 1)) || occupied.vertical.has(vKey(px, y)) ? 1 : 0), 0)
    return 1 + crossings * 5
  }
  const key = vKey(x, Math.min(y, y + dy))
  if (occupied.all.has(key)) return shared ?? null
  const crossings = [y, y + dy].reduce((count, py) => count + (occupied.horizontal.has(hKey(x - 1, py)) || occupied.horizontal.has(hKey(x, py)) ? 1 : 0), 0)
  return 1 + crossings * 5
}

function addOccupiedSegment(occupied: OccupiedEdges, a: RouterPoint, b: RouterPoint, pitch: number): void {
  const ax = Math.round(a[0] / pitch), ay = Math.round(a[1] / pitch)
  const bx = Math.round(b[0] / pitch), by = Math.round(b[1] / pitch)
  const dx = Math.sign(bx - ax), dy = Math.sign(by - ay)
  const length = Math.abs(bx - ax) + Math.abs(by - ay)
  for (let index = 0; index < length; index += 1) {
    const x = ax + dx * index, y = ay + dy * index
    const key = dx ? hKey(Math.min(x, x + dx), y) : vKey(x, Math.min(y, y + dy))
    occupied.all.add(key)
    if (dx) occupied.horizontal.add(key)
    else occupied.vertical.add(key)
  }
}

/** Only the exact same physical endpoint may share its fixed escape, never a middle route. */
function terminalIdentity(key: string | undefined, point: RouterPoint, owner: string | undefined): string | undefined {
  return key ? JSON.stringify([key, point[0], point[1], owner ?? null]) : undefined
}

function leadEdgeKeys(point: RouterPoint, exit: { cell: [number, number] }, pitch: number): string[] {
  const startX = Math.round(point[0] / pitch), startY = Math.round(point[1] / pitch)
  const dx = Math.sign(exit.cell[0] - startX), dy = Math.sign(exit.cell[1] - startY)
  const length = Math.abs(exit.cell[0] - startX) + Math.abs(exit.cell[1] - startY)
  return Array.from({ length }, (_, index) => {
    const x = startX + dx * index, y = startY + dy * index
    return dx ? hKey(Math.min(x, x + dx), y) : vKey(x, Math.min(y, y + dy))
  })
}

function leadOverlaps(edges: readonly string[], occupied: OccupiedEdges, sharedLeads: ReadonlyMap<string, string>, identity: string | undefined): boolean {
  return edges.some(key => occupied.all.has(key) && (!identity || sharedLeads.get(key) !== identity))
}

function simplify(points: RouterPoint[]): RouterPoint[] {
  const output: RouterPoint[] = []
  for (const point of points) {
    const last = output.at(-1)
    if (last && samePoint(last, point)) continue
    const before = output.at(-2)
    if (before && last && (Math.abs(before[0] - last[0]) < 1e-8 && Math.abs(last[0] - point[0]) < 1e-8
      || Math.abs(before[1] - last[1]) < 1e-8 && Math.abs(last[1] - point[1]) < 1e-8)) output.pop()
    output.push(point)
  }
  return output
}

function snapToRouterGrid(point: RouterPoint, pitch: number): RouterPoint {
  return [Math.round(point[0] / pitch) * pitch, Math.round(point[1] / pitch) * pitch]
}

/** Connect an exact component terminal to the A* grid using only orthogonal segments. */
function orthogonalStub(point: RouterPoint, gridPoint: RouterPoint, obstacles: readonly RouterObstacle[], padding: number, owner?: string): RouterPoint[] | undefined {
  const elbows: RouterPoint[] = [[gridPoint[0], point[1]], [point[0], gridPoint[1]]]
  for (const elbow of elbows) {
    const stub = samePoint(elbow, point) || samePoint(elbow, gridPoint) ? [gridPoint] : [elbow, gridPoint]
    if (stub.every((end, index) => !crossesForeignFootprint(stub[index - 1] ?? point, end, obstacles, padding, owner))) return stub
  }
}

function segmentCrossesObstacle(a: RouterPoint, b: RouterPoint, obstacle: RouterObstacle, padding: number): boolean {
  const left = obstacle.x - padding, right = obstacle.x + obstacle.width + padding
  const top = obstacle.y - padding, bottom = obstacle.y + obstacle.height + padding
  if (Math.abs(a[1] - b[1]) < 1e-8) {
    return a[1] > top && a[1] < bottom && Math.max(Math.min(a[0], b[0]), left) < Math.min(Math.max(a[0], b[0]), right)
  }
  if (Math.abs(a[0] - b[0]) < 1e-8) {
    return a[0] > left && a[0] < right && Math.max(Math.min(a[1], b[1]), top) < Math.min(Math.max(a[1], b[1]), bottom)
  }
  return true
}

function crossesForeignFootprint(from: RouterPoint, to: RouterPoint, obstacles: readonly RouterObstacle[], padding: number, owner?: string): boolean {
  return obstacles.some(obstacle => obstacle.id !== owner && segmentCrossesObstacle(from, to, obstacle, padding))
}

function bendsOf(points: readonly RouterPoint[]): number {
  let bends = 0
  for (let index = 2; index < points.length; index += 1) {
    const a = points[index - 2], b = points[index - 1], c = points[index]
    if (Math.abs(a[0] - b[0]) > 1e-8 && Math.abs(b[0] - c[0]) > 1e-8
      || Math.abs(a[1] - b[1]) > 1e-8 && Math.abs(b[1] - c[1]) > 1e-8) bends += 1
  }
  return bends
}

function exitCell(point: RouterPoint, preferred: RouterWire['fromExit'], obstacleId: string | undefined, obstacles: readonly RouterObstacle[], padding: number, pitch = 1.27): { cell: [number, number]; lead: RouterPoint } | null {
  const x = Math.round(point[0] / pitch), y = Math.round(point[1] / pitch)
  const selected = preferred ? DIRECTIONS.findIndex(direction => direction.name === preferred) : -1
  const order = selected >= 0 ? [selected] : [0, 1, 2, 3]
  for (const index of order) {
    const direction = DIRECTIONS[index as Direction]
    for (let step = 1; step <= 32; step += 1) {
      const cell: [number, number] = [x + direction.dx * step, y + direction.dy * step]
      const position: RouterPoint = [cell[0] * pitch, cell[1] * pitch]
      const previous: RouterPoint = [(cell[0] - direction.dx) * pitch, (cell[1] - direction.dy) * pitch]
      if (crossesForeignFootprint(previous, position, obstacles, padding, obstacleId)) break
      const obstructions = obstacles.filter(obstacle => inside(position, obstacle, padding))
      if (obstructions.length === 0) return { cell, lead: position }
      if (!obstacleId || obstructions.some(obstacle => obstacle.id !== obstacleId)) break
    }
  }
  return null
}

function findPath(start: [number, number], goal: [number, number], pitch: number, obstacles: readonly RouterObstacle[], padding: number, occupied: OccupiedEdges, maxExpanded: number, margin = 2, shared?: number): RouterPoint[] | null {
  const endpointBounds = { minX: Math.min(start[0], goal[0]), maxX: Math.max(start[0], goal[0]), minY: Math.min(start[1], goal[1]), maxY: Math.max(start[1], goal[1]) }
  const nearby = obstacles.filter(obstacle => obstacle.x / pitch <= endpointBounds.maxX + 4 && (obstacle.x + obstacle.width) / pitch >= endpointBounds.minX - 4
    && obstacle.y / pitch <= endpointBounds.maxY + 4 && (obstacle.y + obstacle.height) / pitch >= endpointBounds.minY - 4)
  const minX = Math.floor(Math.min(endpointBounds.minX, ...nearby.map(item => item.x / pitch))) - margin
  const maxX = Math.ceil(Math.max(endpointBounds.maxX, ...nearby.map(item => (item.x + item.width) / pitch))) + margin
  const minY = Math.floor(Math.min(endpointBounds.minY, ...nearby.map(item => item.y / pitch))) - margin
  const maxY = Math.ceil(Math.max(endpointBounds.maxY, ...nearby.map(item => (item.y + item.height) / pitch))) + margin
  const open: Cell[] = [{ x: start[0], y: start[1], direction: -1, g: 0, f: manhattan(start[0], start[1], goal[0], goal[1]) }]
  const best = new Map<string, number>([[keyOf(start[0], start[1], -1), 0]])
  const parents = new Map<string, string>()
  let expanded = 0
  while (open.length && expanded < maxExpanded) {
    const current = heapPop(open)!
    const currentKey = keyOf(current.x, current.y, current.direction)
    if (current.g !== best.get(currentKey)) continue
    expanded += 1
    if (current.x === goal[0] && current.y === goal[1]) {
      const cells: RouterPoint[] = []
      let key = currentKey
      while (true) {
        const [x, y] = key.split(',').map(Number)
        cells.push([x * pitch, y * pitch])
        const parent = parents.get(key)
        if (!parent) break
        key = parent
      }
      return cells.reverse()
    }
    const from: RouterPoint = [current.x * pitch, current.y * pitch]
    for (const [direction, vector] of DIRECTIONS.entries()) {
      const x = current.x + vector.dx, y = current.y + vector.dy
      if (x < minX || x > maxX || y < minY || y > maxY) continue
      const edge = edgeCost(current.x, current.y, vector.dx, vector.dy, occupied, shared)
      if (edge === null) continue
      const to: RouterPoint = [x * pitch, y * pitch]
      if (obstacles.some(obstacle => inside(to, obstacle, padding) || segmentCrossesObstacle(from, to, obstacle, padding))) continue
      const turnCost = current.direction >= 0 && current.direction !== direction ? 3 : 0
      const g = current.g + edge + turnCost
      const key = keyOf(x, y, direction)
      if (g >= (best.get(key) ?? Infinity)) continue
      best.set(key, g)
      parents.set(key, currentKey)
      const next = { x, y, direction: direction as Direction, g, f: g + manhattan(x, y, goal[0], goal[1]) }
      heapPush(open, next)
    }
  }
  return null
}

/** A* orthogonal router. A failed wire is returned as an error; it is never drawn as a guessed straight line. */
export function routeWires(wires: readonly RouterWire[], obstacles: readonly RouterObstacle[] = [], options: WireRouterOptions = {}): WireRouteResult {
  const started = performance.now()
  const pitch = options.pitchMm ?? 1.27
  const padding = options.clearanceMm ?? 0
  const maxExpanded = options.maxExpandedNodes ?? 100_000
  if (!Number.isFinite(pitch) || pitch <= 0) return { routes: [], errors: wires.map(wire => ({ wireId: wire.id, reason: 'pitchMm phải lớn hơn 0.' })), elapsedMs: performance.now() - started }
  const errors: WireRouteResult['errors'] = []
  const routes: RoutedWire[] = []
  const occupied: OccupiedEdges = { all: new Set(), horizontal: new Set(), vertical: new Set() }
  const sharedLeads = new Map<string, string>()
  // Reserve every terminal's escape before routing the first wire. Otherwise
  // an early A* path can consume a later terminal's only legal escape segment,
  // making a valid circuit lose a wire solely because of wire ID sort order.
  const reserved: OccupiedEdges = { all: new Set(), horizontal: new Set(), vertical: new Set() }
  for (const wire of wires) {
    if ([...wire.from, ...wire.to].some(value => !Number.isFinite(value))) continue
    for (const [point, preferred, owner] of [[wire.from, wire.fromExit, wire.fromObstacleId], [wire.to, wire.toExit, wire.toObstacleId]] as const) {
      const snapped = snapToRouterGrid(point, pitch)
      if (!orthogonalStub(point, snapped, obstacles, padding, owner)) continue
      const exit = exitCell(snapped, preferred, owner, obstacles, padding, pitch)
      if (exit) addOccupiedSegment(reserved, snapped, exit.lead, pitch)
    }
  }
  for (const wire of [...wires].sort((a, b) => a.id.localeCompare(b.id, 'en'))) {
    const coordinates = [...wire.from, ...wire.to]
    if (!wire.id || coordinates.some(value => !Number.isFinite(value))) { errors.push({ wireId: wire.id, reason: 'Dây thiếu id hoặc tọa độ không hữu hạn.' }); continue }
    const fromGridPoint = snapToRouterGrid(wire.from, pitch)
    const toGridPoint = snapToRouterGrid(wire.to, pitch)
    const fromStub = orthogonalStub(wire.from, fromGridPoint, obstacles, padding, wire.fromObstacleId)
    const toStub = orthogonalStub(wire.to, toGridPoint, obstacles, padding, wire.toObstacleId)
    if (!fromStub || !toStub) {
      errors.push({ wireId: wire.id, reason: 'Đoạn nối vuông góc từ terminal tới lưới đi xuyên footprint khác.' }); continue
    }
    const from = exitCell(fromGridPoint, wire.fromExit, wire.fromObstacleId, obstacles, padding, pitch)
    const to = exitCell(toGridPoint, wire.toExit, wire.toObstacleId, obstacles, padding, pitch)
    if (!from || !to) { errors.push({ wireId: wire.id, reason: 'Không thoát được khỏi footprint theo một đoạn vuông góc.' }); continue }
    const fromIdentity = terminalIdentity(wire.fromPhysicalKey ?? wire.fromEndpointKey, wire.from, wire.fromObstacleId)
    const toIdentity = terminalIdentity(wire.toPhysicalKey ?? wire.toEndpointKey, wire.to, wire.toObstacleId)
    const fromEdges = leadEdgeKeys(fromGridPoint, from, pitch), toEdges = leadEdgeKeys(toGridPoint, to, pitch)
    if (options.sharedCellCost === undefined && (leadOverlaps(fromEdges, occupied, sharedLeads, fromIdentity) || leadOverlaps(toEdges, occupied, sharedLeads, toIdentity))) { errors.push({ wireId: wire.id, reason: 'Đoạn thoát của dây sẽ chồng lên dây đã định tuyến.' }); continue }
    const routeOccupied: OccupiedEdges = {
      all: new Set([...occupied.all, ...reserved.all]),
      horizontal: new Set([...occupied.horizontal, ...reserved.horizontal]),
      vertical: new Set([...occupied.vertical, ...reserved.vertical]),
    }
    addOccupiedSegment(routeOccupied, wire.from, from.lead, pitch)
    addOccupiedSegment(routeOccupied, wire.to, to.lead, pitch)
    const path = findPath(from.cell, to.cell, pitch, obstacles, padding, routeOccupied, maxExpanded, options.marginCells, options.sharedCellCost)
    if (!path) { errors.push({ wireId: wire.id, reason: 'Không tìm thấy đường orthogonal tránh footprint và dây chồng.' }); continue }
    const points = simplify([wire.from, ...fromStub, from.lead, ...path.slice(1, -1), to.lead, ...[...toStub].reverse(), wire.to])
    const bends = bendsOf(points)
    routes.push({ id: wire.id, points, bends, ...(bends > 3 ? { warning: 'Dây có hơn 3 góc rẽ.' } : {}) })
    const current: OccupiedEdges = { all: new Set(), horizontal: new Set(), vertical: new Set() }
    for (let index = 1; index < points.length; index += 1) addOccupiedSegment(current, points[index - 1], points[index], pitch)
    for (const key of current.all) { occupied.all.add(key); sharedLeads.delete(key) }
    for (const key of current.horizontal) occupied.horizontal.add(key)
    for (const key of current.vertical) occupied.vertical.add(key)
    for (const [edges, identity, otherEdges, otherIdentity] of [[fromEdges, fromIdentity, toEdges, toIdentity], [toEdges, toIdentity, fromEdges, fromIdentity]] as const) {
      if (!identity) continue
      for (const key of edges) {
        if (current.all.has(key) && (!otherEdges.includes(key) || otherIdentity === identity)) sharedLeads.set(key, identity)
      }
    }
  }
  return { routes, errors, elapsedMs: performance.now() - started }
}
