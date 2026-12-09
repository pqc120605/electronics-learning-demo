import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let server
let routeWires

before(async () => {
  server = await createServer({ configFile: false, envDir: false, logLevel: 'silent', server: { middlewareMode: true, watch: null, hmr: false } })
  ;({ routeWires } = await server.ssrLoadModule('/src/lib/wireRouter.ts'))
})

after(async () => { await server?.close() })

const pointsInside = (route, obstacle, pitch = 1.27) => route.points.slice(1, -1).some(([x, y]) => {
  const cx = Math.round(x / pitch) * pitch, cy = Math.round(y / pitch) * pitch
  return cx > obstacle.x && cx < obstacle.x + obstacle.width && cy > obstacle.y && cy < obstacle.y + obstacle.height
})

test('routes orthogonally with a one-cell lead at each endpoint', () => {
  const result = routeWires([{ id: 'wire-1', from: [0, 0], to: [10.16, 5.08], fromExit: 'E', toExit: 'W' }])
  assert.deepEqual(result.errors, [])
  const [route] = result.routes
  assert.deepEqual(route.points[0], [0, 0])
  assert.equal(route.points[1][1], 0)
  assert.ok(Math.abs(route.points[1][0]) >= 1.27)
  assert.deepEqual(route.points.at(-1), [10.16, 5.08])
  for (let i = 1; i < route.points.length; i += 1) assert.ok(route.points[i][0] === route.points[i - 1][0] || route.points[i][1] === route.points[i - 1][1])
})

test('routes around a footprint and reports a blocker when no route can be found', () => {
  const obstacle = { id: 'part', x: 2.54, y: -1.27, width: 5.08, height: 3.81 }
  const result = routeWires([{ id: 'wire-1', from: [0, 0], to: [10.16, 0], fromExit: 'E', toExit: 'W' }], [obstacle])
  assert.deepEqual(result.errors, [])
  assert.ok(!pointsInside(result.routes[0], obstacle))
  const enclosed = routeWires([{ id: 'wire-2', from: [0, 0], to: [10.16, 0] }], [
    { id: 'left', x: -2.54, y: -2.54, width: 1.27, height: 5.08 },
    { id: 'right', x: 1.27, y: -2.54, width: 1.27, height: 5.08 },
    { id: 'top', x: -1.27, y: -2.54, width: 3.81, height: 1.27 },
    { id: 'bottom', x: -1.27, y: 1.27, width: 3.81, height: 1.27 },
  ], { maxExpandedNodes: 500 })
  assert.equal(enclosed.routes.length, 0)
  assert.equal(enclosed.errors.length, 1)
})

test('routes from off-grid endpoints with orthogonal lead-ins without changing the endpoints', () => {
  const offGrid = routeWires([{ id: 'off-grid', from: [0.1, 0.3], to: [10.16, 0], fromExit: 'E', toExit: 'W' }])
  assert.deepEqual(offGrid.errors, [])
  const route = offGrid.routes[0]
  assert.deepEqual(route.points[0], [0.1, 0.3])
  assert.deepEqual(route.points.at(-1), [10.16, 0])
  for (let i = 1; i < route.points.length; i += 1) {
    assert.ok(route.points[i][0] === route.points[i - 1][0] || route.points[i][1] === route.points[i - 1][1], 'every segment is orthogonal')
  }
})

test('uses the other orthogonal elbow when the first path onto the grid is blocked', () => {
  const wire = { id: 'off-grid-corner', from: [0.1, 0.4], to: [10.16, 0], fromExit: 'E', toExit: 'W' }
  const obstacle = { id: 'corner', x: 0.02, y: 0.35, width: 0.05, height: 0.1 }
  const result = routeWires([wire], [obstacle])
  assert.deepEqual(result.errors, [])
  const [route] = result.routes
  assert.deepEqual(route.points[0], wire.from)
  assert.deepEqual(route.points[1], [wire.from[0], 0])
  assert.deepEqual(route.points.at(-1), wire.to)
  for (const [index, point] of route.points.slice(1).entries()) {
    const previous = route.points[index]
    assert.ok(point[0] === previous[0] || point[1] === previous[1])
  }
})

test('checks the entire terminal escape against footprints between grid cells', () => {
  const wire = { id: 'blocked-lead', from: [0, 0], to: [10.16, 0], fromExit: 'E', toExit: 'W' }
  const obstacle = { id: 'between-cells', x: 0.45, y: -0.3, width: 0.2, height: 0.6 }
  const blocked = routeWires([wire], [obstacle])
  assert.deepEqual(blocked.routes, [])
  assert.match(blocked.errors[0]?.reason, /Không thoát được/)

  const open = routeWires([{ ...wire, fromExit: undefined }], [obstacle])
  assert.deepEqual(open.errors, [])
  assert.deepEqual(open.routes[0].points.slice(0, 2), [[0, 0], [0, -1.27]])
})

test('routes around a footprint between grid points in the middle of a wire', () => {
  const wire = { id: 'narrow-footprint', from: [0, 0], to: [10.16, 0], fromExit: 'E', toExit: 'W' }
  const footprint = { id: 'middle', x: 4.2, y: -0.3, width: 0.2, height: 0.6 }
  const result = routeWires([wire], [footprint])
  assert.deepEqual(result.errors, [])
  const [route] = result.routes
  assert.deepEqual(route.points[0], wire.from)
  assert.deepEqual(route.points.at(-1), wire.to)
  for (const [index, point] of route.points.slice(1).entries()) {
    const [x, y] = route.points[index]
    if (y === point[1] && y > footprint.y && y < footprint.y + footprint.height) {
      assert.ok(Math.max(x, point[0]) <= footprint.x || Math.min(x, point[0]) >= footprint.x + footprint.width)
    } else if (x === point[0] && x > footprint.x && x < footprint.x + footprint.width) {
      assert.ok(Math.max(y, point[1]) <= footprint.y || Math.min(y, point[1]) >= footprint.y + footprint.height)
    }
  }
})

