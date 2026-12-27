
import { expect, test } from '@playwright/test'

const guided = '/app/lab?lesson=blink&guided=1&board=esp32-devkit'
const lesson = '/app/learn/esp32-led?board=esp32-devkit&exercise=ground&step=wiring'
const free = '/app/lab/freestyle?board=esp32-devkit&sample=blink'

async function hit(locator) {
  await expect(locator).toBeVisible()
  return locator.evaluate(element => {
    const box = element.getBoundingClientRect()
    const x = (box.left + box.right) / 2, y = (box.top + box.bottom) / 2
    const at = document.elementFromPoint(x, y)
    return { x, y, hit: element.contains(at), tag: at?.tagName, class: at?.getAttribute('class') }
  })
}
async function clickWithoutScroll(page, locator, label) {
  const point = await hit(locator)
  expect(point.hit, (label ?? (await locator.textContent())) + ' ' + JSON.stringify(point)).toBe(true)
  await page.mouse.click(point.x, point.y)
}
async function noVerticalScroll(page) {
  const values = await page.evaluate(() => [
    document.scrollingElement.scrollTop, document.querySelector('.site-scroll').scrollTop,
    ...[...document.querySelectorAll('.freestyle-bench,.builder-main,.freestyle-stage,.lesson-stage')].map(pane => pane.scrollTop),
  ])
  expect(values.every(value => value === 0), 'Scroll positions: ' + JSON.stringify(values)).toBe(true)
}
async function actualDiagram(page, kind) {
  const selectors = {guided:'.builder-main .breadboard-diagram-svg',free:'.freestyle-stage .breadboard-diagram-svg',lesson:'.lesson-stage .breadboard-diagram-svg'}
  const canvas = page.locator(selectors[kind]).first()
  await expect(canvas).toBeVisible()
  return canvas.evaluate(svg => {
    const rect = svg.getBoundingClientRect(), pane = svg.closest('.builder-main,.freestyle-stage,.lesson-stage').getBoundingClientRect()
    return {width:Math.round(rect.width), height:Math.round(rect.height), top:Math.round(rect.top),
      exposed:Math.round(Math.min(rect.bottom,pane.bottom,innerHeight)-Math.max(rect.top,pane.top,0))}
  })
}

for (const [width,height] of [[1280,720],[1366,768],[1440,900]]) {
  test(`guided primary actions and actual circuit hit before wheel at ${width}×${height}`, async ({page}, info) => {
    test.setTimeout(70000)
    await page.setViewportSize({width,height})
    await page.goto(guided)
    const nav = page.getByRole('button',{name:'Hiện điều hướng',exact:true})
    await expect(nav).toHaveAttribute('aria-expanded','false')
    await expect(page.locator('.workspace-sidebar')).toBeHidden()
    const diagram = await actualDiagram(page,'guided')
    console.log(JSON.stringify({width,height,kind:'guided',...diagram}))
    expect(diagram.width).toBeGreaterThan(width === 1280 ? 680 : 720)
    expect(diagram.exposed).toBeGreaterThan(245)
    await noVerticalScroll(page)
    for (const button of ['▶ Chạy mô phỏng','Tự viết C++','Tự nối dây']) {
      const point = await hit(page.getByRole('button',{name:button,exact:true}).first())
      expect(point.hit, button + ' ' + JSON.stringify(point)).toBe(true)
    }
    expect((await hit(page.getByText('Lưu & tệp',{exact:true}))).hit).toBe(true)
    const run = page.getByRole('button',{name:'▶ Chạy mô phỏng',exact:true})
    await expect(run).toBeInViewport()
    if(width===1366) await page.screenshot({path:info.outputPath('room-first-screen-1366.png')})
    await clickWithoutScroll(page,nav)
    await expect(page.locator('.workspace-sidebar')).toBeVisible()
    await clickWithoutScroll(page,page.getByRole('button',{name:'Ẩn điều hướng',exact:true}))
    await expect(page.locator('.workspace-sidebar')).toBeHidden()
    await noVerticalScroll(page)
  })
}

