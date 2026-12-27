import {test,expect} from '@playwright/test'
const sceneModules=new WeakMap()
test.beforeEach(async({page})=>{page.on('request',request=>{if(new URL(request.url()).pathname==='/src/components/builder/AssemblyScene.ts')sceneModules.set(page,request.url())});await page.addInitScript(()=>localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1})));await page.route('**/api/local-tools/**',r=>r.fulfill({status:404}))})
async function captureScene(page){
 await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click()
 await expect(page.getByRole('region',{name:'Lắp mạch 3D'}).locator('canvas')).toBeVisible({timeout:25000})
 await expect.poll(()=>sceneModules.get(page),{message:'actual lazy scene module request'}).toBeTruthy()
 const url=sceneModules.get(page)
 expect(url,'capture the module actually loaded by the lazy app view, including its HMR revision').toBeTruthy()
 await page.evaluate(async url=>{const{AssemblyScene}=await import(url),update=AssemblyScene.prototype.update;AssemblyScene.prototype.update=function(...args){window.__focusScene=this;return update.apply(this,args)}},url)
 await page.getByRole('button',{name:'Lắp mạch 2D',exact:true}).click()
 await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click()
}
async function screenBody(page,nodeName,partId){return page.evaluate(({nodeName,partId})=>{
 const s=window.__focusScene,i=s.instances.find(i=>partId ? i.placement.partId===partId : i.placement.type==='board'),n=i?.asset.nodes.find(n=>n.nodeName===nodeName);if(!n)return null
 const m=i.model,r=s.canvas.getBoundingClientRect(),points=[];for(const x of [n.min[0],n.max[0]])for(const y of [n.min[1],n.max[1]])for(const z of [n.min[2],n.max[2]])points.push(s.project([m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]]))
 const minX=Math.min(...points.map(p=>p.x)),maxX=Math.max(...points.map(p=>p.x)),minY=Math.min(...points.map(p=>p.y)),maxY=Math.max(...points.map(p=>p.y));let hit=null
 for(const u of [.5,.25,.75,.1,.9])for(const v of [.5,.25,.75,.1,.9]){const x=r.x+minX+(maxX-minX)*u,y=r.y+minY+(maxY-minY)*v;if(x<r.x||x>r.right||y<r.y||y>r.bottom||y<0||y>innerHeight)continue;const pick=s.pick(x,y);if(pick?.partId===i.placement.partId&&pick.nodeName===nodeName){hit={x,y};break}}
 return{width:maxX-minX,height:maxY-minY,hit,camera:{target:s.target,distance:s.distance,azimuth:s.azimuth,elevation:s.elevation},placement:i.placement}
},{nodeName,partId})}

test.describe('connected wires across views', () => {
test.use({ hasTouch: true })
for (const width of [375, 1440]) test(`a selected pin highlights the same connected wires in 3D, breadboard and schematic at ${width}px`, async ({ page }) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 })
  await page.goto('/build/freestyle')
  const fixture = await page.evaluate(async () => {
    const f = await import('/src/lib/freestyle/freestyleCircuit.ts')
    const { createNetIndexV2 } = await import('/src/lib/circuitNetsV2.ts')
    const { withBoardPinProfile } = await import('/src/lib/boardCircuitPins.ts')
    const { freestylePresentation } = await import('/src/lib/freestyle/freestylePresentation.ts')
    const workspace = f.workspaceWithFreestyleBoard(f.blankFreestyleWorkspace(), 'esp32-devkit')
    const base = { ...workspace.doc, breadboards: f.createEmptyFreestyleDoc().breadboards }
    const profile = freestylePresentation(workspace.boardId, workspace.pinMap, base)
    const part = f.placePart(withBoardPinProfile(base, workspace.boardId, profile.pinAnchors), 'led', { col: 12, row: 2 })
    const pin = (partId, pinId) => ({ kind: 'pin', partId, pinId })
    const hole = holeId => ({ kind: 'hole', holeId })
    const branched = f.addFreestyleWire(part.doc, pin('board', 'right-2'), hole('bb1:4c'))
    const ledNet = f.addFreestyleWire(branched, hole('bb1:4d'), pin(part.partId, 'anode'))
    const doc = f.addFreestyleWire(ledNet, pin('board', 'right-15'), pin(part.partId, 'cathode'))
    const index = createNetIndexV2(doc)
    const first = index.netOf('board:right-2')
    const second = index.netOf('board:right-15')
    const raw = JSON.stringify({ ...workspace, doc })
    if (doc.wires.length !== 3 || first?.wireIds.size !== 2 || second?.wireIds.size !== 1 || !f.parseFreestyleWorkspace(raw)) {
      throw Error(`Invalid branched net fixture: ${doc.wires.length} wires, ${first?.wireIds.size}/${second?.wireIds.size} branches`)
    }
    localStorage.setItem('machmo-freestyle-v1', raw)
    return { raw, first: { key: first.key, ids: [...first.wireIds].sort() }, second: { key: second.key, ids: [...second.wireIds] } }
  })
  await page.goto('/build/freestyle?resume=1')
  await captureScene(page)
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  await scene.getByText(/^Chọn chân trong 3D/).click()
  const pin = scene.locator('button[data-pin-key="board:right-2"]')
  if (width === 375) await pin.tap()
  else await pin.press('Enter')
  const wireHighlights = () => page.evaluate(() => [...window.__focusScene.wireStyles]
    .filter(([, style]) => style.netHighlighted).map(([id]) => id).sort())
  await expect.poll(wireHighlights).toEqual(fixture.first.ids)
  await expect(scene.getByText(/Đang xem net/)).toContainText(fixture.first.key)
  await page.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).click()
  const highlighted2D = page.locator('.diagram-wire.is-net-highlighted')
  await expect(highlighted2D).toHaveCount(2)
  expect(await highlighted2D.evaluateAll(items => items.map(item => item.getAttribute('data-diagram-wire')).sort())).toEqual(fixture.first.ids)
  await expect(page.locator('[data-diagram-hole="bb1:4d"]')).toHaveClass(/is-same-net/)

  await page.getByRole('button', { name: 'Sơ đồ (Schematic)', exact: true }).click()
  await expect(page.locator(`.circuit-net-line.net-cross-probed[data-net-key="${fixture.first.key}"]`)).toHaveCount(1)
  await page.locator(`.circuit-net-line[data-net-key="${fixture.second.key}"] path[role="button"][tabindex="0"]`).press('Enter')
  await expect(page.locator(`.circuit-net-line.net-cross-probed[data-net-key="${fixture.second.key}"]`)).toHaveCount(1)
  await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  await expect.poll(wireHighlights).toEqual(fixture.second.ids)
  await expect(scene.getByText(/Đang xem net/)).toContainText(fixture.second.key)
  await scene.getByText('Danh sách dây 3D', { exact: true }).click()
  await scene.getByRole('button', { name: new RegExp(`^${fixture.first.ids[0]} ·`) }).press('Enter')
  await expect.poll(wireHighlights).toEqual([])
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(fixture.raw)
})
})

test('a visible Uno D3 body remains inspectable beside the ICSP header in 3D', async ({ page }) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/build/freestyle?board=arduino-uno-r3')
  await captureScene(page)
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo', { timeout: 25000 })
  await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
  await scene.locator('canvas').scrollIntoViewIfNeeded()
  const pinKey = 'board:pin-ICSP1-6'
  const points = await page.evaluate(pinKey => {
    const renderer = window.__focusScene
    const rect = renderer.canvas.getBoundingClientRect()
    const projected = renderer.project(renderer.plan.pinPoints[pinKey].map(mm => mm / 1000))
    const center = { x: rect.x + projected.x, y: rect.y + projected.y }
    const hitAt = (x, y) => {
      const hit = renderer.pickSurface(x, y)
      return hit?.kind === 'part' && hit.hit.partId === 'board' ? hit.hit.nodeName : null
    }
    let body
    for (const dx of [-6, 0, 6]) for (const dy of [-6, 0, 6]) {
      const x = Math.round(center.x + dx), y = Math.round(center.y + dy)
      if (Math.hypot(x - center.x, y - center.y) < 7 && hitAt(x, y) === 'D3') body = { x, y }
    }
    return { body, center }
  }, pinKey)
  expect(points.body, 'the nearest source triangle belongs to D3 within the ICSP pick radius').toBeTruthy()
  const saved = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  const before = await saved()
  await page.mouse.move(points.body.x, points.body.y)
  await expect(scene.locator('[data-board-feature-3d]')).toHaveAttribute('data-board-feature-3d', 'component-D3')
  await page.mouse.click(points.body.x, points.body.y)
  await expect(scene.locator('[data-selected-feature-actions]')).toHaveAttribute('data-selected-feature-actions', 'component-D3')
  await page.mouse.click(points.center.x, points.center.y)
  await expect(scene.locator(`button[data-pin-key="${pinKey}"]`)).toHaveAttribute('aria-pressed', 'true')
  expect(await saved()).toBe(before)
})

