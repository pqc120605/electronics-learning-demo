import {test,expect} from '@playwright/test'
import {readFileSync,writeFileSync} from 'node:fs'

const boardIds=JSON.parse(readFileSync('src/data/benchBoardPins.json','utf8')).boards.map(board=>board.id)
const fixturePath = process.env.MACHMO_CONTACT_MATRIX_FIXTURE
const catalogFixture = fixturePath && JSON.parse(readFileSync(fixturePath, 'utf8'))
test.beforeEach(async({page,context})=>{
  await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort())
  await page.route('**/api/local-tools/**',route=>route.fulfill({status:404}))
  await page.addInitScript(()=>localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1})))
})

for(const boardId of boardIds)test(`every registered contact remains selectable in2D and3D: ${boardId}`,async({page},testInfo)=>{
  test.setTimeout(180000)
  await page.setViewportSize({width:1440,height:1000})
  await page.goto('/build/freestyle?board='+boardId)
  const workspaceBoardId=({'arduino-nano-classic':'arduino-nano','arduino-mega-2560-r3':'arduino-mega-2560'})[boardId]??boardId
  await expect(page.locator('[data-board-art]')).toHaveAttribute('data-board-art',workspaceBoardId,{timeout:25000})
  const contacts=catalogFixture ? catalogFixture[boardId] : await page.evaluate(async id=>{
    const c=await import('/src/lib/boardCatalogModels.ts'),a=await import('/src/lib/boardAuxConnectors.ts'),t=await import('/src/lib/arduinoTestPadSurfacesR38.ts'),model=await c.loadLatestBoardCatalogModel(id)
    const currentIds = new Set(model.pins.map(pin => pin.id))
    const additional = a.getAnchoredAuxPins(id, model.audit?.revision??'').filter(pin => !currentIds.has(pin.id))
    additional.push(...t.arduinoTestPads(id, t.testPadScopeForBoard(id)).filter(pin => !currentIds.has(pin.id) && !additional.some(other => other.id === pin.id)))
    return [...model.pins,...additional].map(p=>({id:p.id,label:p.label??p.net??'Không có net',status:p.catalog?.status??'unresolved',inspectionOnly:p.inspectionOnly??false}))
  },boardId)
  expect(contacts?.length, `catalog contacts for ${boardId}`).toBeGreaterThan(0)
  // Catalog and bench intentionally format some passive source contacts in
  // opposite orders (header · net versus net · header). Require every source
  // label segment while stable IDs, not display order, establish identity.
  const expectSourceLabel=async(locator,label)=>{
    for(const segment of label.split(' · ').map(s=>s.trim()).filter(Boolean))await expect(locator).toContainText(segment)
  }
  expect(new Set(contacts.map(p=>p.id)).size).toBe(contacts.length)
  const evidence={boardId,width:1440,expectedContacts:contacts.length,selected2D:[],selected3D:[],method:'Actual keyboard interaction on source 2D endpoints and real pointer clicks on the 3D picker.'}
  const saved=await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))
  try{
    // Some reference contacts exist only on the selected face. Audit the union
    // of the real top/bottom controls, then select every target on its own face.
    const bottomLayer=page.getByRole('button',{name:/^(Hiện \d+ tiếp điểm mặt dưới|Mặt dưới Nano Every|Mặt dưới pad)/})
    if (boardId === 'arduino-nano-every') await expect(page.locator('[data-nanoevery-r26-geometry]')).toHaveAttribute('data-nanoevery-r26-geometry','ready')
    if (['esp32-c6-devkitc-1','esp32-h2-devkitm-1'].includes(boardId)) await expect(page.locator('[data-j5-live-geometry]')).toHaveAttribute('data-j5-live-geometry','ready')
    const renderedIds=()=>page.locator('svg [data-circuit-endpoint^="board:"]').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-circuit-endpoint').slice(6)))
    const topIds=await renderedIds()
    let bottomIds=[]
    if(await bottomLayer.count()){
      evidence.bottomLayerControl=await bottomLayer.textContent()
      await bottomLayer.click()
      await expect(bottomLayer).toHaveAttribute('aria-pressed','true')
      bottomIds=await renderedIds()
    }
    evidence.renderedByFace={top:topIds,bottom:bottomIds}
    expect([...new Set([...topIds,...bottomIds])].sort()).toEqual(contacts.map(p=>p.id).sort())
    for(const p of contacts){
      const endpoint=page.locator(`svg [data-circuit-endpoint="board:${p.id}"]`)
      if(!await endpoint.count()&&await bottomLayer.count())await bottomLayer.click()
      await expect(endpoint).toHaveCount(1)
      await endpoint.focus()
      await expect(endpoint).toBeFocused()
      if(await endpoint.getAttribute('data-j5-copper'))await endpoint.press('Enter')
      const info=page.locator('[data-board-pin-info]')
      await expect(info).toHaveAttribute('data-board-pin-info',p.id)
      await expectSourceLabel(info.locator('strong'),p.label)
      if(await endpoint.getAttribute('data-j5-copper'))await endpoint.press('Escape')
      evidence.selected2D.push(p.id)
    }
    await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click()
    await expect(page.locator('.freestyle-assembly canvas')).toBeVisible()
    await expect(page.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model',{timeout:25000})
    await expect(page.locator('.freestyle-assembly-meta')).not.toContainText(/Một model chưa tải được|3D không khả dụng/)
    await page.getByText(/^Chọn chân trong 3D/).click()
    const picker=page.getByRole('group',{name:'Tất cả chân trong 3D',exact:true})
    await expect(picker.getByRole('button')).toHaveCount(contacts.length)
    for(const p of contacts){
      const button=picker.locator(`[data-pin-key="board:${p.id}"]`)
      await button.click()
      await expect(button).toHaveAttribute('aria-pressed','true')
      await expectSourceLabel(page.locator('.freestyle-assembly .freestyle-inspection-info strong').last(),p.label)
      evidence.selected3D.push(p.id)
    }
    expect(evidence.selected2D).toEqual(contacts.map(p=>p.id))
    expect(evidence.selected3D).toEqual(contacts.map(p=>p.id))
    expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(saved)
  }finally{writeFileSync(testInfo.outputPath('contact-selection.json'),JSON.stringify(evidence,null,2)+'\n')}
})