test('Wire GND, edit, Run, confirm 0.8Hz, Undo and save without finding controls by scroll', async ({page}, info) => {
  test.setTimeout(95000)
  await page.setViewportSize({width:1366,height:768})
  await page.goto(lesson)
  const work = page.locator('.lesson-circuit-workspace')
  await clickWithoutScroll(page,work.getByRole('button',{name:'1. Chọn GND',exact:true}))
  await clickWithoutScroll(page,work.getByRole('button',{name:'2. Ray âm trên · lỗ 2',exact:true}))
  await expect(work.locator('.lesson-circuit-heading')).toContainText('4 dây')
  await noVerticalScroll(page)
  await clickWithoutScroll(page,work.getByRole('button',{name:/Tiếp: Chỉnh code/}))
  await clickWithoutScroll(page,page.getByRole('button',{name:'Tự viết code C++'}))
  const learnerEditor=page.locator('#lesson-code textarea')
  const code=(await learnerEditor.inputValue()).replace('delay(500)','delay(750)')
  expect(code).toContain('delay(750)')
  expect((await hit(learnerEditor)).hit).toBe(true)
  await learnerEditor.fill(code)
  await noVerticalScroll(page)
  await clickWithoutScroll(page,page.getByRole('button',{name:/Tiếp tục mạch này trong phòng thử/}))
  await expect(page).toHaveURL(/ledHandoff=/)
  const roomEditor=page.locator('.builder-code textarea').first()
  await expect(roomEditor).toHaveValue(code)
  expect((await hit(roomEditor)).hit).toBe(true)
  await clickWithoutScroll(page,page.getByRole('button',{name:'▶ Chạy mô phỏng',exact:true}))
  await expect(page.locator('.tw-guided-gpio-readout')).toContainText('0,8 Hz · HIGH 750 ms · LOW 500 ms')
  expect((await hit(page.locator('.tw-guided-gpio-readout'))).hit).toBe(true)
  expect((await actualDiagram(page,'guided')).exposed).toBeGreaterThan(125)
  await noVerticalScroll(page)
  await page.screenshot({path:info.outputPath('room-running-0_8Hz-1366.png')})
  await clickWithoutScroll(page,page.getByRole('button',{name:'Tạm dừng mô phỏng',exact:true}))
  await clickWithoutScroll(page,page.locator('.tw-guided-drawer').getByRole('button',{name:'Thu gọn',exact:true}))
  const gndWire=page.locator('.builder-main [data-diagram-wire][aria-label*="board-1:gnd"][aria-label*="bb1:T-:2"]').first()
  const wireId=await gndWire.getAttribute('data-diagram-wire')
  const endpointOnScreen=await gndWire.evaluate(group=>{
    const path=group.querySelector('path.diagram-wire-color')
    const matrix=path.getScreenCTM()
    for(const f of [0.5,0.25,0.75,0.1,0.9]) {
      const p=path.getPointAtLength(path.getTotalLength()*f).matrixTransform(matrix)
      if(group.contains(document.elementFromPoint(p.x,p.y))) return {x:p.x,y:p.y}
    }
    return null
  })
  expect(endpointOnScreen,'wire selection must be a real screen hit').not.toBeNull()
  await page.mouse.click(endpointOnScreen.x,endpointOnScreen.y)
  await clickWithoutScroll(page,page.getByRole('button',{name:'Xóa dây '+wireId,exact:true}))
  await expect(gndWire).toHaveCount(0)
  await page.locator('.freestyle-extra-trigger').evaluateAll(menus => menus.forEach(menu => { menu.open = true }))
  await clickWithoutScroll(page,page.getByRole('button',{name:'Hoàn tác dây',exact:true}))
  await expect(gndWire).toHaveCount(1)
  await noVerticalScroll(page)
  await page.locator('.lesson-file-menu').evaluate(menu => { menu.open = true })
  const project=page.getByRole('textbox',{name:'Tên project cần lưu'})
  expect((await hit(project)).hit).toBe(true)
  await project.fill('Bàn LED kiểm thử · 0,8 Hz')
  await clickWithoutScroll(page,page.getByRole('button',{name:'Lưu project',exact:true}))
  await expect(page.locator('.lesson-file-menu')).toContainText('Đã lưu bản sao')
  await noVerticalScroll(page)
  await page.goto('/app/projects')
  const saved=page.locator('.saved-project-card').filter({hasText:'Bàn LED kiểm thử · 0,8 Hz'})
  await expect(saved).toContainText('4 dây')
  await saved.getByRole('button',{name:'Mở bản sao',exact:true}).click()
  await expect(page.locator('.builder-code textarea').first()).toHaveValue(code)
})