test('3D Uno R4 WiFi hover reuses board node names and still picks the R60 body', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/build/freestyle?board=arduino-uno-r4-wifi')
  await captureScene(page)
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  const canvas = scene.locator('canvas')
  await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo', { timeout: 25000 })
  await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
  await canvas.scrollIntoViewIfNeeded()
  await expect.poll(async () => Boolean((await screenBody(page, 'R60'))?.hit), { timeout: 15000 }).toBe(true)
  const { hit } = await screenBody(page, 'R60')
  const saved = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  const draft = await saved()
  await page.evaluate(() => {
    const renderer = window.__focusScene
    const method = typeof renderer.loadedNodeNames === 'function' ? 'loadedNodeNames' : 'nodeNames'
    const original = renderer[method]
    const sets = new Set()
    let calls = 0
    renderer[method] = function (partId) {
      const result = original.call(this, partId)
      if (partId === 'board' && result.size) { sets.add(result); calls++ }
      return result
    }
    window.__nodeNameReuse = () => ({ calls, distinctSets: sets.size, nodes: sets.values().next().value?.size })
  })
  const card = scene.locator('[data-board-feature-3d="cad-r60"]')
  for (let i = 0; i < 3; i++) {
    await page.mouse.move(hit.x, hit.y)
    await expect(card).toContainText('R60')
    await page.mouse.move(0, 0)
    await expect(card).toHaveCount(0)
  }
  await page.mouse.click(hit.x, hit.y)
  await expect(scene.locator('[data-selected-feature-actions]')).toHaveAttribute('data-selected-feature-actions', 'cad-r60')
  await expect(scene.getByRole('button', { name: 'Phóng gần linh kiện', exact: true })).toBeEnabled()
  const measured = await page.evaluate(() => window.__nodeNameReuse())
  console.log(JSON.stringify(measured))
  expect(measured.calls).toBeGreaterThanOrEqual(6)
  expect(measured.nodes).toBeGreaterThan(70)
  expect(measured.distinctSets).toBe(1)
  expect(await saved()).toBe(draft)
})

test('ESP32 underside PCB blocks a hidden header pin on the canvas, while the list still selects it', async ({ page }) => {
  test.setTimeout(90000)
  await page.goto('/build/freestyle?board=esp32-devkit')
  await captureScene(page)
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  const canvas = scene.locator('canvas')
  await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo')
  const raw = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  const key = 'board:right-2'
  const control = scene.locator(`button[data-pin-key="${key}"]`)
  const coordinates = () => page.evaluate(key => {
    const renderer = window.__focusScene
    const point = renderer.plan.pinPoints[key].map(mm => mm / 1000)
    const rect = renderer.canvas.getBoundingClientRect()
    const screen = renderer.project(point)
    const x = rect.left + screen.x, y = rect.top + screen.y
    const pick = renderer.pickSurface(x, y)
    const eye = renderer.camera().eye
    const delta = p => Math.hypot(...p.map((value, i) => value - eye[i]))
    const gap = pick?.kind === 'part' ? delta(point) - delta(pick.hit.pointMm.map(mm => mm / 1000)) : 0
    return { x, y, gap, visible: screen.visible, overCanvas: document.elementFromPoint(x, y) === renderer.canvas }
  }, key)

  await scene.getByRole('button', { name: 'Nhìn từ dưới', exact: true }).click()
  await canvas.scrollIntoViewIfNeeded()
  const hidden = await coordinates()
  expect(hidden.visible).toBe(true)
  expect(hidden.overCanvas).toBe(true)
  expect(hidden.gap).toBeGreaterThan(.001)
  await page.mouse.click(hidden.x, hidden.y)
  await expect(control).toHaveAttribute('aria-pressed', 'false')
  await scene.getByText(/^Chọn chân trong 3D/).click()
  await control.click()
  await expect(control).toHaveAttribute('aria-pressed', 'true')
  await expect(scene.locator(`.freestyle-assembly-pin[data-pin-key="${key}"]`)).toHaveCount(0)
  await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
  await expect(scene.locator(`.freestyle-assembly-pin[data-pin-key="${key}"]`)).toBeVisible()
  await scene.locator('button[data-pin-key="board:right-1"]').click()
  await scene.getByText(/^Chọn chân trong 3D/).click()
  await scene.getByRole('button', { name: 'Phóng to 3D', exact: true }).click()
  await canvas.scrollIntoViewIfNeeded()
  const front = await coordinates()
  expect(front.overCanvas).toBe(true)
  await page.mouse.click(Math.round(front.x), Math.round(front.y))
  await expect(control).toHaveAttribute('aria-pressed', 'true')
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
})

test('Pico 2 H keeps canvas access to a header anchor recessed in its source connector', async ({ page }) => {
  test.setTimeout(90000)
  await page.goto('/build/freestyle?board=raspberry-pi-pico-2-h')
  await captureScene(page)
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  const canvas = scene.locator('canvas')
  await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo')
  await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
  await canvas.scrollIntoViewIfNeeded()
  const hit = await page.evaluate(() => {
    const renderer = window.__focusScene
    const rect = renderer.canvas.getBoundingClientRect()
    const placement = renderer.plan.placements.find(part => part.type === 'board')
    for (const [key, point] of Object.entries(renderer.plan.pinPoints)) {
      if (!/^j0-\d+$/.test(key.slice(placement.partId.length + 1))) continue
      const p = point.map(mm => mm / 1000), screen = renderer.project(p)
      const x = rect.left + screen.x, y = rect.top + screen.y
      if (!screen.visible || document.elementFromPoint(x, y) !== renderer.canvas) continue
      if (!renderer.isPointVisible(p) &&
        renderer.pickSurface(x, y)?.hit?.nodeName === 'mtconn_jtp254dl36-220sb1n15') return { key, x, y }
    }
    return null
  })
  expect(hit).toBeTruthy()
  await page.mouse.click(hit.x, hit.y)
  await expect(scene.locator(`button[data-pin-key="${hit.key}"]`)).toHaveAttribute('aria-pressed', 'true')
  await expect(scene.locator(`.freestyle-assembly-pin[data-pin-key="${hit.key}"]`)).toBeVisible()
})

test('3D hover publishes the last point in a burst without polling every frame', async ({ page }) => {
  await page.goto('/build/freestyle?board=stm32-nucleo')
  await captureScene(page)
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  const canvas = scene.locator('canvas')
  await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo')
  await scene.getByText(/^Chọn chân trong 3D/).click()
  await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
  await canvas.scrollIntoViewIfNeeded()
  const raw = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  const runBurst = cancel => page.evaluate(async cancel => {
    const renderer = window.__focusScene
    const rect = renderer.canvas.getBoundingClientRect()
    const pins = ['cn7-13', 'cn7-15', 'cn7-17'].map(id => {
      const point = renderer.project(renderer.plan.pinPoints[`board:${id}`].map(value => value / 1000))
      const x = Math.round(rect.left + point.x), y = Math.round(rect.top + point.y)
      if (!point.visible || document.elementFromPoint(x, y) !== renderer.canvas) throw new Error(`No canvas point for ${id}`)
      return { x, y }
    })
    const move = ({ x, y }) => renderer.canvas.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, pointerType: 'mouse', clientX: x, clientY: y,
    }))
    const requestFrame = window.requestAnimationFrame
    const pick = renderer.pickSurface
    const pickSolder = renderer.pickSolderContact
    const ray = renderer.ray
    const firstInspection = Promise.withResolvers()
    const observations = []
    let frames = 0, burst = false, checkingSolder = false, solderRays = 0
    try {
      // Count only the inspection callback, excluding camera and other page work.
      window.requestAnimationFrame = function (callback) {
        if (burst && callback.toString().includes('hoverPointer.current')) frames++
        return requestFrame.call(this, callback)
      }
      renderer.pickSurface = function (x, y) {
        if (burst) observations.push({ x, y })
        else if (x === pins[0].x && y === pins[0].y) firstInspection.resolve()
        return pick.call(this, x, y)
      }
      renderer.pickSolderContact = function (...args) {
        checkingSolder = true
        try { return pickSolder.apply(this, args) }
        finally { checkingSolder = false }
      }
      renderer.ray = function (...args) {
        if (checkingSolder) solderRays++
        return ray.apply(this, args)
      }
      move(pins[0])
      await Promise.race([firstInspection.promise, new Promise((_, reject) => setTimeout(() => reject(new Error('First pin was not inspected')), 2000))])
      burst = true
      move(pins[1])
      move(pins[2])
      if (cancel) document.querySelector('button[data-pin-key="board:cn7-19"]').focus({ preventScroll: true })
      await new Promise(resolve => setTimeout(resolve, 250))
      return { frames, observations, finalPoint: pins[2], solderRays }
    } finally {
      window.requestAnimationFrame = requestFrame
      renderer.pickSurface = pick
      renderer.pickSolderContact = pickSolder
      renderer.ray = ray
    }
  }, cancel)
  const outcome = await runBurst(false)
  console.log(JSON.stringify(outcome))
  expect(outcome.observations).toEqual([outcome.finalPoint])
  await expect(scene.locator('.freestyle-inspection-info strong')).toContainText('CN7.17')
  expect(outcome.frames).toBe(1)
  expect(outcome.solderRays).toBe(0)

  const cancelled = await runBurst(true)
  expect(cancelled.observations).toEqual([])
  expect(cancelled.frames).toBe(0)
  expect(cancelled.solderRays).toBe(0)
  await expect(scene.locator('button[data-pin-key="board:cn7-19"]')).toBeFocused()
  await expect(scene.locator('.freestyle-inspection-info strong')).toContainText('CN7.19')
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
})

