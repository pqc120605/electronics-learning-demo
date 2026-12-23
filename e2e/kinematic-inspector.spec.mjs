import { expect, test } from '@playwright/test'

const ids = ['gear','belt','rack','screw','crank','servo-pulse','lever','encoder']
const open = async (page, id = 'gear') => {
  await page.goto('/components?lab=motion&model=' + id)
  await page.getByRole('button', {name: 'Khám phá 3D'}).click()
}
const read = async page => page.locator('.ms-kin canvas').evaluate(c => {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
  let count = 0, hash = 17
  for (let i = 3; i < d.length; i += 4) if (d[i] > 0) { count++; hash = Math.imul(hash ^ (d[i-3] + i), 31) }
  return { count, hash }
})

for (const width of [320, 390, 1440]) test('linked 3D mesh, coordinate readouts and no horizontal overflow at ' + width, async ({page}) => {
  await page.setViewportSize({width, height: 920})
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/components?lab=motion&model=gear')
  const selector = page.getByRole('combobox', {name:'Chọn mô hình'})
  await expect(selector.locator('option')).toHaveCount(16)
  for (const id of ids) {
    const title = await selector.locator('option[value="' + id + '"]').textContent()
    await selector.selectOption(id)
    await expect(page.locator('.ms-bay-head h2')).toHaveText(title)
    const meters = await page.locator('.ms-meters').innerText()
    await page.getByRole('button', {name:'Khám phá 3D'}).click()
    await expect.poll(async () => (await read(page)).count).toBeGreaterThan(1400)
    expect(await page.locator('.ms-meters').innerText()).toBe(meters)
    await page.locator('.ms-kin-parts button').first().click()
    await expect(page.locator('.ms-dimensions b')).toBeVisible()
    expect(await page.locator('.ms-lab').evaluate(el => el.scrollWidth - el.clientWidth), id).toBeLessThanOrEqual(1)
    expect(await page.locator('.ms-kin').evaluate(el => el.scrollWidth - el.clientWidth), id).toBeLessThanOrEqual(1)
    await page.getByRole('button',{name:'Sơ đồ 2D',exact:true}).click()
    await expect(page.locator('.ms-plot svg[role=img]')).toBeVisible()
  }
  expect(errors).toEqual([])
})

test('pointer, keyboard, body picking, zoom and live gear travel', async ({page}) => {
  await open(page)
  const c = page.locator('.ms-kin canvas'), a = page.locator('.ms-angle')
  await expect.poll(async () => (await read(page)).count).toBeGreaterThan(1500)
  const start = await read(page)
  await c.press('ArrowRight')
  await expect(a).toContainText('36°')
  await expect.poll(async () => (await read(page)).hash).not.toBe(start.hash)
  await c.press('Home')
  await expect(a).toContainText('24°')
  await page.getByRole('button',{name:'Phóng to',exact:true}).click()
  await expect(a).toContainText('120%')
  await page.getByRole('button',{name:'Mặt trước'}).click()
  await expect(a).toContainText('Ngang 0°')
  await c.scrollIntoViewIfNeeded()
  const p = await c.boundingBox()
  const x = p.x + p.width / 2, y = p.y + p.height / 2
  await page.mouse.click(x, y)
  await expect(page.locator('.ms-dimensions b')).toHaveText(/Bánh bị dẫn/)
  await page.mouse.move(x,y); await page.mouse.down(); await page.mouse.move(x+50,y-30,{steps:4}); await page.mouse.up()
  await expect(a).toContainText('Ngang 28°')
  await page.getByRole('slider',{name:'Góc trục vào'}).fill('360')
  await expect(page.locator('.ms-dimensions')).toContainText('góc ra -180°')
  await expect(page.locator('.ms-meters')).toContainText('-180')
  await page.getByRole('button',{name:'Cạnh',exact:true}).click()
  await expect(a).toContainText('Dọc 90°')
  await expect.poll(async () => (await read(page)).count).toBeGreaterThan(1500)
})

