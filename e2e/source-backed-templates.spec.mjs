import { expect, test } from '@playwright/test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const bytes = readFileSync(new URL('../src/data/freestyleTemplateContactsV1.json', import.meta.url))
const { records, templates } = JSON.parse(bytes)
// The service worker would answer asset requests before a test route sees them.
test.use({ serviceWorkers: 'block' })
const digest = value => createHash('sha256').update(value).digest('hex')
const boardUrl = board => '/app/lab/freestyle?board=' + board
const readDraft = page => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1') || 'null'))
const build = page => page.getByRole('button', { name: 'Dựng mạch mẫu', exact: true })
const choose = (page, id) => page.getByRole('combobox', { name: 'Mạch mẫu', exact: true }).selectOption(id)

test('R1 proposal and all 16 local assets match the approved sources byte for byte', () => {
  expect(digest(bytes)).toBe('9c0e683b484c64338898e380a1b905b2511248cd61236aebbfbb2983da2f3ec6')
  expect(new Set(records.map(r => r.boardId)).size).toBe(16)
  for (const record of records) {
    expect(digest(readFileSync(new URL('../public' + record.assetPath, import.meta.url)))).toBe(record.assetSha256)
  }
})

for (const [index, source] of records.entries()) {
  test('R1 real editor: ' + source.boardId, async ({ page }) => {
    test.setTimeout(65000)
    const [width, height] = [[1280,720], [1366,768], [1440,900]][index % 3]
    await page.setViewportSize({ width, height })
    await page.goto(boardUrl(source.boardId))
    for (const [sample, { usedRoles }] of Object.entries(templates)) {
      await choose(page, sample)
      await expect(build(page)).toBeEnabled()
      await build(page).click()
      await expect.poll(async () => (await readDraft(page))?.sampleId).toBe(sample)
      const w = await readDraft(page)
      const count = sample === 'dual-led' ? 7 : sample === 'ultrasonic' && source.logicVolts === 5 ? 5 : 9
      expect(w.boardId).toBe(source.boardId)
      expect(w.doc.wires).toHaveLength(count)
      const profile = w.doc.parts.find(part => part.type === 'board').boardProfile
      expect(profile.revision).toBe(source.boardRevision)
      expect(profile.aliases.gnd).toBe(source.ground.padId)
      const tokens = []
      for (const role of usedRoles) {
        const { padId, pinMapValue, sourceToken } = source.roles[role]
        expect(profile.aliases[role]).toBe(padId)
        expect(w.pinMap[role]).toBe(pinMapValue)
        tokens.push(sourceToken)
      }
      expect([...w.code.matchAll(/\b(?:A|B|C|TRIG|ECHO) = (D?\d+)\b/g)].map(m => m[1])).toEqual(tokens)
      const wires = page.locator('.freestyle-stage [data-diagram-wire]')
      await expect(wires).toHaveCount(count)
      expect((await wires.evaluateAll(items => items.filter(item => item.querySelector('.diagram-wire-color')?.getTotalLength() > 0)
        .map(item => item.dataset.diagramWire))).sort()).toEqual(w.doc.wires.map(wire => wire.id).sort())
      await expect(page.locator('.freestyle-stage [data-unrouted-wire]')).toHaveCount(0)
      await expect(page.locator('[data-sample-compatibility]')).toContainText('2D ' + count + '/' + count + ' · 3D ' + count + '/' + count)
      await expect(page.locator('#freestyle-run-help')).toContainText('R1 chỉ minh họa')
      await expect(page.getByRole('button', {name:/^▶ Chạy/}).first()).toBeDisabled()
      await page.getByRole('button', {name:'Sơ đồ (Schematic)',exact:true}).click()
      const summary = page.locator('.freestyle-stage .freestyle-note').filter({hasText:/LED A =|TRIG =|Đoạn A =/}).first()
      for (const role of usedRoles) await expect(summary).toContainText(source.roles[role].mcuSignal)
      if (sample === 'seg-display' && [0, 5, 8, 10, 12].includes(index)) {
        await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click()
        await expect(page.locator('.freestyle-stage canvas').first()).toBeVisible()
      }
      await page.getByRole('button', {name:'Lắp mạch 2D',exact:true}).click()
      expect((await readDraft(page)).doc.wires).toEqual(w.doc.wires)
    }
  })
}