// The expand control is for desktop layouts; smaller ones already give the bench the whole pane.
for (const width of [1280, 1440]) test(`expanded 3D bench wraps Tab through its last collapsed section at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 820 })
  await page.goto('/build/freestyle?board=esp32-devkit')
  const bench = page.locator('.freestyle-bench')
  await bench.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  const cad = scene.locator('.freestyle-feature-list > summary')
  await expect(cad).toBeVisible()
  const draft = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))

  await bench.getByRole('button', { name: 'Mở rộng bàn', exact: true }).click()
  await expect(bench).toBeFocused()
  const first = bench.getByRole('combobox', { name: 'Mạch mẫu', exact: true })
  const last = scene.locator('summary').filter({ hasText: /^Nguồn hình học và/ })
  await page.keyboard.press('Shift+Tab')
  await expect(last).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(first).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(last).toBeFocused()

  await cad.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(scene.getByRole('searchbox', { name: 'Tìm linh kiện trên board' })).toBeFocused()
  await page.keyboard.press('Tab')
  const picker = scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D' })
  await expect(picker).toBeFocused()
  await picker.selectOption('board-passives')
  await expect(scene.locator('[data-board-feature-3d="board-passives"]')).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(bench.getByRole('button', { name: 'Mở rộng bàn', exact: true })).toBeFocused()
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(draft)
})

test('moving keyboard focus to a 3D pin clears the stationary canvas preview', async ({ page }) => {
  test.setTimeout(90000)
  await page.goto('/build/freestyle?board=esp32-devkit')
  await captureScene(page)
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  const canvas = scene.locator('canvas')
  await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo')
  await scene.getByText(/^Chọn chân trong 3D/).click()
  await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
  await canvas.scrollIntoViewIfNeeded()

  // The panel can still shift while the board model loads, so measure right before each hover.
  const measure = () => page.evaluate(() => {
    const renderer = window.__focusScene
    const box = renderer.canvas.getBoundingClientRect()
    const pin = renderer.plan.pinPoints['board:right-2'].map(mm => mm / 1000)
    const point = renderer.project(pin)
    return { x: box.left + point.x, y: box.top + point.y }
  })
  const preview = scene.locator('.freestyle-inspection-info strong')
  const option = key => scene.locator(`button[data-pin-key="board:${key}"]`)
  const hasPinDetails = async key => {
    const [, ...labels] = (await option(key).textContent()).split(' · ')
    for (const label of labels) await expect(preview).toContainText(label)
  }
  const original = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))

  await expect(async () => {
    const hover = await measure()
    await page.mouse.move(hover.x, hover.y)
    await expect(preview).toContainText('J2.2', { timeout: 2000 })
  }).toPass()
  await hasPinDetails('right-2')
  // Focus without scrolling the canvas out from under the stationary pointer.
  await option('right-3').evaluate(button => button.focus({ preventScroll: true }))
  await expect(option('right-3')).toBeFocused()
  await hasPinDetails('right-3')
  await expect(option('right-3')).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press('Enter')
  await expect(option('right-3')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Tab')
  await expect(option('right-4')).toBeFocused()
  await hasPinDetails('right-4')

  await canvas.scrollIntoViewIfNeeded()
  const again = await measure()
  await page.mouse.move(again.x + 1, again.y)
  await hasPinDetails('right-2')
  await expect(option('right-3')).toHaveAttribute('aria-pressed', 'true')
  await expect(option('right-4')).toHaveAttribute('aria-pressed', 'false')
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(original)
})

for (const width of [375, 1440]) {
  test(`3D keyboard component lookup takes over a stationary canvas preview at ${width}px`, async ({ page }) => {
    test.setTimeout(90000)
    await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 })
    await page.goto('/build/freestyle?board=esp32-devkit&part=resistor')
    await captureScene(page)
    const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    const canvas = scene.locator('canvas')
    await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo')
    await scene.locator('.freestyle-pin-list summary').filter({ hasText: 'Tra cứu linh kiện rời' }).click()
    await scene.locator('.freestyle-feature-list summary').click()
    await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
    await canvas.scrollIntoViewIfNeeded()
    const boardBody = await screenBody(page, 'U1')
    expect(boardBody?.hit).toBeTruthy()
    await page.mouse.move(boardBody.hit.x, boardBody.hit.y)
    const cad = scene.locator('[data-board-feature-3d]')
    await expect(cad).toHaveAttribute('data-board-feature-3d', 'wroom-module')
    const original = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
    const resistor = scene.getByRole('button', { name: /^Điện trở · / })
    await resistor.evaluate(button => button.focus({ preventScroll: true }))
    await expect(resistor).toBeFocused()
    await expect(scene.locator('[data-loose-part-info][data-inspection="preview"]')).toContainText('Điện trở')
    await expect(cad).toHaveCount(0)

    const pin = await page.evaluate(() => {
      const renderer = window.__focusScene
      const rect = renderer.canvas.getBoundingClientRect()
      const point = renderer.project(renderer.plan.pinPoints['board:right-2'].map(mm => mm / 1000))
      const x = rect.left + point.x, y = rect.top + point.y
      return document.elementFromPoint(x, y) === renderer.canvas ? { x, y } : null
    })
    expect(pin).toBeTruthy()
    await page.mouse.move(pin.x, pin.y)
    const pinPreview = scene.getByText('GND · J2.2', { exact: true })
    await expect(pinPreview).toBeVisible()
    const cadPicker = scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true })
    await cadPicker.evaluate(select => select.focus({ preventScroll: true }))
    await expect(cadPicker).toBeFocused()
    await expect(pinPreview).toHaveCount(0)
    await cadPicker.selectOption('wroom-module')
    await expect(cad).toHaveAttribute('data-board-feature-3d', 'wroom-module')
    await resistor.evaluate(button => button.focus({ preventScroll: true }))
    await expect(cad).toHaveAttribute('data-board-feature-3d', 'wroom-module')
    await expect(scene.locator('[data-loose-part-info][data-inspection="preview"]')).toContainText('Điện trở')
    expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(original)
  })
}

for (const hasTouch of [false, true]) {
  test.describe(hasTouch ? 'touch 3D pin picking' : 'mouse 3D pin picking', () => {
    test.use({ hasTouch, viewport: hasTouch ? { width: 375, height: 812 } : { width: 1440, height: 900 } })

    test('small movements during a pin tap leave the camera still', async ({ page }) => {
      await page.goto('/build/freestyle?board=esp32-devkit')
      await captureScene(page)
      const scene = page.getByRole('region', { name: 'Lắp mạch 3D' })
      const canvas = scene.locator('canvas')
      await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo')
      await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
      await canvas.scrollIntoViewIfNeeded()

      const key = 'board:right-2'
      const { x, y, overCanvas } = await page.evaluate(key => {
        const renderer = window.__focusScene
        const rect = renderer.canvas.getBoundingClientRect()
        const point = renderer.project(renderer.plan.pinPoints[key].map(mm => mm / 1000))
        const x = Math.round(rect.left + point.x), y = Math.round(rect.top + point.y)
        return { x, y, overCanvas: document.elementFromPoint(x, y) === renderer.canvas }
      }, key)
      expect(overCanvas).toBe(true)
      const camera = () => page.evaluate(() => {
        const { azimuth, elevation } = window.__focusScene
        return { azimuth, elevation }
      })
      const pin = scene.locator(`button[data-pin-key="${key}"]`)
      await expect(pin).toHaveAttribute('aria-pressed', 'false')
      const before = await camera()

      if (hasTouch) {
        const cdp = await page.context().newCDPSession(page)
        try {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 2, y: y + 1 }] })
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        } finally {
          await cdp.detach()
        }
      } else {
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(x + 2, y + 1)
        await page.mouse.up()
      }

      await expect(pin).toHaveAttribute('aria-pressed', 'true')
      expect(await camera()).toEqual(before)
    })
  })
}

test('a burst of small drag movements reaches the final camera angle with one frame', async ({ page }) => {
  test.setTimeout(90000)
  await page.goto('/build/freestyle?board=arduino-mega-2560-r3')
  await captureScene(page)
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  const canvas = scene.locator('canvas')
  await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo')
  await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
  await canvas.scrollIntoViewIfNeeded()
  const rect = await canvas.boundingBox()
  const x = Math.round(rect.x + rect.width * .4), y = Math.round(rect.y + rect.height * .4)
  await canvas.evaluate(element => {
    element.addEventListener('pointerdown', event => { element.dataset.testPointerId = String(event.pointerId) }, { once: true })
  })
  await page.mouse.move(x, y)
  await page.mouse.down()
  const outcome = await canvas.evaluate(async (element, { x, y }) => {
    const scene = window.__focusScene
    const startingAzimuth = scene.azimuth
    const render = scene.render.bind(scene)
    const frameDurations = []
    scene.render = () => {
      const start = performance.now()
      render()
      frameDurations.push(performance.now() - start)
    }
    const start = performance.now()
    const pointerId = Number(element.dataset.testPointerId)
    for (let dx = 1; dx <= 80; dx++) {
      element.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x + dx, clientY: y, pointerType: 'mouse', isPrimary: true, buttons: 1, pointerId }))
    }
    const eventMs = performance.now() - start
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    scene.render = render
    // A drag release must not enter hit testing, even if every event is small.
    const pickJ5Contact = scene.pickJ5Contact.bind(scene)
    window.__dragReleasePicks = 0
    scene.pickJ5Contact = (...args) => {
      window.__dragReleasePicks++
      return pickJ5Contact(...args)
    }
    return { azimuthChange: scene.azimuth - startingAzimuth, frames: frameDurations.length,
      renderMs: frameDurations.reduce((total, ms) => total + ms, 0), eventMs }
  }, { x, y })
  await page.mouse.up()
  console.log(JSON.stringify(outcome))
  expect(outcome.azimuthChange).toBeCloseTo(80 * .006, 8)
  expect(outcome.frames).toBe(1)
  expect(await page.evaluate(() => window.__dragReleasePicks)).toBe(0)
})

const row = (prefix, size, node = prefix.toUpperCase()) => Array.from({ length: size }, (_, index) => ({
  node, key: `board:${prefix}-${index + 1}`,
}))

for (const board of [
  { id: 'esp32-devkit', endpoints: [...row('left', 15, 'J3'), ...row('right', 15, 'J2')] },
  { id: 'esp32-s3-devkitc-1', endpoints: [...row('j1', 22), ...row('j3', 22)] },
  { id: 'stm32-blue-pill-f103', endpoints: [
    ...row('j1', 20), ...row('j2', 20),
    ...[...row('aux-j4', 6, 'J4'), ...row('aux-j5', 4, 'J5')].map(pin => ({ ...pin, lookupOnly: true })),
  ] },
  { id: 'raspberry-pi-pico-2-h', endpoints: [
    ...row('j0', 40, 'mtconn_jtp254dl36-220sb1n15'),
    ...['negative', 'centre', 'positive'].map(side => ({
      key: `board:aux-swd-x-${side}`, node: 'mtconn_wtb10-03-01-2',
    })),
  ] },
]) test(`every audited top-side header pad can be clicked on the 3D model of ${board.id}`, async ({ page }) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/build/freestyle?board=' + board.id)
  await captureScene(page)
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  const canvas = scene.locator('canvas')
  await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo')
  const { endpoints } = board
  const findHits = (endpoints) => page.evaluate(endpoints => {
    const renderer = window.__focusScene
    const rect = renderer.canvas.getBoundingClientRect()
    return endpoints.map(({ node, key, lookupOnly }) => {
      const point = renderer.plan.pinPoints[key].map(mm => mm / 1000)
      const screen = renderer.project(point)
      const x = rect.left + screen.x, y = rect.top + screen.y
      const surface = renderer.pickSurface(x, y)
      return { key, x, y, lookupOnly, correctSurface: surface?.hit?.nodeName === node, visible: screen.visible,
        onCanvas: document.elementFromPoint(x, y) === renderer.canvas }
    })
  }, endpoints)
  const saved = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  const remaining = new Set(endpoints.map(({ key }) => key))
  for (const [dx, dy] of [[0, 0], [150, -90], [-150, -90], [350, -110], [-350, -110]]) {
    await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
    await canvas.scrollIntoViewIfNeeded()
    if (dx || dy) {
      const box = await canvas.boundingBox()
      const x = box.x + box.width / 2, y = box.y + box.height / 2
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + dx, y + dy)
      await page.mouse.up()
    }
    for (const hit of await findHits(endpoints.filter(({ key }) => remaining.has(key)))) {
      if (!hit.visible || !hit.onCanvas || !hit.correctSurface) continue
      await page.mouse.click(hit.x, hit.y)
      await expect(scene.locator(`button[data-pin-key="${hit.key}"]`)).toHaveAttribute('aria-pressed', 'true')
      await expect(scene.locator(`.freestyle-assembly-pin[data-pin-key="${hit.key}"]`)).toBeVisible()
      if (hit.lookupOnly) {
        await expect(scene.locator('.freestyle-inspection-info')).toContainText('chỉ để tra cứu')
        await expect(scene.getByRole('button', { name: /^Nối dây tại/ })).toBeDisabled()
      }
      remaining.delete(hit.key)
    }
    if (!remaining.size) break
  }
  expect([...remaining], 'header positions still occluded from the tested angles').toEqual([])
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(saved)
})

test('all four Feather TFT CONN1 contacts can be selected from their documented underside', async ({ page }) => {
  test.setTimeout(90000)
  await page.goto('/build/freestyle?board=adafruit-feather-esp32-s3-tft-5483')
  await captureScene(page)
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  const canvas = scene.locator('canvas')
  await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo')
  await scene.getByRole('button', { name: 'Nhìn từ dưới', exact: true }).click()
  const zoom = scene.getByRole('button', { name: 'Phóng to 3D', exact: true })
  await zoom.click()
  await zoom.click()
  await canvas.scrollIntoViewIfNeeded()
  const hits = await page.evaluate(() => {
    const renderer = window.__focusScene
    const rect = renderer.canvas.getBoundingClientRect()
    const pinEntries = Object.entries(renderer.plan.pinPoints)
    const candidates = pinEntries.filter(([key]) => /:aux-conn1-[1-4]$/.test(key))
    return candidates.map(([key, mm]) => {
      const point = mm.map(value => value / 1000), screen = renderer.project(point)
      const x = rect.left + screen.x, y = rect.top + screen.y
      const onConnector = screen.visible && document.elementFromPoint(x, y) === renderer.canvas &&
        renderer.pickSurface(x, y)?.hit?.nodeName === 'CAD_PART_CONN1'
      return { key, x, y, onConnector }
    })
  })
  expect(hits.map(hit => hit.key).sort()).toEqual(row('aux-conn1', 4).map(item => item.key))
  for (const hit of hits) {
    expect(hit.onConnector, hit.key).toBe(true)
    await page.mouse.click(hit.x, hit.y)
    await expect(scene.locator(`button[data-pin-key="${hit.key}"]`)).toHaveAttribute('aria-pressed', 'true')
    await expect(scene.locator(`.freestyle-assembly-pin[data-pin-key="${hit.key}"]`)).toBeVisible()
  }
  await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
  await expect(scene.locator('.freestyle-assembly-pin[data-pin-key^="board:aux-conn1-"]')).toHaveCount(0)
})

test('Mega canvas selects the current physical pin after rotating, zooming and resizing', async ({ page }) => {
  test.setTimeout(90000)
  await page.goto('/build/freestyle?board=arduino-mega-2560-r3')
  await captureScene(page)
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  const canvas = scene.locator('canvas')
  await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo')
  const raw = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  const group = scene.locator('[aria-label="Tất cả chân trong 3D"]')
  expect(await group.locator('button[data-pin-key]').count()).toBeGreaterThan(70)
  await page.evaluate(() => {
    const s = window.__focusScene
    const project = s.projectPoints
    let lastGroup, lastResult
    window.__benchProjectionHits = 0
    s.projectPoints = function (points) {
      const result = project.call(this, points)
      if (points === lastGroup && result === lastResult) window.__benchProjectionHits++
      lastGroup = points
      lastResult = result
      return result
    }
  })
  let previous = ''
  for (const action of ['Nhìn từ trên', 'same view', 'Xoay phải 3D', 'Phóng to 3D', 'mobile']) {
    if (action === 'mobile') await page.setViewportSize({ width: 375, height: 812 })
    else if (action !== 'same view') await scene.getByRole('button', { name: action, exact: true }).click()
    await canvas.scrollIntoViewIfNeeded()
    await expect.poll(() => canvas.evaluate(node => {
      const { width, height } = node.getBoundingClientRect()
      const view = window.__focusScene
      return Math.abs(view.width - width) < .01 && Math.abs(view.height - height) < .01
    })).toBe(true)
    const candidate = await page.evaluate(previous => {
      const s = window.__focusScene
      const rect = s.canvas.getBoundingClientRect()
      const part = s.plan.placements.find(item => item.type === 'board')
      const prefix = part.partId + ':'
      const ids = new Set(Array.from(document.querySelectorAll('.freestyle-pin-list [data-pin-key]'), node => node.dataset.pinKey))
      const physical = Object.entries(s.plan.pinPoints).filter(([key]) => key.startsWith(prefix) && ids.has(key))
        .map(([key, point]) => ({ key, ...s.project(point.map(value => value / 1000)) }))
        .filter(point => point.visible)
      for (const point of physical) {
        const x = point.x + rect.left, y = point.y + rect.top
        if (point.key === previous || point.key.startsWith(prefix + 'aux-') || document.elementFromPoint(x, y) !== s.canvas) continue
        if (physical.some(other => other.key !== point.key && Math.hypot(other.x - point.x, other.y - point.y) <= 2.5)) continue
        return { key: point.key, x, y }
      }
      return null
    }, previous)
    expect(candidate, 'source position at ' + action).toBeTruthy()
    const previousReuse = await page.evaluate(() => window.__benchProjectionHits)
    await page.mouse.click(candidate.x, candidate.y)
    await expect(group.locator(`button[data-pin-key="${candidate.key}"]`)).toHaveAttribute('aria-pressed', 'true')
    if (action === 'same view') expect(await page.evaluate(() => window.__benchProjectionHits)).toBeGreaterThan(previousReuse)
    previous = candidate.key
  }
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
})

test.describe('loose terminals on the 3D model', () => {
test.use({ hasTouch: true })
for (const width of [375, 1440]) for (const fixture of [
  { type: 'led', pads: [['anode', 'Anode (+)'], ['cathode', 'Cathode (−)']] },
  { type: 'resistor', pads: [['a', 'Đầu 1'], ['b', 'Đầu 2']] },
]) test(`actual 3D surface can select the individual ${fixture.type} terminals at ${width}px`, async ({ page }) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 })
  await page.goto(`/build/freestyle?board=esp32-devkit&part=${fixture.type}`)
  const part = page.locator(`.breadboard-diagram-part-${fixture.type}`)
  await expect(part).toBeVisible({ timeout: 20000 })
  const id = await part.getAttribute('data-diagram-part')
  const raw = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  await captureScene(page)
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  const canvas = scene.locator('canvas')
  await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo', { timeout: 20000 })
  await scene.getByRole('button', { name: 'Nhìn từ dưới', exact: true }).click()
  await canvas.scrollIntoViewIfNeeded()
  const pinInfo = scene.getByRole('status', { name: 'Thông tin chân linh kiện rời', exact: true })
  const bodyInfo = scene.locator(`[data-loose-part-info="${id}"][data-inspection="preview"]`)
  const pinButton = pinId => scene.locator(`button[data-pin-key="${id}:${pinId}"]`)
  const pinMarker = pinId => scene.locator(`.freestyle-assembly-pin[data-pin-key="${id}:${pinId}"]`)
  const select = width === 375 ? page.touchscreen.tap.bind(page.touchscreen) : page.mouse.click.bind(page.mouse)
  const covered = await page.evaluate(key => {
    const renderer = window.__focusScene
    const rect = renderer.canvas.getBoundingClientRect()
    const projected = renderer.project(renderer.plan.pinPoints[key].map(mm => mm / 1000))
    const x = Math.round(rect.left + projected.x), y = Math.round(rect.top + projected.y)
    return { x, y, coveringPart: renderer.pickSurface(x, y)?.hit?.partId }
  }, `${id}:${fixture.pads[0][0]}`)
  expect(covered.coveringPart).toBe('bb1')
  await select(covered.x, covered.y)
  await expect(pinButton(fixture.pads[0][0])).toHaveAttribute('aria-pressed', 'false')
  await expect(pinInfo).toHaveCount(0)
  await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
  await canvas.scrollIntoViewIfNeeded()
  const findVisibleTerminal = pinId => page.evaluate(({ id, pinId }) => {
    const renderer = window.__focusScene
    const rect = renderer.canvas.getBoundingClientRect()
    const anchor = renderer.plan.pinPoints[`${id}:${pinId}`]
    const projected = renderer.project(anchor.map(mm => mm / 1000))
    const center = { x: Math.round(rect.left + projected.x), y: Math.round(rect.top + projected.y) }
    for (const dy of [0, -1, 1, -2, 2, -3, 3]) for (const dx of [0, -1, 1, -2, 2, -3, 3]) {
      const x = center.x + dx, y = center.y + dy
      if (document.elementFromPoint(x, y) !== renderer.canvas) continue
      const pick = renderer.pickSurface(x, y)
      if (pick?.hit?.partId !== id || !pick.hit.pointMm) continue
      const distance = Math.hypot(...anchor.map((mm, axis) => mm - pick.hit.pointMm[axis]))
      if (distance < .6) return { x, y, distance }
    }
    return null
  }, { id, pinId })
  const exposeTerminal = async pinId => {
    for (const dx of [undefined, 0, 155, -155, 310, -310]) {
      if (dx === undefined) {
        const hit = await findVisibleTerminal(pinId)
        if (hit) return hit
        continue
      }
      await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
      await scene.getByRole('button', { name: 'Phóng to 3D', exact: true }).click()
      await canvas.scrollIntoViewIfNeeded()
      const area = await canvas.boundingBox()
      const x = area.x + area.width / 2, y = area.y + area.height * .65
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + dx, y - 170)
      await page.mouse.up()
      const hit = await findVisibleTerminal(pinId)
      if (hit) return hit
    }
  }
  for (const [pinId, label] of fixture.pads) {
    await expect(pinButton(pinId)).toHaveAttribute('aria-pressed', 'false')
    const hit = await exposeTerminal(pinId)
    expect(hit, `${pinId}: exposed source surface close to the registered anchor`).toBeTruthy()
    if (width === 1440) {
      await page.mouse.move(hit.x, hit.y)
      await expect(pinInfo).toContainText(label)
      await expect(bodyInfo).toHaveCount(0)
    }
    await select(hit.x, hit.y)
    await expect(pinButton(pinId)).toHaveAttribute('aria-pressed', 'true')
    await expect(pinInfo).toContainText(label)
    await expect(pinMarker(pinId)).toBeVisible()
  }
  const [lastPinId, lastLabel] = fixture.pads.at(-1)
  await scene.getByRole('button', { name: 'Nhìn từ dưới', exact: true }).click()
  await expect(pinMarker(lastPinId)).toHaveCount(0)
  await expect(pinButton(lastPinId)).toHaveAttribute('aria-pressed', 'true')
  await expect(pinInfo).toContainText(lastLabel)
  expect(await exposeTerminal(lastPinId)).toBeTruthy()
  await expect(pinMarker(lastPinId)).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
  if (width === 1440 && fixture.type === 'led') {
    await scene.getByRole('button', { name: `Nối dây tại LED · ${id} · Cathode (−)`, exact: true }).click()
    await page.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).click()
    await page.locator('[data-diagram-endpoint="board:right-2"]').click()
    const wires = () => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1')).doc.wires)
    const expected = [{ from: { kind: 'pin', partId: id, pinId: 'cathode' }, to: { kind: 'pin', partId: 'board', pinId: 'right-2' } }]
    await expect.poll(wires).toMatchObject(expected)
    await page.goto('/build/freestyle?resume=1')
    await expect(page.locator(`[data-diagram-endpoint="${id}:cathode"]`)).toBeVisible({ timeout: 20_000 })
    expect(await wires()).toMatchObject(expected)
  }
})
})

test('a 3D pad selects its own contact when two source anchors are within the picking radius', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('/build/freestyle')
  const partId = await page.evaluate(async () => {
    const { blankFreestyleWorkspace, placePart } = await import('/src/lib/freestyle/freestyleCircuit.ts')
    const workspace = blankFreestyleWorkspace()
    const placed = placePart(workspace.doc, 'tpa2012d2-r5')
    if (!placed.partId) throw Error(placed.error ?? 'Cannot add TPA2012D2')
    localStorage.setItem('machmo-freestyle-v1', JSON.stringify({ ...workspace, doc: placed.doc }))
    return placed.partId
  })
  await page.goto('/build/freestyle?resume=1')
  await captureScene(page)
  const view = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  await expect(view.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo')
  await view.getByRole('button', { name: 'Nhìn từ dưới', exact: true }).click()
  await view.locator('canvas').scrollIntoViewIfNeeded()
  const point = await page.evaluate(id => {
    const scene = window.__focusScene
    const instance = scene.instances.find(item => item.placement.partId === id)
    const contact = instance.asset.nodes.find(item => item.nodeName === 'Contact 1')
    const { min, max } = contact
    const matrix = instance.model
    const canvas = scene.canvas.getBoundingClientRect()
    scene.focusFeature(id, instance.asset.nodes.map(node => node.nodeName))
    for (const a of [.5, .35, .65, .18, .82]) for (const b of [.5, .35, .65, .18, .82]) {
      const x = min[0] + (max[0] - min[0]) * a, y = min[1], z = min[2] + (max[2] - min[2]) * b
      const projected = scene.project([matrix[0]*x+matrix[4]*y+matrix[8]*z+matrix[12],
        matrix[1]*x+matrix[5]*y+matrix[9]*z+matrix[13], matrix[2]*x+matrix[6]*y+matrix[10]*z+matrix[14]])
      const client = { x: Math.round(canvas.left + projected.x), y: Math.round(canvas.top + projected.y) }
      if (document.elementFromPoint(client.x, client.y) !== scene.canvas) continue
      const pick = scene.pickSurface(client.x, client.y)?.hit
      if (pick?.partId !== id || pick.nodeName !== 'Contact 1') continue
      const nearby = Object.entries(scene.plan.pinPoints).filter(([key, anchor]) => key.startsWith(id + ':') &&
        Math.hypot(...anchor.map((value, axis) => value - pick.pointMm[axis])) <= .65)
      if (nearby.length > 1) return client
    }
  }, partId)
  expect(point, 'the ray hits physical pad 1 where the previous distance test saw multiple pins').toBeTruthy()
  await page.mouse.move(point.x, point.y)
  await expect(view.getByRole('status', { name: 'Thông tin chân linh kiện rời' })).toContainText('Chân 1 ·')
  await page.mouse.click(point.x, point.y)
  const key = `${partId}:g1`
  await expect(view.locator(`button[data-pin-key="${key}"]`)).toHaveAttribute('aria-pressed', 'true')
  await expect(view.locator(`.freestyle-assembly-pin[data-pin-key="${key}"]`)).toBeVisible()
})

async function seedLooseFocusBench(page) {
  await page.goto('/build/freestyle')
  return page.evaluate(async () => {
    const { blankFreestyleWorkspace, placePart, workspaceWithFreestyleBoard } = await import('/src/lib/freestyle/freestyleCircuit.ts')
    const workspace = workspaceWithFreestyleBoard(blankFreestyleWorkspace(), 'esp32-devkit')
    const device = placePart(workspace.doc, 'tpa2012d2-r5')
    const source = placePart(device.doc, 'r5-sine')
    if (!device.partId || !source.partId) throw Error(device.error ?? source.error ?? 'Cannot add loose-part fixtures')
    const raw = JSON.stringify({ ...workspace, doc: source.doc })
    localStorage.setItem('machmo-freestyle-v1', raw)
    return { raw, deviceId: device.partId, sourceId: source.partId }
  })
}

test.describe('3D close-up of a loose part', () => {
  test.use({ hasTouch: true })

  for (const width of [375, 1440]) test(`the loose focus control exposes a real pad and preserves the chosen side at ${width}px`, async ({ page }) => {
    test.setTimeout(90_000)
    await page.setViewportSize({ width, height: 950 })
    const bench = await seedLooseFocusBench(page)
    await page.goto('/build/freestyle?resume=1')
    await captureScene(page)
    const view = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    await expect(view.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo')
    await view.getByText(/^Tra cứu linh kiện rời/).click()
    const parts = view.getByRole('group', { name: 'Linh kiện rời trong 3D' })
    const choosePart = id => parts.getByRole('button').filter({ hasText: ` · ${id}` })
    if (width === 375) await choosePart(bench.deviceId).tap()
    else await choosePart(bench.deviceId).press('Enter')
    await view.getByRole('button', { name: 'Nhìn từ dưới', exact: true }).click()
    const canvas = view.locator('canvas')
    await canvas.scrollIntoViewIfNeeded()
    const before = await screenBody(page, 'Contact 1', bench.deviceId)
    expect(before).toBeTruthy()
    const closer = view.getByRole('button', { name: 'Phóng gần linh kiện rời', exact: true })
    await expect(closer).toBeEnabled({ timeout: 3500 })
    if (width === 375) await closer.tap()
    else await closer.press('Enter')
    const after = await screenBody(page, 'Contact 1', bench.deviceId)
    expect(after.camera.elevation).toBe(before.camera.elevation)
    expect(after.camera.azimuth).toBe(before.camera.azimuth)
    expect(after.width).toBeGreaterThan(before.width * 3)
    expect(after.placement.positionMm).toEqual(before.placement.positionMm)
    expect(after.hit, 'the actual contact is large enough to hit in the viewport').toBeTruthy()
    if (width === 375) await page.touchscreen.tap(after.hit.x, after.hit.y)
    else {
      await page.mouse.move(after.hit.x, after.hit.y)
      await expect(view.getByRole('status', { name: 'Thông tin chân linh kiện rời' })).toContainText('Chân 1 ·')
      await page.mouse.click(after.hit.x, after.hit.y)
    }
    await expect(view.locator(`button[data-pin-key="${bench.deviceId}:g1"]`)).toHaveAttribute('aria-pressed', 'true')
    await view.getByRole('button', { name: 'Vừa mạch', exact: true }).click()
    const reset = await screenBody(page, 'Contact 1', bench.deviceId)
    expect(reset.camera.distance).toBeGreaterThan(after.camera.distance)
    await choosePart(bench.sourceId).click()
    await expect(choosePart(bench.sourceId)).toHaveAttribute('aria-pressed', 'true')
    await expect(closer).toBeDisabled()
    expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(bench.raw)
  })

  test('the loose focus control stays disabled for missing source geometry and recovers after retry', async ({ page }) => {
    test.setTimeout(90_000)
    const bench = await seedLooseFocusBench(page)
    let unavailable = true
    await page.route('**/tpa2012d2R5.glb*', route => unavailable ? route.fulfill({ status: 503 }) : route.continue())
    await page.goto('/build/freestyle?resume=1')
    await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
    const view = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    await expect(view.locator('.freestyle-assembly-meta')).toContainText('Một model chưa tải được')
    await view.getByText(/^Tra cứu linh kiện rời/).click()
    await view.getByRole('group', { name: 'Linh kiện rời trong 3D' }).getByRole('button').filter({ hasText: ` · ${bench.deviceId}` }).click()
    const closer = view.getByRole('button', { name: 'Phóng gần linh kiện rời', exact: true })
    await expect(closer).toBeDisabled()
    await view.getByRole('button', { name: 'Xem chi tiết linh kiện đã chọn' }).click()
    await expect(view.locator('.circuit-part-popup')).toContainText('TPA2012D2RTJR')
    unavailable = false
    await view.getByRole('button', { name: 'Thử tải lại mô hình' }).click()
    await expect(closer).toBeEnabled()
    expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(bench.raw)
  })
})

test.describe('jumper visibility', () => {
test.use({ hasTouch: true })
for (const width of [375, 1440]) test(`foreground jumper blocks the physical pointer hit on a loose part at ${width}px`, async ({ page }, info) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 })
  await page.goto('/build/freestyle')
  const fixture = await page.evaluate(async () => {
    const f = await import('/src/lib/freestyle/freestyleCircuit.ts')
    const workspace = f.workspaceWithFreestyleBoard(f.blankFreestyleWorkspace(), 'esp32-devkit')
    const base = { ...workspace.doc, breadboards: f.createEmptyFreestyleDoc().breadboards }
    const placed = f.placePart(base, 'resistor', { col: 8, row: 2 })
    if (!placed.partId) throw Error(placed.error ?? 'Missing resistor fixture')
    const doc = f.addFreestyleWire(placed.doc, { kind: 'hole', holeId: 'bb1:4c' }, { kind: 'hole', holeId: 'bb1:15c' })
    const raw = JSON.stringify({ ...workspace, doc })
    if (doc.wires.length !== 1 || !f.parseFreestyleWorkspace(raw)) throw Error('Invalid wire fixture')
    localStorage.setItem('machmo-freestyle-v1', raw)
    return { partId: placed.partId, wireId: doc.wires[0].id, raw }
  })
  await page.goto('/build/freestyle?resume=1')
  await captureScene(page)
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo')
  await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
  const canvas = scene.locator('canvas')
  await canvas.scrollIntoViewIfNeeded()
  const points = await page.evaluate(async partId => {
    const { rayTriangle } = await import('/src/components/board/sceneMath.ts')
    const s = window.__focusScene
    const rect = s.canvas.getBoundingClientRect()
    const tube = s.wireMeshes[0]
    const vertex = index => Array.from(tube.positions.slice(index * 3, index * 3 + 3))
    const triangles = []
    for (let i = 0; i < tube.indices.length; i += 3) {
      triangles.push([vertex(tube.indices[i]), vertex(tube.indices[i + 1]), vertex(tube.indices[i + 2])])
    }
    const classify = point => {
      const hit = s.pick(point.x, point.y)
      if (hit?.partId !== partId) return undefined
      const { origin, direction } = s.ray(point.x, point.y)
      const partDistance = Math.hypot(...hit.pointMm.map((mm, axis) => mm / 1000 - origin[axis]))
      return triangles.some(vertices => {
        const distance = rayTriangle(origin, direction, ...vertices)
        return distance !== null && distance < partDistance - .0001
      }) ? 'covered' : 'clear'
    }
    const clientPoint = projected => ({ x: projected.x + rect.left, y: projected.y + rect.top })
    const covered = triangles.map(vertices => clientPoint(s.project(vertices[0].map((_, axis) =>
      (vertices[0][axis] + vertices[1][axis] + vertices[2][axis]) / 3)))).find(point => classify(point) === 'covered')
    const top = s.partTop(partId)
    const center = clientPoint(s.project(top))
    let clear
    for (const dx of [0, -2, 2, -4, 4, -6, 6, -9, 9]) {
      for (const dy of [0, -2, 2, -4, 4, -6, 6, -9, 9]) {
        const point = { x: center.x + dx, y: center.y + dy }
        if (classify(point) === 'clear') { clear = point; break }
      }
      if (clear) break
    }
    return { covered, clear }
  }, fixture.partId)
  expect(points.covered, 'an actual jumper triangle lies in front of this resistor').toBeTruthy()
  expect(points.clear, 'the same resistor has an exposed patch').toBeTruthy()
  const preview = scene.locator(`[data-loose-part-info="${fixture.partId}"][data-inspection="preview"]`)
  const selected = scene.locator(`[data-loose-part-info="${fixture.partId}"][data-inspection="selected"]`)
  await page.mouse.move(points.clear.x, points.clear.y)
  await expect(preview).toContainText('Điện trở')
  await page.mouse.move(points.covered.x, points.covered.y)
  await expect(preview).toHaveCount(0)
  const select = width === 375 ? page.touchscreen.tap.bind(page.touchscreen) : page.mouse.click.bind(page.mouse)
  await select(points.covered.x, points.covered.y)
  await expect(selected).toHaveCount(0)
  const wireDetails = scene.getByRole('region', { name: 'Dây đang chọn' })
  await expect(wireDetails).toContainText(fixture.wireId)
  await expect(wireDetails).toContainText('4c')
  await expect(wireDetails).toContainText('15c')
  await expect.poll(() => page.evaluate(id => window.__focusScene.wireStyles.get(id)?.selected, fixture.wireId)).toBe(true)
  await select(points.clear.x, points.clear.y)
  await expect(selected).toContainText('Điện trở')
  await expect(wireDetails).toHaveCount(0)
  await canvas.screenshot({ path: info.outputPath('jumper-over-resistor.png') })
  await scene.getByText('Danh sách dây 3D', { exact: true }).click()
  const wireButton = scene.getByRole('button', { name: new RegExp(`${fixture.wireId}.*4c.*15c`) })
  await wireButton.press('Enter')
  await expect(wireButton).toHaveAttribute('aria-pressed', 'true')
  await expect(wireDetails).toContainText(fixture.wireId)
  await page.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).click()
  await expect(page.locator(`[data-diagram-wire="${fixture.wireId}"]`)).toHaveClass(/is-selected/)
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(fixture.raw)

  await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  await expect(wireDetails).toContainText(fixture.wireId)
  const savedWires = () => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1')).doc.wires)
  const [originalWire] = JSON.parse(fixture.raw).doc.wires
  const role3D = wireDetails.getByRole('combobox', { name: 'Đổi loại dây' })
  await role3D.selectOption('ground')
  await expect.poll(savedWires).toEqual([{ ...originalWire, role: 'ground' }])
  await expect.poll(() => page.evaluate(id => window.__focusScene.wireStyles.get(id).color, fixture.wireId)).toEqual([38 / 255, 51 / 255, 58 / 255])
  await page.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).click()
  const diagramWire = page.locator(`[data-diagram-wire="${fixture.wireId}"]`)
  await expect(diagramWire).toHaveAttribute('data-wire-role', 'ground')
  await expect(diagramWire.locator('.diagram-wire-color')).toHaveCSS('stroke', 'rgb(38, 51, 58)')
  const role2D = page.getByRole('combobox', { name: 'Đổi loại dây' })
  await expect(role2D).toHaveValue('ground')
  await role2D.selectOption('power')
  await expect.poll(savedWires).toEqual([{ ...originalWire, role: 'power' }])
  await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  await expect(role3D).toHaveValue('power')
  await expect.poll(() => page.evaluate(id => window.__focusScene.wireStyles.get(id).color, fixture.wireId)).toEqual([217 / 255, 75 / 255, 61 / 255])
  // In 3D the wire undo sits in the "Mạch & tệp" menu, which closes after each action.
  const undoWire = async () => {
    await page.locator('.freestyle-extra-trigger').evaluateAll(menus => menus.forEach(menu => { menu.open = true }))
    await page.locator('.freestyle-extra-trigger').getByRole('button', { name: 'Hoàn tác dây', exact: true }).click()
  }
  await undoWire()
  await expect.poll(savedWires).toEqual([{ ...originalWire, role: 'ground' }])
  await undoWire()
  await expect.poll(savedWires).toEqual([originalWire])
  await scene.getByText('Danh sách dây 3D', { exact: true }).click()
  await wireButton.press('Enter')
  const chooseHole = async label => {
    await scene.getByRole('searchbox', { name: 'Tìm chân 3D' }).fill(label)
    await scene.getByRole('button', { name: `Lỗ ${label}`, exact: true }).click()
  }
  await scene.getByText(/^Chọn chân trong 3D \(/).click()
  const changeEnd = wireDetails.getByRole('button', { name: 'Đổi điểm kết thúc', exact: true })
  await changeEnd.click()
  await chooseHole('4c')
  await scene.getByRole('button', { name: 'Chuyển đầu dây tới Lỗ 4c', exact: true }).click()
  await expect(changeEnd).toHaveAttribute('aria-pressed', 'true')
  expect(await savedWires()).toEqual([originalWire])
  await scene.getByRole('button', { name: 'Hủy đổi đầu dây', exact: true }).press('Escape')
  await expect(changeEnd).toHaveAttribute('aria-pressed', 'false')
  await changeEnd.click()
  await chooseHole('16c')
  await scene.getByRole('button', { name: 'Chuyển đầu dây tới Lỗ 16c', exact: true }).click()
  const editedWire = { ...originalWire, to: { kind: 'hole', holeId: 'bb1:16c' } }
  await expect.poll(savedWires).toEqual([editedWire])
  await expect(wireDetails).toContainText('16c')
  await expect(changeEnd).toHaveAttribute('aria-pressed', 'false')
  await page.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).click()
  await expect(page.locator(`[data-diagram-wire="${fixture.wireId}"]`)).toHaveClass(/is-selected/)
  await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  await wireDetails.getByRole('button', { name: `Xóa dây ${fixture.wireId}` }).click()
  await expect(wireDetails).toHaveCount(0)
  await expect.poll(savedWires).toEqual([])
  await page.getByText('Mạch & tệp', { exact: true }).click()
  await page.getByRole('button', { name: 'Hoàn tác dây', exact: true }).click()
  await expect.poll(savedWires).toEqual([editedWire])
  await page.getByText('Mạch & tệp', { exact: true }).click()
  await page.getByRole('button', { name: 'Hoàn tác dây', exact: true }).click()
  await expect.poll(savedWires).toEqual([originalWire])
})
})
for(const width of [375,1440])for(const scenario of [{board:'seeed-xiao-esp32c3',feature:'cad-q1',node:'REFERENCE_R12_Q1',side:'Nhìn từ trên',seated:true},{board:'arduino-nano-classic',feature:'component-C2',node:'REFERENCE_R9_C2',side:'Nhìn từ dưới',seated:false}])test('bench focus '+scenario.feature+' seated='+scenario.seated+' at '+width,async({page},info)=>{
 test.setTimeout(120000);await page.setViewportSize({width,height:900});await page.goto('/build/freestyle')
 const raw=await page.evaluate(async scenario=>{const f=await import('/src/lib/freestyle/freestyleCircuit.ts');let state=f.workspaceWithFreestyleBoard(f.blankFreestyleWorkspace(),scenario.board);if(scenario.seated){state={...state,doc:f.withFreestyleBreadboard(state.doc,'adafruit-239-r2c-1')};const result=f.changeC49BoardSeat(state,8);if(result.error)throw Error(result.error);state={...state,...result}}
  const raw=JSON.stringify(state,null,2);if(!f.parseFreestyleWorkspace(raw))throw Error('Invalid focus fixture');localStorage.setItem('machmo-freestyle-v1',raw);return raw
 },scenario)
 await page.goto('/build/freestyle?resume=1');await captureScene(page)
 const scene=page.getByRole('region',{name:'Lắp mạch 3D'}),canvas=scene.locator('canvas');await expect(canvas).toBeVisible({timeout:25000});await expect(scene.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model',{timeout:30000})
 await scene.locator('.freestyle-feature-list summary').click();const select=scene.getByRole('combobox',{name:'Chọn linh kiện hoặc nhóm CAD3D',exact:true});await select.selectOption(scenario.feature);await scene.getByRole('button',{name:scenario.side,exact:true}).click();await scene.getByRole('button',{name:'Xoay phải 3D',exact:true}).click();await canvas.scrollIntoViewIfNeeded();const before=await screenBody(page,scenario.node)
 await scene.getByRole('button',{name:'Phóng gần linh kiện',exact:true}).click();await canvas.scrollIntoViewIfNeeded();const after=await screenBody(page,scenario.node)
 expect(after.camera.azimuth).toBe(before.camera.azimuth);expect(after.camera.elevation).toBe(before.camera.elevation);expect(after.camera.distance).toBeLessThan(before.camera.distance);expect(Math.max(after.width,after.height)).toBeGreaterThan(50);expect(after.placement).toEqual(before.placement);if(scenario.seated)expect(after.placement.mount).toBe('breadboard')
 expect(after.hit,'nearest actual focused component body').toBeTruthy();await page.mouse.move(after.hit.x,after.hit.y);await expect(scene.locator('[data-board-feature-3d]')).toHaveAttribute('data-board-feature-3d',scenario.feature);await page.mouse.click(after.hit.x,after.hit.y);await expect(select).toHaveValue(scenario.feature);await canvas.screenshot({path:info.outputPath('focus-'+scenario.feature+'-'+width+'.png')})
 await page.mouse.move(0,0);await scene.getByRole('button',{name:'Vừa mạch',exact:true}).click();const reset=await screenBody(page,scenario.node),home=await page.evaluate(()=>({target:window.__focusScene.homeTarget,distance:window.__focusScene.fitDistance}));expect(reset.camera.target).toEqual(home.target);expect(reset.camera.distance).toBe(home.distance);expect(reset.camera.distance).toBeGreaterThan(after.camera.distance)
 await scene.getByRole('button',{name:scenario.seated?'Nhìn từ dưới':'Nhìn từ trên',exact:true}).click();const oppositeBefore=await screenBody(page,scenario.node);await scene.getByRole('button',{name:'Phóng gần linh kiện',exact:true}).click();await canvas.scrollIntoViewIfNeeded();const opposite=await screenBody(page,scenario.node);expect(opposite.camera.elevation).toBe(oppositeBefore.camera.elevation);expect(opposite.hit,'focus must not reveal the component through opposite PCB/breadboard').toBeNull();await scene.getByRole('button',{name:'Vừa mạch',exact:true}).click()
 if(scenario.seated){await select.selectOption('cad-x4');const button=scene.getByRole('button',{name:'Phóng gần linh kiện',exact:true});await expect(button).toBeEnabled();await expect(scene.locator('[data-board-feature-3d]')).toContainText('X4')}
 expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
 await page.goto('/build/freestyle?resume=1');expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
})

for(const width of [375,1440])for(const scenario of [{board:'arduino-nano-classic',feature:'component-C2',node:'REFERENCE_R9_C2',elevation:.08,seated:false},{board:'seeed-xiao-esp32c3',feature:'cad-q1',node:'REFERENCE_R12_Q1',elevation:-.08,seated:true}])test('shallow focus keeps source occlusion '+scenario.feature+' at '+width,async({page},info)=>{
 test.setTimeout(120000);await page.setViewportSize({width,height:900});await page.goto('/build/freestyle')
 const raw=await page.evaluate(async scenario=>{
  const f=await import('/src/lib/freestyle/freestyleCircuit.ts');let state=f.workspaceWithFreestyleBoard(f.blankFreestyleWorkspace(),scenario.board)
  if(scenario.seated){state={...state,doc:f.withFreestyleBreadboard(state.doc,'adafruit-239-r2c-1')};const result=f.changeC49BoardSeat(state,8);if(result.error)throw Error(result.error);state={...state,...result}}
  const raw=JSON.stringify(state,null,2);if(!f.parseFreestyleWorkspace(raw))throw Error('Invalid existing focus fixture');localStorage.setItem('machmo-freestyle-v1',raw);return raw
 },scenario)
 await page.goto('/build/freestyle?resume=1');await captureScene(page)
 const scene=page.getByRole('region',{name:'Lắp mạch 3D'}),canvas=scene.locator('canvas')
 await expect(scene.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model',{timeout:30000})
 await scene.locator('.freestyle-feature-list summary').click();await scene.getByRole('combobox',{name:'Chọn linh kiện hoặc nhóm CAD3D',exact:true}).selectOption(scenario.feature)
 await canvas.scrollIntoViewIfNeeded();await page.evaluate(e=>{const s=window.__focusScene;s.setPreset(e>0?'top':'bottom');s.rotate(.55,e-s.elevation)},scenario.elevation)
 const before=await screenBody(page,scenario.node);expect(before.hit,'opposite-side body is initially hidden').toBeNull()
 await scene.getByRole('button',{name:'Phóng gần linh kiện',exact:true}).click();await canvas.scrollIntoViewIfNeeded();const after=await screenBody(page,scenario.node)
 expect(after.camera.elevation).toBe(before.camera.elevation);expect(after.camera.azimuth).toBe(before.camera.azimuth);expect(after.hit,'focus must preserve the physical occluder').toBeNull();expect(after.placement).toEqual(before.placement)
 for(let i=0;i<15;i++)await scene.getByRole('button',{name:'Phóng to 3D',exact:true}).click()
 const zoomed=await screenBody(page,scenario.node);expect(zoomed.hit,'close zoom must respect the same surface clearance').toBeNull()
 expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
 await canvas.screenshot({path:info.outputPath('shallow-focus-'+width+'.png')})
 await scene.getByRole('button',{name:'Vừa mạch',exact:true}).click();const reset=await screenBody(page,scenario.node);expect(reset.camera.target).toEqual(before.camera.target)
})

test('changing the 3D camera clears a stale component hover and preserves the selected item', async ({ page }) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/build/freestyle?board=seeed-xiao-esp32c3')
  await captureScene(page)
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  const canvas = scene.locator('canvas')
  await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo', { timeout: 30000 })
  await scene.locator('.freestyle-feature-list summary').click()
  const picker = scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true })
  await picker.selectOption('cad-usb0')
  const readout = scene.locator('[data-board-feature-3d]')
  const selectedActions = scene.locator('[data-selected-feature-actions]')
  const top = scene.getByRole('button', { name: 'Nhìn từ trên', exact: true })
  const bottom = scene.getByRole('button', { name: 'Nhìn từ dưới', exact: true })
  const saved = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))

  await top.press('Enter')
  await canvas.scrollIntoViewIfNeeded()
  const q1 = await screenBody(page, 'REFERENCE_R12_Q1')
  expect(q1.hit, 'the actual Q1 body is visible from above').toBeTruthy()
  await page.mouse.move(q1.hit.x, q1.hit.y)
  await expect(readout).toHaveAttribute('data-board-feature-3d', 'cad-q1')
  await expect(selectedActions).toHaveAttribute('data-selected-feature-actions', 'cad-usb0')

  await bottom.press('Enter')
  await canvas.scrollIntoViewIfNeeded()
  const hidden = await screenBody(page, 'REFERENCE_R12_Q1')
  expect(hidden.camera.elevation).toBeLessThan(0)
  expect(hidden.hit, 'PCB covers the source Q1 body from below').toBeNull()
  await expect(readout).toHaveAttribute('data-board-feature-3d', 'cad-usb0', { timeout: 3500 })
  await expect(selectedActions).toHaveAttribute('data-selected-feature-actions', 'cad-usb0')
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(saved)
})

for (const width of [375, 1440]) test(`leaving the 3D canvas clears the component preview at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1000 })
  await page.goto('/build/freestyle?board=seeed-xiao-esp32c3')
  await captureScene(page)
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  const canvas = scene.locator('canvas')
  const meta = scene.locator('.freestyle-assembly-meta')
  await expect(meta).toContainText('Hình tham khảo', { timeout: 30000 })
  await scene.locator('.freestyle-feature-list summary').click()
  const picker = scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true })
  await picker.selectOption('cad-usb0')
  await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
  await canvas.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }))
  const q1 = await screenBody(page, 'REFERENCE_R12_Q1')
  expect(q1?.hit, 'Q1 has a visible source surface').toBeTruthy()
  const saved = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  const preview = scene.locator('[data-board-feature-3d]')
  await page.mouse.move(q1.hit.x, q1.hit.y)
  await expect(preview).toHaveAttribute('data-board-feature-3d', 'cad-q1')
  await meta.hover()
  await expect(preview).toHaveAttribute('data-board-feature-3d', 'cad-usb0', { timeout: 3500 })
  await expect(picker).toHaveValue('cad-usb0')
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(saved)
})