test('does not route through an endpoint footprint', () => {
  const throughPart = routeWires([{ id: 'wire-1', from: [2.54, 0], to: [10.16, 0], fromExit: 'E', toExit: 'W', fromObstacleId: 'part' }], [
    { id: 'part', x: 0, y: -1.27, width: 5.08, height: 2.54 },
  ])
  assert.equal(throughPart.errors.length, 0)
  const route = throughPart.routes[0]
  assert.ok(route.points[1][0] >= 6.35, 'endpoint lead exits the part before routing')
})

test('sorts wires and resolves ties deterministically', () => {
  const wires = [
    { id: 'b', from: [0, 0], to: [10.16, 0], fromExit: 'E', toExit: 'W' },
    { id: 'a', from: [0, 2.54], to: [10.16, 2.54], fromExit: 'E', toExit: 'W' },
  ]
  const first = routeWires(wires)
  const second = routeWires([...wires].reverse())
  assert.deepEqual(first.routes, second.routes)
  assert.deepEqual(first.routes.map(route => route.id), ['a', 'b'])
})

test('routes a 16-wire seven-segment-like layout under the 200 ms target', () => {
  const wires = Array.from({ length: 16 }, (_, index) => ({
    id: `wire-${String(index).padStart(2, '0')}`,
    from: [0, index * 2.54],
    to: [60.96, index * 2.54 + 1.27],
    fromExit: 'E',
    toExit: 'W',
  }))
  const result = routeWires(wires, [{ id: 'small-footprint', x: 25.4, y: 0, width: 10.16, height: 5.08 }])
  assert.equal(result.errors.length, 0, result.errors.map(error => error.reason).join('; '))
  assert.equal(result.routes.length, 16)
  assert.ok(result.elapsedMs < 200, `routing took ${result.elapsedMs.toFixed(2)} ms`)
})

test('shares only the escape of the same stable terminal while keeping distinct wire routes', () => {
  const wires = [
    { id: 'a', from: [0, 0], to: [15.24, 5.08], fromExit: 'E', toExit: 'W', fromEndpointKey: 'board:pad1' },
    { id: 'b', from: [0, 0], to: [15.24, -5.08], fromExit: 'E', toExit: 'W', fromEndpointKey: 'board:pad1' },
    { id: 'c', to: [0, 0], from: [20.32, 10.16], toExit: 'E', fromExit: 'W', toEndpointKey: 'board:pad1' },
  ]
  const result = routeWires(wires)
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.routes.map(x => x.id), ['a', 'b', 'c'])
  assert.deepEqual(result.routes, routeWires([...wires].reverse()).routes)
  for (let i = 0; i < wires.length; i++) {
    assert.deepEqual(result.routes[i].points[0], wires[i].from)
    assert.deepEqual(result.routes[i].points.at(-1), wires[i].to)
  }
})

test('coincident terminals without identical stable identity cannot share an escape', () => {
  const first = { id: 'a', from: [0, 0], to: [15.24, 5.08], fromExit: 'E', toExit: 'W', fromEndpointKey: 'board:pad1' }
  const second = { id: 'b', from: [0, 0], to: [15.24, -5.08], fromExit: 'E', toExit: 'W' }
  for (const endpoint of [undefined, '', 'other:pad1']) {
    const result = routeWires([first, { ...second, fromEndpointKey: endpoint }])
    assert.equal(result.routes.length, 1)
    assert.match(result.errors[0].reason, /chồng/)
  }
  // Identity does not authorize a different physical point or footprint owner,
  // even when the two exact points round to the same router grid cell.
  for (const changed of [{ from: [0.1, 0] }, { fromObstacleId: 'other-board' }]) {
    const result = routeWires([first, { ...second, fromEndpointKey: 'board:pad1', ...changed }])
    assert.equal(result.routes.length, 1)
    assert.match(result.errors[0].reason, /chồng/)
  }
})

test('stable identity does not permit reusing the middle of another route', () => {
  const wires = ['a', 'b'].map(id => ({ id, from: [0, 0], to: [15.24, 0], fromExit: 'E', toExit: 'W', fromEndpointKey: 'board:pad1', toEndpointKey: 'led:anode' }))
  const result = routeWires(wires)
  assert.deepEqual(result.errors, [])
  assert.equal(result.routes.length, 2)
  assert.notDeepEqual(result.routes[0].points, result.routes[1].points)
  const edges = points => {
    const out = new Set()
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1].map(v => Math.round(v / 1.27)), b = points[i].map(v => Math.round(v / 1.27))
      const dx = Math.sign(b[0] - a[0]), dy = Math.sign(b[1] - a[1])
      for (let k = 0; k < Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]); k++) {
        const x = a[0] + dx * k, y = a[1] + dy * k
        out.add(dx ? `h:${Math.min(x, x + dx)}:${y}` : `v:${x}:${Math.min(y, y + dy)}`)
      }
    }
    return out
  }
  const a = edges(result.routes[0].points), b = edges(result.routes[1].points)
  assert.deepEqual([...a].filter(edge => b.has(edge)).sort(), ['h:0:0', 'h:11:0'])
})