test('R1: a mismatched GLB cannot replace the saved Blink draft', async ({page}) => {
  const row = records[0]
  await page.goto(boardUrl(row.boardId))
  await build(page).click()
  await expect.poll(async () => (await readDraft(page))?.sampleId).toBe('blink')
  const before = await readDraft(page)
  await page.route('**' + row.assetPath, req => req.fulfill({ body: 'not the approved asset', contentType: 'model/gltf-binary' }))
  await choose(page, 'dual-led')
  await build(page).click()
  await expect(page.getByText(/Chưa xác minh được nguồn chân hoặc mô hình R1/).first()).toBeAttached()
  expect(await readDraft(page)).toEqual(before)
  await expect(page.locator('.freestyle-stage [data-diagram-wire]')).toHaveCount(4)
})

for (const [width, height] of [[1280,720], [1366,768], [1440,900]]) {
  test(`XIAO R1 fits each sample without scrolling at ${width}×${height}`, async ({page}, info) => {
    await page.setViewportSize({width, height})
    await page.goto(boardUrl(records[0].boardId))
    const region = page.getByRole('region', { name: 'Rà soát ánh xạ XIAO S3 R13' })
    for (const [id, count] of [['dual-led',7],['ultrasonic',9],['seg-display',9]]) {
      await choose(page,id)
      await build(page).click()
      await expect.poll(async () => (await readDraft(page))?.sampleId).toBe(id)
      const notes = page.locator('.bench-board-notes').first()
      await expect(notes).toBeAttached()
      await notes.evaluate(element => { element.open = true })
      await expect(region.getByText(/chưa kiểm chứng kit thật/)).toBeVisible()
      const download = region.getByRole('button', { name:'Tải dữ liệu gốc R13' })
      await expect(download).toBeVisible()
      const details = region.locator('details')
      const summary = details.locator('summary')
      await expect(summary).toBeVisible()
      await expect(details.locator('div')).toBeHidden()
      await expect(page.locator('#freestyle-run-help')).toContainText('Không chạy firmware hoặc dùng để lắp thật.')
      await notes.evaluate(element => { element.open = false })
      const stage = page.locator('.freestyle-stage')
      await expect(stage.locator('[data-diagram-wire]')).toHaveCount(count)
      const layout = () => stage.evaluate(el => {
        const stage = el.getBoundingClientRect()
        const clip = [Math.max(0,stage.left),Math.max(0,stage.top),Math.min(innerWidth,stage.right),Math.min(innerHeight,stage.bottom)]
        const stageVisible = stage.top>=-1 && stage.bottom<=innerHeight+1
        const scroll = [scrollY, ...['.site-scroll','.freestyle-page','.freestyle-bench','.freestyle-stage','.breadboard-diagram-scroll']
          .map(selector => document.querySelector(selector)?.scrollTop ?? 0)]
        const wires = [...el.querySelectorAll('[data-diagram-wire]')].map(wire => {
          const path = wire.querySelector('.diagram-wire-color')
          const rect = path?.getBoundingClientRect()
          return { id:wire.getAttribute('data-diagram-wire'), length:path?.getTotalLength() ?? 0,
            rect:rect && [rect.left,rect.top,rect.right,rect.bottom],
            visible:!!rect && rect.left>=clip[0]-1 && rect.top>=clip[1]-1 && rect.right<=clip[2]+1 && rect.bottom<=clip[3]+1 }
        })
        return {stageVisible, scroll, wires, stageTop:stage.top, stageBottom:stage.bottom, clip}
      })
      const observed = await layout()
      const allVisible = o => o.stageVisible && o.scroll.every(n => n === 0) && o.wires.every(w => w.length>0&&w.visible)
      expect(allVisible(observed), JSON.stringify(observed)).toBe(true)
      if (width === 1366 && id === 'seg-display') {
        await notes.evaluate(element => { element.open = true })
        await summary.press('Space')
        await expect(details.locator('div')).toBeVisible()
        await expect(details.getByText(/0,635 mm/)).toBeVisible()
        const expanded = await layout()
        expect(expanded.stageTop).toBeCloseTo(observed.stageTop,1)
        expect(expanded.scroll).toEqual(observed.scroll)
        await summary.press('Space')
        await expect(details.locator('div')).toBeHidden()
        const downloaded = page.waitForEvent('download')
        await download.click()
        expect((await downloaded).suggestedFilename()).toBe('mach-mo-xiao-s3-original.json')
        await page.screenshot({path:info.outputPath('r13-1366-before-scroll.png')})
      }
      console.log('R13 viewport', width, height, id, JSON.stringify(observed))
    }
  })
}