test('3D board parts are selected only with the primary mouse button', async ({ page }) => {
  await page.goto('/build/freestyle?board=seeed-xiao-esp32c3')
  await captureScene(page)
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  const canvas = scene.locator('canvas')
  await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo')
  await scene.locator('.freestyle-feature-list summary').click()
  const picker = scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true })
  const actions = scene.locator('[data-selected-feature-actions]')
  await picker.selectOption('cad-usb0')
  await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
  await canvas.scrollIntoViewIfNeeded()
  const q1 = await screenBody(page, 'REFERENCE_R12_Q1')
  expect(q1.hit, 'Q1 has a visible source surface').toBeTruthy()
  const saved = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  await canvas.evaluate(node => {
    node.addEventListener('contextmenu', event => event.preventDefault())
    // Chrome autoscroll would consume the next primary click after the middle-button check.
    node.addEventListener('mousedown', event => { if (event.button === 1) event.preventDefault() })
  })

  await page.mouse.click(q1.hit.x, q1.hit.y, { button: 'right' })
  await expect(actions).toHaveAttribute('data-selected-feature-actions', 'cad-usb0', { timeout: 4000 })
  await page.mouse.click(q1.hit.x, q1.hit.y, { button: 'middle' })
  await expect(actions).toHaveAttribute('data-selected-feature-actions', 'cad-usb0')
  await page.mouse.click(q1.hit.x, q1.hit.y)
  await expect(actions).toHaveAttribute('data-selected-feature-actions', 'cad-q1')
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(saved)
})

