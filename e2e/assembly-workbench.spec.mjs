
import { expect, test } from '@playwright/test'

const free = '/app/lab/freestyle?board=esp32-devkit&sample=blink'
const room = '/app/lab?lesson=blink&guided=1&board=esp32-devkit'
const led = '/app/learn/esp32-led?board=esp32-devkit&exercise=ground&step=wiring'
const canvas = {
  free: '.freestyle-stage .breadboard-diagram-svg',
  room: '.builder-main :is(.breadboard-diagram-svg,.builder-canvas)',
  led: '.lesson-stage .breadboard-diagram-svg',
}

async function dimensions(page, selector) {
  return page.locator(selector).first().evaluate(node => {
    const r = node.getBoundingClientRect()
    let top = Math.max(r.top, 0), bottom = Math.min(r.bottom, innerHeight)
    let left = Math.max(r.left, 0), right = Math.min(r.right, innerWidth)
    for (let p = node.parentElement; p; p = p.parentElement) {
      const c = getComputedStyle(p), b = p.getBoundingClientRect()
      if (/auto|hidden|scroll|clip/.test(c.overflowY)) { top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom) }
      if (/auto|hidden|scroll|clip/.test(c.overflowX)) { left = Math.max(left, b.left); right = Math.min(right, b.right) }
    }
    const hit = bottom > top && right > left && node.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2))
    return { height: Math.round(Math.max(0, bottom - top)), width: Math.round(Math.max(0, right - left)), hit: Boolean(hit), top: Math.round(r.top) }
  })
}
async function viewportBound(page) {
  expect(await page.evaluate(() => {
    const doc = document.scrollingElement, route = document.querySelector('.site-scroll')
    return [doc.scrollHeight - doc.clientHeight, doc.scrollTop, route.scrollHeight - route.clientHeight, route.scrollTop]
  })).toEqual([0, 0, 0, 0])
}
async function measurableCanvas(page, kind, minHeight = 55) {
  await expect.poll(async () => (await dimensions(page, canvas[kind])).height).toBeGreaterThan(minHeight)
  const box = await dimensions(page, canvas[kind])
  expect(box.width).toBeGreaterThan(120)
  expect(box.hit).toBe(true)
}

for (const [width, height] of [[1366,768], [375,768], [390,844], [768,850], [320,650], [1280,720], [1440,900]]) {
  test(`assembly opens on a genuinely visible circuit with no outer scroll at ${width}×${height}`, async ({page}, info) => {
    test.setTimeout(90000)
    await page.setViewportSize({width,height})
    for (const [kind, path] of Object.entries({free, room, led})) {
      await page.goto(path)
      await expect(page.locator(canvas[kind]).first()).toBeVisible()
      await viewportBound(page)
      await measurableCanvas(page, kind, kind === 'led' && width === 320 ? 85 : width === 320 ? 35 : 60)
      if (kind === 'room' && (width === 1366 || width === 1280)) {
        const visible = await dimensions(page, canvas[kind])
        expect(visible.top).toBeLessThanOrEqual(290)
        expect(visible.height).toBeGreaterThan(175)
        const shelf = page.getByRole('button',{name:'Linh kiện & bài',exact:true})
        if (await shelf.getAttribute('aria-expanded') === 'false') await shelf.click()
        await expect(page.locator('.tw-guided-shelf .builder-palette')).toBeInViewport()
        await page.locator('.lesson-file-menu').evaluate(menu => { menu.open = true })
        await expect(page.getByRole('textbox',{name:'Tên project cần lưu'})).toBeInViewport()
      }
      console.log(JSON.stringify({kind,width,height,canvas:await dimensions(page,canvas[kind])}))
      if (width === 1366 || width === 375) await page.screenshot({path:info.outputPath(kind + '-first-paint.png')})
    }
  })
}