test('Free workspace and representative mounted specialist tools keep functional focus and route boundaries',async ({page}, info) => {
  test.setTimeout(90000)
  await page.setViewportSize({width:1366,height:768})
  await page.route('**/api/local-tools/**', route => route.fulfill({status:404,body:'not available'}))
  await page.goto(free)
  await clickWithoutScroll(page,page.getByRole('button',{name:'Dựng mạch mẫu',exact:true}))
  expect((await actualDiagram(page,'free')).width).toBeGreaterThan(720)
  await clickWithoutScroll(page,page.getByRole('button',{name:'▶ Chạy',exact:true}))
  await clickWithoutScroll(page,page.getByRole('button',{name:'Dạng sóng',exact:true}))
  await expect(page.locator('.tw-free-trace path.freestyle-wave-path').first()).toHaveAttribute('d',/V18.*V54|V54.*V18/,{timeout:20000})
  await expect(page.locator('.tw-free-trace .freestyle-wave-channel svg').first()).toBeInViewport({ratio:0.45})
  await noVerticalScroll(page)
  await page.screenshot({path:info.outputPath('free-running-1366.png')})
  for(const path of ['/app/tools/spice','/app/components?lab=motion&model=gear']) {
    await page.goto(path)
    await expect(page.locator('main > .technical-workbench')).toBeVisible()
    await expect(page.getByRole('button',{name:'Hiện điều hướng',exact:true})).toBeVisible()
    await expect(page.locator('.workspace-sidebar')).toBeHidden()
    await noVerticalScroll(page)
  }
  await page.goto('/app/components')
  await expect(page.locator('.workspace-sidebar')).toBeVisible()
  await expect(page.getByRole('button',{name:'Hiện điều hướng',exact:true})).toBeHidden()
})



for (const [width,height] of [[1366,768],[1440,900]]) {
  test(`Uno R3 R8/R11 do not push real circuit, code, or Run off screen at ${width}×${height}`,async ({page}, info) => {
    test.setTimeout(80000)
    await page.setViewportSize({width,height})
    await page.route('**/api/local-tools/**', route => route.fulfill({status:404,body:'not available'}))
    await page.goto('/app/lab/freestyle?board=arduino-uno-r3&sample=blink')
    await clickWithoutScroll(page,page.getByRole('button',{name:'Dựng mạch mẫu',exact:true}))
    // Contact notes are folded until the learner opens them; opening must not cover the circuit either.
    await clickWithoutScroll(page,page.locator('.bench-board-notes > summary'))
    const r8=page.getByRole('region',{name:'Tiếp điểm Arduino R8'})
    const r11=page.getByRole('region',{name:'Tiếp điểm Uno R11'})
    await expect(r8).toContainText('R8 · 18 tiếp điểm hàn/test')
    await expect(r8.locator('.freestyle-contact-state')).toContainText('không phải GPIO')
    await expect(r11).toContainText('R11 · 12 tiếp điểm theo vành đồng')
    await expect(r11.locator('.freestyle-contact-state')).toContainText('không thêm GPIO')
    const rootOverflow=()=>page.locator('.freestyle-bench').evaluate(bench => bench.scrollHeight-bench.clientHeight)
    const init=await actualDiagram(page,'free')
    expect(await rootOverflow()).toBe(0)
    const rows=await page.locator('.freestyle-contact-summary').evaluateAll(items => items.reduce((sum,e)=>sum+e.getBoundingClientRect().height,0))
    expect(rows).toBeLessThan(100)
    expect(init.exposed).toBeGreaterThan(230)
    const code=page.getByRole('textbox',{name:'Mã nguồn Arduino C++'})
    expect((await hit(code)).hit,'Uno code needs a true center hit').toBe(true)
    const checks = [[r8,'Không tự cấp nguồn, reset, USB hoặc đóng jumper.'],[r11,'Tâm lỗ là vị trí logic của dây, không phải mặt đồng.']]
    for (const [panel, fullText] of checks) {
      const body=panel.locator('.freestyle-contact-detail-body')
      await expect(body).toBeHidden()
      await clickWithoutScroll(page,panel.locator('summary').first())
      await expect(body).toBeVisible()
      await expect(body).toContainText(fullText)
      expect(await actualDiagram(page,'free')).toEqual(init)
      await noVerticalScroll(page)
      await clickWithoutScroll(page,panel.locator('summary').first())
      await expect(body).toBeHidden()
    }
    await clickWithoutScroll(page,page.getByRole('button',{name:'▶ Chạy',exact:true}))
    await clickWithoutScroll(page,page.getByRole('button',{name:'Dạng sóng',exact:true}))
    await expect(page.locator('.tw-free-trace [data-wave-pin="13"] path.freestyle-wave-path')).toHaveAttribute('d',/V18.*V54|V54.*V18/,{timeout:25000})
    await expect(page.locator('.tw-free-trace [data-wave-pin="13"] svg')).toBeInViewport({ratio:0.35})
    const running=await actualDiagram(page,'free')
    expect(await rootOverflow()).toBe(0)
    expect(running.exposed).toBeGreaterThan(150)
    expect((await hit(code)).hit).toBe(true)
    await noVerticalScroll(page)
    await page.screenshot({path:info.outputPath('uno-r3-running-'+width+'.png')})
    console.log(JSON.stringify({width,height,rows,init,running,code:await hit(code)}))
    await clickWithoutScroll(page,page.getByRole('button',{name:'■ Dừng',exact:true}))
  })
}