test.describe('3D multi-touch input', () => {
  test.use({ hasTouch: true, viewport: { width: 375, height: 812 } })

  test('moving a second finger leaves the primary pin tap and camera intact', async ({ page }) => {
    await page.goto('/build/freestyle?board=esp32-devkit')
    await captureScene(page)
    const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    const canvas = scene.locator('canvas')
    await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo')
    await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).tap()
    await canvas.scrollIntoViewIfNeeded()
    const key = 'board:right-2'
    const { first, second } = await page.evaluate(key => {
      const renderer = window.__focusScene
      const rect = renderer.canvas.getBoundingClientRect()
      const pin = renderer.project(renderer.plan.pinPoints[key].map(mm => mm / 1000))
      const first = { x: Math.round(rect.x + pin.x), y: Math.round(rect.y + pin.y), id: 1 }
      const second = { x: Math.round(rect.x + 24), y: Math.round(rect.y + rect.height / 2), id: 2 }
      if (document.elementFromPoint(first.x, first.y) !== renderer.canvas || document.elementFromPoint(second.x + 36, second.y) !== renderer.canvas) throw Error('Touch points must be on the canvas')
      return { first, second }
    }, key)
    const camera = () => page.evaluate(() => [window.__focusScene.azimuth, window.__focusScene.elevation])
    const saved = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
    const before = await camera()
    const cdp = await page.context().newCDPSession(page)
    try {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [first] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [first, second] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [first, { ...second, x: second.x + 36 }] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    } finally {
      await cdp.detach()
    }
    expect(await camera()).toEqual(before)
    await expect(scene.locator(`button[data-pin-key="${key}"]`)).toHaveAttribute('aria-pressed', 'true')
    expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(saved)
  })
})