test('Free build keeps canvas with real sketch trace, code and desktop parts access', async ({page}, info) => {
  test.setTimeout(60000)
  await page.setViewportSize({width:1366,height:768})
  await page.route('**/api/local-tools/**', route => route.fulfill({status:404,body:'not available'}))
  await page.goto(free)
  await page.getByRole('button',{name:'Dựng mạch mẫu',exact:true}).click()
  await expect(page.locator('.tw-free-shelf')).toBeVisible()
  await expect(page.locator('.tw-free-inspector textarea').first()).toBeVisible()
  const before = await page.locator('.tw-free-inspector textarea').first().inputValue()
  const actions = page.locator('.freestyle-work-actions')
  await actions.getByRole('button',{name:'▶ Chạy',exact:true}).click()
  await page.getByRole('button',{name:'Dạng sóng',exact:true}).click()
  await expect(page.locator('.tw-free-trace .freestyle-waveform')).toBeVisible()
  await expect(page.locator('.tw-free-trace path.freestyle-wave-path').first()).toHaveAttribute('d', /V18.*V54|V54.*V18/, { timeout:20000 })
  await expect(page.locator('.tw-free-trace .freestyle-wave-channel svg').first()).toBeInViewport({ratio:0.45})
  await measurableCanvas(page,'free',50)
  await viewportBound(page)
  await page.screenshot({path:info.outputPath('free-running-real-waveform.png')})
  await actions.getByRole('button',{name:'■ Dừng',exact:true}).click()
  await expect(page.locator('.tw-free-inspector textarea').first()).toHaveValue(before)
  await page.locator('.tw-free-instruments').getByRole('button',{name:'Thu gọn',exact:true}).click()
  await measurableCanvas(page,'free')
  await viewportBound(page)
  const frame = page.locator('.freestyle-stage .breadboard-diagram-scroll')
  const zoom = page.getByRole('button',{name:'Phóng to mạch 2D',exact:true})
  const initialWidth = await page.locator(canvas.free).first().evaluate(element => element.getBoundingClientRect().width)
  await zoom.click()
  await zoom.click()
  await expect.poll(() => page.locator(canvas.free).first().evaluate(element => element.getBoundingClientRect().width)).toBeGreaterThan(initialWidth)
  await expect.poll(() => frame.evaluate(element => { element.scrollLeft = 85; return element.scrollLeft })).toBeGreaterThan(0)
  await page.getByRole('button',{name:'Vừa khung 2D',exact:true}).click()
  await viewportBound(page)
})

for (const width of [375,1366]) test(`LED wiring, 750/500 signal and exact room handoff at ${width}px`, async ({page}, info) => {
  test.setTimeout(90000)
  await page.setViewportSize({width,height:768})
  await page.goto(led)
  await measurableCanvas(page,'led')
  await page.getByRole('button',{name:'1. Chọn GND'}).click()
  await page.getByRole('button',{name:'2. Ray âm trên · lỗ 2'}).click()
  await expect(page.locator('.lesson-circuit-heading')).toContainText('4 dây')
  if (width < 900) {
    await page.getByRole('button',{name:'Bảng nối chân',exact:true}).click()
    await expect(page.getByRole('heading',{name:'Nối mạch theo thứ tự'})).toBeVisible()
    await page.getByRole('button',{name:'Về mạch',exact:true}).click()
  }
  await page.getByRole('tab',{name:'Schematic',exact:true}).click()
  await expect(page.locator('.lesson-circuit-heading')).toContainText('4 dây')
  await page.getByRole('tab',{name:'Breadboard và dây',exact:true}).click()
  await page.getByRole('button',{name:/Tiếp: Chỉnh code/}).click()
  await page.getByRole('button',{name:'Tự viết code C++'}).click()
  const editor = page.locator('#lesson-code textarea')
  const code = (await editor.inputValue()).replace('delay(500)','delay(750)')
  await editor.fill(code)
  await page.getByRole('tab',{name:/Đo xung/}).click()
  const read = page.getByRole('button',{name:'Chạy và đo GPIO 23'})
  await read.click()
  await expect(page.locator('#lesson-measure .lab-scope')).toContainText('0,8 Hz')
  await viewportBound(page)
  await page.screenshot({path:info.outputPath('led-measured-0_8-hz.png')})
  await page.getByRole('button',{name:/Tiếp tục mạch này trong phòng thử/}).click()
  await expect(page).toHaveURL(/ledHandoff=/)
  await expect(page.locator('.builder-code textarea').first()).toHaveValue(code)
  await page.getByRole('button',{name:'Viết code'}).click()
  // Below 900px the step bar moves to the run step before it offers Run.
  if (width < 900) await page.getByRole('button',{name:'Chạy thử',exact:true}).click()
  await page.getByRole('button',{name:'▶ Chạy mô phỏng'}).click()
  await expect(page.getByRole('button',{name:'Tạm dừng mô phỏng'})).toBeVisible()
  await expect(page.locator('.tw-guided-drawer')).toBeVisible()
  await viewportBound(page)
  await page.locator('.lesson-file-menu').evaluate(menu => { menu.open = true })
  await page.getByRole('textbox',{name:'Tên project cần lưu'}).fill('LED bàn cố định · 0,8 Hz')
  await page.getByRole('button',{name:'Lưu project',exact:true}).click()
  await expect(page.locator('.lesson-file-menu')).toContainText('Đã lưu bản sao')
  await page.goBack()
  await expect(page.locator('.lesson-circuit-heading')).toContainText('4 dây')
  await read.click()
  await expect(page.locator('#lesson-measure .lab-scope')).toContainText('0,8 Hz')
  await viewportBound(page)
  await page.goto('/app/projects')
  const saved = page.locator('.saved-project-card').filter({hasText:'LED bàn cố định · 0,8 Hz'})
  await expect(saved).toContainText('4 dây')
  await saved.getByRole('button',{name:'Mở bản sao',exact:true}).click()
  await expect(page.locator('.builder-code textarea').first()).toHaveValue(code)
  await viewportBound(page)
})