const boardArt = page => page.locator('.freestyle-stage [data-board-art]')
const fillReport = locator => locator.evaluateAll(items => items.map(el => ({
  key:el.getAttribute('data-board-feature-2d'),
  authored:el.getAttribute('fill'),
  computed:getComputedStyle(el).fill,
  filter:getComputedStyle(el).filter,
})))

for (const [width,height] of [[1280,720],[1366,768],[1440,900]]) {
  test(`XIAO settled front artwork and wire hits at ${width}×${height}`, async ({page}, info) => {
    await page.setViewportSize({width,height})
    await page.goto(boardUrl('seeed-xiao-esp32-s3'))
    await choose(page, 'seg-display')
    await build(page).click()
    await expect.poll(async () => (await readDraft(page))?.sampleId).toBe('seg-display')
    const art = boardArt(page)
    await expect(art.locator('image.diagram-board-body-control')).toHaveAttribute('href','/board-reference/topview/seeed-xiao-esp32-s3.png')
    const panel = art.locator('[data-board-feature-2d="cad-pcb"]').first()
    // Test after asynchronous CAD inspection loads. An earlier screenshot can
    // briefly show the correct image before the broad CSS selector hides it.
    await expect(panel).toBeAttached()
    await expect(panel).toHaveCSS('fill','rgba(0, 0, 0, 0)')
    expect((await fillReport(art.locator('[data-board-feature-2d]'))).every(box =>
      box.authored !== 'transparent' || box.computed === 'rgba(0, 0, 0, 0)' && box.filter === 'none')).toBe(true)
    const state = await readDraft(page)
    const svg = page.locator('.freestyle-stage .breadboard-diagram-svg')
    const wires = svg.locator('[data-diagram-wire]')
    const pins = svg.locator('.diagram-board-pin-hit-target')
    await expect(wires).toHaveCount(9)
    await expect(pins).toHaveCount(14)
    await expect(art).toBeInViewport({ratio:0.99})
    const hit = await svg.evaluate(el => {
      const pin = el.querySelector('.diagram-board-pin-hit-target[data-diagram-endpoint="board:xiao-s3-d3"]')
      const pm = pin?.getScreenCTM()
      const pt = pm ? new DOMPoint(+pin.getAttribute('cx'),+pin.getAttribute('cy')).matrixTransform(pm) : undefined
      const pinHit = pt && document.elementFromPoint(pt.x,pt.y)?.closest('[data-diagram-endpoint]') === pin
      const groups = [...el.querySelectorAll('[data-diagram-wire]')]
      for (const group of groups) {
        const path = group.querySelector('.diagram-wire-color'), ctm = path?.getScreenCTM()
        if (!ctm) continue
        const size = path.getTotalLength()
        for (let i=1;i<20;i++){
          const pt = path.getPointAtLength(size*i/20).matrixTransform(ctm)
          if (document.elementFromPoint(pt.x,pt.y)?.closest('[data-diagram-wire]') === group)
            return {pinHit, x:pt.x, y:pt.y, wire:group.getAttribute('data-diagram-wire')}
        }
      }
      return {pinHit}
    })
    expect(hit.pinHit).toBe(true)
    expect(hit.wire).toBeTruthy()
    await page.screenshot({path:info.outputPath(`front-${width}.png`)})
    await art.screenshot({path:info.outputPath(`xiao-source-${width}.png`)})
    await page.mouse.click(hit.x,hit.y)
    await expect(svg.locator(`[data-diagram-wire="${hit.wire}"]`)).toHaveClass(/is-selected/)
    expect((await readDraft(page)).doc.wires).toEqual(state.doc.wires)
    expect(await svg.evaluate(el=>[scrollY,el.closest('.freestyle-stage')?.scrollTop,el.closest('.freestyle-bench')?.scrollTop])).toEqual([0,0,0])
  })
}

test('front artwork stays visible on Pico W, ESP32 and UNO R4 after inspection loads', async ({page}) => {
  for (const [id,feature] of [['raspberry-pi-pico-w','component-soldermask-top'],['esp32-devkit','wroom-module'],['arduino-uno-r4-minima','cad-pcb']]) {
    await page.goto(boardUrl(id))
    await build(page).click()
    const art = boardArt(page)
    await expect(art.locator('image.diagram-board-body-control')).toHaveAttribute('href','/board-reference/topview/'+id+'.png')
    await expect(art.locator(`[data-board-feature-2d="${feature}"]`).first()).toHaveCSS('fill','rgba(0, 0, 0, 0)')
    await expect(page.locator('.freestyle-stage [data-diagram-wire]')).toHaveCount(4)
  }
})