test.describe('source body touch versus a nearby terminal', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 900 } })

  test('QT Py underside tap selects the actual C10 mesh instead of an adjacent header', async ({ page }) => {
    test.setTimeout(90000)
    await page.goto('/build/freestyle?board=adafruit-qtpy-esp32-c3-5405')
    await captureScene(page)
    const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo', { timeout: 25000 })
    await scene.getByRole('button', { name: 'Nhìn từ dưới', exact: true }).tap()
    await scene.locator('canvas').scrollIntoViewIfNeeded()
    const target = await screenBody(page, 'C10')
    expect(target?.hit).toBeTruthy()
    await page.touchscreen.tap(target.hit.x, target.hit.y)
    await expect(scene.locator('[data-selected-feature-actions]')).toHaveAttribute('data-selected-feature-actions', 'cad-c10')
  })
})


test('DHT11 distinguishes its numbered leads and NC on the 3D model', async ({ page }) => {
  test.setTimeout(90000)
  await page.goto('/build/freestyle?board=esp32-devkit&part=dht11')
  const stored = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  await expect.poll(stored, { timeout: 20000 }).toBeTruthy()
  const before = await stored()
  const { id } = JSON.parse(before).doc.parts.find(part => part.type === 'dht11')
  await captureScene(page)
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  const canvas = scene.locator('canvas')
  await expect(scene.locator('.freestyle-assembly-meta')).toContainText('Hình tham khảo', { timeout: 25000 })
  await scene.getByRole('button', { name: 'Nhìn từ dưới', exact: true }).click()
  await canvas.scrollIntoViewIfNeeded()
  for (const [pad, pinId] of [[1, 'vcc'], [2, 'data'], [3, null], [4, 'gnd']]) {
    const body = await screenBody(page, 'Chân ' + pad, id)
    expect(body?.hit, 'visible source lead ' + pad).toBeTruthy()
    if (!pinId) {
      await page.mouse.move(body.hit.x, body.hit.y)
      await expect(scene.locator('[data-loose-nc-pad="3"]')).toContainText('Chân 3 (NC)')
    }
    await page.mouse.click(body.hit.x, body.hit.y)
    if (pinId) {
      await expect(scene.locator('button[data-pin-key="' + id + ':' + pinId + '"]')).toHaveAttribute('aria-pressed', 'true')
      await expect(scene.locator('.freestyle-assembly-pin[data-pin-key="' + id + ':' + pinId + '"]')).toBeVisible()
    } else {
      await expect(scene.locator('[data-loose-nc-pad="3"]')).toContainText('Chân 3 (NC)')
      await expect(scene.getByRole('button', { name: /^Nối dây tại/ })).toHaveCount(0)
    }
  }
  expect(await stored()).toBe(before)
  await scene.getByRole('button', { name: /^Nối dây tại.*GND/ }).click()
  await page.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).click()
  await page.locator('[data-diagram-endpoint="board:right-2"]').click()
  const expected = { from: { kind: 'pin', partId: id, pinId: 'gnd' }, to: { kind: 'pin', partId: 'board', pinId: 'right-2' } }
  await expect.poll(async () => JSON.parse(await stored()).doc.wires).toEqual([expect.objectContaining(expected)])
  await page.goto('/build/freestyle?resume=1')
  await expect(page.locator(`[data-diagram-endpoint="${id}:gnd"]`)).toBeVisible()
  await expect(page.locator('[data-diagram-wire]')).toBeVisible()
  expect(JSON.parse(await stored()).doc.wires).toEqual([expect.objectContaining(expected)])
})