test('mobile touch orbit; open SIG invalidates position without erasing pulse', async ({browser,baseURL}) => {
  const context = await browser.newContext({baseURL,hasTouch:true,isMobile:true,viewport:{width:390,height:844}})
  try {
    const page=await context.newPage()
    await open(page,'servo-pulse')
    const choice=page.getByRole('button',{name:'Con trượt',exact:true})
    await choice.tap()
    await expect(choice).toHaveAttribute('aria-pressed','true')
    await expect(page.locator('.ms-dimensions')).toContainText('67,082 mm')
    // Test normal taps before Chromium's CDP pan, which can suppress the next immediate click as a fling.
    const panes = page.locator('.tw-switch')
    const options = panes.getByRole('button', {name:'Thông số',exact:true})
    const scene = panes.getByRole('button', {name:'Mô hình & số đo',exact:true})
    await options.tap()
    await page.getByRole('radio',{name:'Hở SIG',exact:true}).tap()
    await scene.tap()
    await expect(page.locator('.ms-kin canvas')).toHaveCount(0)
    await expect(page.locator('.ms-plot')).toContainText('Không có vị trí')
    await expect(page.locator('.ms-meters')).toContainText('Chưa biết')
    await expect(page.locator('.ms-meters')).toContainText('µs')
    await options.tap()
    await page.getByRole('radio',{name:'Bình thường',exact:true}).tap()
    await scene.tap()
    await expect.poll(async () => (await read(page)).count).toBeGreaterThan(1400)
    // The selected part is retained when the signal returns.
    await expect(choice).toHaveAttribute('aria-pressed','true')
    const c=page.locator('.ms-kin canvas')
    await c.evaluate(el => {
      el.addEventListener('pointerdown', e => { window.mmPointer = e.pointerId }, { once: true })
      el.addEventListener('lostpointercapture', e => { window.mmReleased = e.pointerId === window.mmPointer }, { once: true })
    })
    await c.scrollIntoViewIfNeeded()
    const p=await c.boundingBox()
    const client=await context.newCDPSession(page)
    const move=(type,x)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:type === 'touchEnd' ? [] : [{x,y:p.y+p.height/2}]})
    await move('touchStart',p.x+80)
    for (const offset of [100,120,140,145]) await move('touchMove',p.x+offset)
    await move('touchEnd',0)
    await expect(page.locator('.ms-angle')).toContainText('Ngang 60°')
    await expect(page.locator('.ms-dimensions')).toContainText('67,082 mm')
    await expect.poll(() => c.evaluate(el => window.mmReleased && !el.hasPointerCapture(window.mmPointer))).toBe(true)
    await expect(choice).toHaveAttribute('aria-pressed','true')
  } finally { await context.close() }
})

test('unavailable canvas keeps 2D and controls, does not report a 3D success', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (...args) {
      return this.closest('.ms-kin') ? null : original.apply(this,args)
    }
  })
  await open(page, 'crank')
  await expect(page.locator('.ms-plot')).toContainText('Không mở được khung 3D')
  await expect(page.locator('.ms-plot svg')).toBeVisible()
  await page.getByRole('slider',{name:'Góc trục vào'}).fill('180')
  await expect(page.locator('.ms-meters').first()).toContainText('50 mm')
})

test('catalog filter, part scope, conceptual link and original catalog back state', async ({page}) => {
  await page.goto('/components')
  const filter = page.getByRole('checkbox',{name:'Có thí nghiệm liên quan'})
  await filter.click()
  await expect(filter).toBeChecked()
  await expect(page.locator('.parts-card')).toHaveCount(12)
  await page.locator('.parts-card[href*="component=rotary-encoder"]').click()
  const evidence = page.getByRole('region',{name:'Phạm vi mô hình'})
  await expect(evidence).toContainText('chưa có linh kiện đặt riêng')
  await page.getByRole('link',{name:/Encoder vuông pha A/}).click()
  await expect(page.getByRole('button',{name:'Khám phá 3D'})).toBeVisible()
  await page.goBack()
  await page.getByRole('link',{name:/Quay lại kho linh kiện/}).click()
  await expect(page.locator('.parts-card')).toHaveCount(12)
  await page.locator('.parts-card[href*="component=servo"]').click()
  await expect(evidence).toContainText('3/3')
  await expect(evidence).toContainText('Ký hiệu chung')
  await expect(evidence).toContainText('Chỉ xét hành vi trong bài')
})