const conn1Pins = ['aux-conn1-1', 'aux-conn1-2', 'aux-conn1-3', 'aux-conn1-4']
const denseHeaders = {
  'adafruit-qtpy-esp32-c3-5405': conn1Pins,
  'adafruit-feather-esp32-s3-5323': conn1Pins,
  'adafruit-feather-esp32-s3-tft-5483': conn1Pins,
  'raspberry-pi-pico-2-h': ['aux-swd-x-negative', 'aux-swd-x-centre', 'aux-swd-x-positive'],
  'arduino-uno-r4-wifi': ['aux-j2-1', 'aux-j2-2', 'aux-j2-3', 'aux-j2-4'],
  'arduino-uno-r4-minima': Array.from({ length: 10 }, (_, index) => `aux-j2-${index + 1}`),
}

const endpointCenter = endpoint => endpoint.evaluate(element => {
  const bounds = element.getBBox()
  const center = new DOMPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2).matrixTransform(element.getScreenCTM())
  return { x: center.x, y: center.y,
    hit: document.elementFromPoint(center.x, center.y)?.closest('[data-circuit-endpoint]')?.getAttribute('data-circuit-endpoint') }
})

for (const width of [375, 1440]) test.describe(`direct 2D contact selection at ${width}px`, () => {
  test.use({ hasTouch: width === 375, isMobile: width === 375, viewport: { width, height: width === 375 ? 812 : 1000 } })

  for (const [board, pins] of Object.entries(denseHeaders)) test(`dense 2D header selects the contact under its center on ${board}`, async ({ page }) => {
    test.setTimeout(70000)
    await page.goto(`/build/freestyle?board=${board}`)
    const diagram = page.locator('.breadboard-diagram-svg')
    await expect(diagram.locator('[data-board-art]')).toHaveAttribute('data-board-art', board, { timeout: 25000 })
    await page.getByRole('button', { name: 'Vừa khung 2D', exact: true }).click()
    await diagram.evaluate(svg => svg.scrollIntoView({ block: 'center', behavior: 'instant' }))
    const original = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
    for (const pin of pins) {
      const endpoint = diagram.locator(`[data-circuit-endpoint="board:${pin}"]`)
      const point = await endpointCenter(endpoint)
      expect(point.hit, pin).toBe(`board:${pin}`)
      if (width === 375) await page.touchscreen.tap(point.x, point.y)
      else await page.mouse.click(point.x, point.y)
      await expect(page.locator('[data-board-pin-info]')).toHaveAttribute('data-board-pin-info', pin)
      await page.keyboard.press('Escape')
    }
    await expect(diagram.locator('[data-diagram-wire]')).toHaveCount(0)
    expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(original)
  })
})

test.describe('dense 2D header wiring on mobile', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 812 } })

  test('a native touch drag starts from the Minima contact under the finger', async ({ page }) => {
    test.setTimeout(70000)
    await page.goto('/build/freestyle?board=arduino-uno-r4-minima')
    await page.getByRole('tab', { name: /Thêm linh kiện/ }).tap()
    await page.getByRole('button', { name: 'Thêm breadboard', exact: true }).tap()
    await page.getByRole('button', { name: 'Thêm Điện trở 220 Ω', exact: true }).tap()
    await page.getByRole('button', { name: 'Vừa khung 2D', exact: true }).tap()
    const diagram = page.locator('.breadboard-diagram-svg')
    await diagram.evaluate(svg => svg.scrollIntoView({ block: 'center', behavior: 'instant' }))
    const from = await endpointCenter(diagram.locator('[data-circuit-endpoint="board:aux-j2-1"]'))
    const to = await endpointCenter(diagram.locator('[data-circuit-endpoint="resistor1:a"]'))
    expect(from.hit).toBe('board:aux-j2-1')
    expect(to.hit).toBe('resistor1:a')
    const touch = await page.context().newCDPSession(page)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from.x, y: from.y }] })
    for (let step = 1; step <= 10; step++) {
      const x = from.x + (to.x - from.x) * step / 10
      const y = from.y + (to.y - from.y) * step / 10
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] })
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await touch.detach()
    await expect(diagram.locator('[data-diagram-wire]')).toHaveCount(1)
    const wires = await page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1')).doc.wires)
    expect(wires).toMatchObject([{
      from: { kind: 'pin', partId: 'board', pinId: 'aux-j2-1' },
      to: { kind: 'pin', partId: 'resistor1', pinId: 'a' },
    }])
  })
})
