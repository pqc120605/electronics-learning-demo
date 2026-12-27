import { expect, test } from '@playwright/test'
import { fileURLToPath } from 'node:url'

const viewports = [
  {width:1280,height:720}, {width:1366,height:768}, {width:1440,height:900},
  {width:390,height:844},
]
const entries = [
  ['/app/tools/spice', 'tw-spice', 2],
  ['/tools/sketch', 'tw-sketch', 2],
  ['/app/tools/firmware', 'tw-hex', 3],
  ['/app/components?lab=motion&model=crank', 'tw-motion', 3],
  ['/learn/digital-lab?lab=lcd', 'tw-digital', 3],
  ['/app/robot-simulation', 'tw-robot', 2],
]
async function shot(page, name) {
  if (process.env.MM_TECH_SHOTS === '1') {
    const url = new URL('../.tmp/agent-checks/technical-tools/' + name + '.png', import.meta.url)
    await page.screenshot({ path: fileURLToPath(url) })
  }
}
const regions = page => page.locator('.tw-panes > .tw-pane')
const inspectPane = async (page, name) => {
  const strip = page.locator('.tw-switch')
  if (await strip.isVisible()) await strip.getByRole('button',{name,exact:true}).click()
  await expect(page.locator('.tw-panes').getByRole('region',{name,exact:true})).toBeVisible()
}
test.beforeEach(async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen',
    JSON.stringify({freestyle:1,components:1,'digital-lab':1,firmware:1,sketch:1,spice:1})))
})

async function visibleArt(locator) {
  await expect(locator).toBeVisible()
  const view = await locator.evaluate(el => {
    const r=el.getBoundingClientRect(), pane=el.closest('.tw-pane').getBoundingClientRect()
    return { top:Math.round(r.top), bottom:Math.round(r.bottom), paneTop:Math.round(pane.top), paneBottom:Math.round(pane.bottom), height:Math.round(r.height) }
  })
  expect(view.height).toBeGreaterThan(100)
  expect(view.top).toBeGreaterThanOrEqual(view.paneTop)
  expect(view.bottom).toBeLessThanOrEqual(view.paneBottom+1)
  console.log('VISIBLE',await locator.evaluate(el=>el.tagName),JSON.stringify(view))
}

async function dimensions(page, paneCount) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
  })
  const view = await page.evaluate(() => {
    const doc = document.scrollingElement, root = document.querySelector('.site-scroll'), page = document.querySelector('.technical-workbench')
    const panes = [...page.querySelectorAll('.tw-pane')].filter(el => el.getClientRects().length)
    return {
      documentY:doc.scrollHeight-doc.clientHeight, docX:doc.scrollWidth-doc.clientWidth, unusedWidth:root.clientWidth-page.clientWidth,
      shellY:root.scrollHeight-root.clientHeight, routeY:page.scrollHeight-page.clientHeight,
      panes:panes.map(el => ({id:el.dataset.pane, height:Math.round(el.clientHeight), width:Math.round(el.clientWidth), end: Math.ceil(el.getBoundingClientRect().bottom), scroll:el.scrollHeight-el.clientHeight, overflow:getComputedStyle(el).overflowY})),
      viewport:innerHeight,
    }
  })
  expect(view.documentY).toBeLessThanOrEqual(1)
  expect(view.docX).toBeLessThanOrEqual(1)
  expect(view.unusedWidth).toBeLessThanOrEqual(2)
  expect(view.shellY).toBeLessThanOrEqual(1)
  expect(view.routeY).toBeLessThanOrEqual(1)
  expect(view.panes).toHaveLength(paneCount)
  for (const p of view.panes) {
    expect(p.height).toBeGreaterThanOrEqual(96)
    expect(p.width).toBeGreaterThanOrEqual(100)
    expect(p.end).toBeLessThanOrEqual(view.viewport+1)
    expect(p.overflow).toBe('auto')
  }
  return view
}

for(const viewport of viewports) test('no page scroll; mounted independent workbenches at '+viewport.width+'×'+viewport.height, async ({page}) => {
  await page.setViewportSize(viewport)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  for(const [primary,id,n]of entries){
    const route = viewport.width===390 && id==='tw-spice' ? '/tools/spice' : primary
    await page.goto(route,{waitUntil:'domcontentloaded'})
    await expect(page.locator('.technical-workbench.'+id)).toBeVisible()
    await expect(regions(page)).toHaveCount(n)
    const medium=viewport.width<=1080
    const parsed=await dimensions(page,medium?1:n)
    const scrollable=regions(page).filter({visible:true})
    for (const el of await scrollable.all()) {
      const p=await el.evaluate(node=>{
        const old=node.scrollTop
        node.scrollTop=node.scrollHeight
        const r={range:node.scrollHeight-node.clientHeight,bottom:node.scrollTop}
        node.scrollTop=old
        return r
      })
      if(p.range>1) expect(p.bottom).toBeGreaterThan(0)
    }
    if(medium){
      const buttons=page.locator('.tw-switch button')
      const first = buttons.first()
      await first.focus()
      await first.press('End')
      await expect(buttons.last()).toBeFocused()
      await expect(buttons.last()).toHaveAttribute('aria-pressed','true')
      await dimensions(page,1)
    } else await expect(page.locator('.tw-switch')).toBeHidden()
    if (!medium && id==='tw-spice') {
      await page.getByRole('combobox',{name:'Bắt đầu từ ví dụ'}).selectOption('rc')
      await page.getByRole('button',{name:'Chạy SPICE',exact:true}).click()
      await expect(page.getByRole('heading',{name:'Mô phỏng hoàn tất'})).toBeVisible({timeout:30000})
      await dimensions(page,2)
      await page.getByRole('combobox',{name:'Tín hiệu trên đồ thị'}).selectOption('v(out)')
      await page.locator('.tw-pane[data-pane="results"]').evaluate(el=>{el.scrollTop=0})
      await visibleArt(page.locator('.spice-probe-map svg'))
      await visibleArt(page.locator('.spice-plot svg'))
      if (viewport.width===1366) await shot(page,'Mach-Mo-Ban-SPICE-1366')
    }
    if (!medium && id==='tw-motion') {
      await page.getByRole('button',{name:'Khám phá 3D'}).click()
      await expect(page.locator('.ms-kin canvas')).toBeVisible()
      await expect.poll(() => page.locator('.ms-kin canvas').evaluate(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(n=>n!==0))).toBe(true)
      await expect(page.locator('.ms-meters')).toContainText('67,082')
      await dimensions(page,3)
      await visibleArt(page.locator('.ms-kin canvas'))
      if (viewport.width===1366) await shot(page,'Mach-Mo-Co-Cau-3D-1366')
    }
    console.log('FIT',viewport.width,route,JSON.stringify(parsed))
  }
  expect(errors).toEqual([])
})

test('SPICE laptop: editable netlist, actual transient, probe cursor, CSV and KiCad netlist', async ({page}) => {
  await page.setViewportSize({width:1366,height:768})
  await page.goto('/app/tools/spice')
  await page.getByRole('combobox',{name:'Bắt đầu từ ví dụ'}).selectOption('rc')
  console.log('SPICE FLOW loaded rc')
  const editor=page.getByRole('textbox',{name:'Netlist SPICE'})
  await expect(editor).toBeVisible()
  const reference=await editor.inputValue()
  expect(reference).toContain('.tran')
  await page.getByRole('button',{name:'Chạy SPICE',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Mô phỏng hoàn tất'})).toBeVisible({timeout:30000})
  await dimensions(page,2)
  await page.getByRole('group', { name: /Sơ đồ nút và nhánh/ }).getByRole('button',{name:/^C1 /}).press('Enter')
  const at=page.getByRole('slider',{name:/Chọn điểm dữ liệu/})
  await at.fill('0')
  console.log('SPICE FLOW selected C1')
  const signal=page.locator('.spice-probe-readout'), start=await signal.innerText()
  await at.fill('90')
  await expect(signal).not.toHaveText(start)
  const sample=await signal.textContent()
  await inspectPane(page,'Netlist & bài đo')
  await expect(editor).toHaveValue(reference)
  const details = page.getByText('Nhập netlist KiCad từ schematic hoặc PCB',{exact:true})
  await details.click()
  await expect(page.getByText('Nhập netlist XML từ KiCad Eeschema',{exact:true})).toBeVisible()
  await inspectPane(page,'Kết quả & con trỏ đo')
  await expect(signal).toHaveText(sample)
  const saved=page.waitForEvent('download')
  await page.getByRole('button',{name:/Tải CSV/}).click()
  expect((await saved).suggestedFilename()).toMatch(/\.csv$/)
  console.log('SPICE FLOW exported CSV')
  await inspectPane(page,'Netlist & bài đo')
  await page.getByLabel('Chọn netlist KiCad XML',{exact:true}).setInputFiles({
    name:'audit-divider.xml', mimeType:'application/xml',
    buffer:Buffer.from('<export version="E"><components><comp ref="R1"><value>1k</value></comp><comp ref="R2"><value>1k</value></comp><comp ref="V1"><value>5V</value></comp></components><nets><net code="1" name="VIN"><node ref="V1" pin="1"/><node ref="R1" pin="1"/></net><net code="2" name="OUT"><node ref="R1" pin="2"/><node ref="R2" pin="1"/></net><net code="3" name="GND"><node ref="V1" pin="2"/><node ref="R2" pin="2"/></net></nets></export>'),
  })
  await expect(page.locator('.spice-kicad-preview')).toBeVisible()
  console.log('SPICE FLOW parsed KiCad XML')
  await page.getByRole('button',{name:'Dùng netlist tương đương trong editor'}).click()
  await expect(editor).toHaveValue(/R1 N002 N001 1k\nR2 N001 0 1k\nV1 N002 0 DC 5/i)
  await page.getByRole('button',{name:'Chạy SPICE',exact:true}).click()
  await expect(page.getByRole('button',{name:/^Nút n001: 2,5 V$/i})).toBeVisible({timeout:20000})
  await expect(page.getByRole('button',{name:/^Nút n002: 5 V$/i})).toBeVisible()
  await expect(page.getByRole('button',{name:/^R1 giữa nút n002 và n001: 2,5 mA,/i})).toBeVisible()
})

test('laptop sketch workspace shows edited code and real Serial and trace', async ({page}) => {
  await page.setViewportSize({width:1366,height:768})
  await page.goto('/tools/sketch')
  const code=page.getByLabel('Mã nguồn Arduino C++')
  const input=await code.inputValue()
  await code.fill(input.replace('LED: BAT','KIEM THU: BAT'))
  await page.getByRole('button',{name:'▶ Chạy'}).click()
  await expect(page.getByLabel('Đầu ra Serial')).toContainText('KIEM THU: BAT')
  await expect(page.locator('.sketch-analyzer')).toBeVisible()
  await inspectPane(page,'Mã nguồn')
  await expect(code).toHaveValue(/KIEM THU: BAT/)
  await inspectPane(page,'Serial, chân & dạng sóng')
  await expect(page.getByLabel('Đầu ra Serial')).toContainText('KIEM THU: BAT')
  await shot(page,'Mach-Mo-Sketch-Serial-1366')
  await page.getByRole('button',{name:/Dừng/}).click()
  await dimensions(page,2)
})

async function firmwarePointer(page, control, label, press = true) {
  const box = await control.evaluate(el => {
    const r = el.getBoundingClientRect(), pane = el.closest('.tw-pane')
    const x = r.left + r.width / 2, y = r.top + r.height / 2
    const p = pane?.getBoundingClientRect()
    const hit = document.elementFromPoint(x, y)
    return { x, y, top: Math.round(r.top), bottom: Math.round(r.bottom),
      hit: el === hit || el.contains(hit),
      onscreen: r.top >= (p?.top ?? 0) && r.bottom <= (p?.bottom ?? innerHeight) + 1
        && r.left >= (p?.left ?? 0) && r.right <= (p?.right ?? innerWidth) + 1 && r.bottom <= innerHeight,
      paneScroll: pane?.scrollTop ?? 0, pageScroll: document.scrollingElement.scrollTop }
  })
  console.log('HEX POINTER', page.viewportSize().width, label, JSON.stringify(box))
  expect(box, label).toMatchObject({ hit:true, onscreen:true, paneScroll:0, pageScroll:0 })
  if (press) await page.mouse.click(box.x, box.y)
}

for (const viewport of viewports.slice(0,3)) {
  test(`HEX first screen ${viewport.width}: actuate AVR and Pico without pane scroll`, async ({page}) => {
    await page.setViewportSize(viewport)
    await page.goto(viewport.width === 1440 ? '/tools/firmware-hex' : '/app/tools/firmware')
    await expect(page.locator('.technical-workbench.tw-hex')).toBeVisible()
    await dimensions(page,3)
    const hex = page.getByRole('region',{name:'Nạp AVR · HEX',exact:true})
    const pico = page.getByRole('region',{name:'Pico · UF2',exact:true})
    const file = hex.locator('.firmware-tool-file')
    const run = hex.getByRole('button',{name:'Chạy thử',exact:true})
    const confirm = hex.getByRole('checkbox',{name:/Tôi xác nhận HEX/})
    const board = hex.getByRole('combobox',{name:/Chọn board đích/})
    const sample = hex.getByRole('button',{name:'Nạp HEX biên dịch từ Arduino IDE',exact:true})
    if (viewport.width === 1280) {
      const chooser = page.waitForEvent('filechooser')
      await firmwarePointer(page,file,'AVR local file')
      await (await chooser).setFiles(fileURLToPath(new URL('../public/firmware/atmega328p-d13-blink.hex', import.meta.url)))
      await expect(file).toContainText('atmega328p-d13-blink.hex')
      await expect(confirm).toBeVisible()
      await expect(run).toBeDisabled()
    } else {
      await firmwarePointer(page,file,'AVR local file',false)
    }
    await firmwarePointer(page,sample,'AVR Arduino IDE sample')
    await expect(file).toContainText('arduino-uno-d13-blink.hex')
    await expect(confirm).toBeVisible()
    await expect(run).toBeDisabled()
    await firmwarePointer(page,board,'AVR board',false)
    await firmwarePointer(page,confirm,'AVR explicit confirmation')
    await expect(confirm).toBeChecked()
    if (viewport.width === 1280 && process.env.MM_HEX_FIT_SHOTS === '1') {
      await page.screenshot({path:fileURLToPath(new URL('../.tmp/agent-checks/firmware-actions/Mach-Mo-HEX-1280.png',import.meta.url))})
    }
    await firmwarePointer(page,run,'AVR Run')
    const result = page.locator('.firmware-avr-frame')
    const csv = page.getByRole('button',{name:'Tải trace D13 · CSV'})
    await expect(result).toContainText(/D13: (HIGH|LOW)/)
    await expect(csv).toBeVisible()
    await firmwarePointer(page,pico.locator('.rp2040-file'),'Pico local UF2',false)
    await firmwarePointer(page,pico.getByRole('button',{name:'Nạp firmware Pico mẫu · nháy GP25'}),'Pico sample')
    const picoRun=pico.getByRole('button',{name:'Chạy trên RP2040',exact:true})
    await expect(picoRun).toBeEnabled()
    await firmwarePointer(page,picoRun,'Pico Run')
    await expect(pico.getByRole('region',{name:'Logic analyzer RP2040'})).toContainText('GP25')
    await expect(pico.getByText(/Bản này chưa nạp bootrom/)).toBeAttached()
    await expect(csv).toBeVisible()
    if (viewport.width === 1280) {
      const details = hex.getByRole('region',{name:'Chi tiết HEX và tài liệu'})
      await expect(details.getByRole('status')).toHaveText('Cấu trúc hợp lệ')
      const scope = details.locator('details.firmware-tool-note')
      const downloadHex = scope.getByRole('link',{name:'Tải HEX Arduino Uno'})
      const beforeScope = await run.boundingBox()
      await expect(scope).toHaveJSProperty('open',false)
      await scope.getByText('Phạm vi mô phỏng và tệp mẫu',{exact:true}).click()
      await expect(scope).toHaveJSProperty('open',true)
      await expect(scope.getByText(/không phải bằng chứng mô phỏng đầy đủ firmware/)).toBeVisible()
      await expect(downloadHex).toBeVisible()
      const [download] = await Promise.all([page.waitForEvent('download'),downloadHex.click()])
      expect(download.suggestedFilename()).toBe('arduino-uno-d13-blink.hex')
      expect(await download.failure()).toBeNull()
      await firmwarePointer(page,run,'AVR Run while metadata is open',false)
      expect(Math.abs((await run.boundingBox()).y-beforeScope.y)).toBeLessThanOrEqual(1)
    }
    await dimensions(page,3)
  })
}

test('HEX Stop stays reachable while either real worker starts at 1280', async ({page,context}) => {
  await page.setViewportSize({width:1280,height:720})
  await page.goto('/app/tools/firmware')
  const hex=page.getByRole('region',{name:'Nạp AVR · HEX',exact:true})
  const pico=page.getByRole('region',{name:'Pico · UF2',exact:true})
  await hex.getByRole('button',{name:'Nạp HEX biên dịch từ Arduino IDE',exact:true}).click()
  await firmwarePointer(page,hex.getByRole('checkbox',{name:/Tôi xác nhận HEX/}),'AVR explicit confirmation')
  await pico.getByRole('button',{name:'Nạp firmware Pico mẫu · nháy GP25'}).click()

  async function stopDuringStartup(workerUrl, start, stop, label) {
    let unblock
    let requested=false
    const gate=new Promise(resolve=>{unblock=resolve})
    // Delay the actual Worker module request; no fake worker or fabricated result.
    const hold=async route=>{requested=true;await gate;await route.continue().catch(()=>{})}
    await context.route(workerUrl,hold)
    try {
      await firmwarePointer(page,start,label+' Run')
      await expect.poll(()=>requested).toBe(true)
      await expect(stop).toBeEnabled()
      await firmwarePointer(page,stop,label+' Stop')
    } finally {
      unblock()
      await context.unroute(workerUrl,hold)
    }
    await expect(stop).toHaveCount(0)
    await expect(start).toBeEnabled()
  }
  await stopDuringStartup(/\/avr8js\.worker(?:\.ts|-[\w-]+\.js)(?:\?|$)/,
    hex.getByRole('button',{name:'Chạy thử',exact:true}),page.getByRole('button',{name:'Dừng AVR',exact:true}),'AVR')
  await stopDuringStartup(/\/rp2040\.worker(?:\.ts|-[\w-]+\.js)(?:\?|$)/,
    pico.getByRole('button',{name:'Chạy trên RP2040',exact:true}),pico.getByRole('button',{name:'Dừng',exact:true}),'Pico')
  await expect(page.locator('.firmware-avr-frame')).toHaveCount(0)
  // RP2040 can publish its first 10 ms chunk before it handles the queued stop.
  const picoReadout=pico.locator('.simulation-avr-state')
  if (await picoReadout.count()) {
    const ms=Number((await picoReadout.innerText()).match(/([\d.]+) ms mô phỏng/)?.[1])
    expect(ms).toBeGreaterThan(0)
    expect(ms).toBeLessThanOrEqual(20)
    console.log('PICO STOP simulated ms',ms)
  }
})

test('HEX laptop: Uno validation, actual D13 trace, Pico UF2 and preserved prior AVR result', async ({page}) => {
  await page.setViewportSize({width:1366,height:768})
  await page.goto('/app/tools/firmware')
  await page.getByRole('button',{name:'Nạp HEX biên dịch từ Arduino IDE'}).click()
  const run=page.getByRole('button',{name:'Chạy thử',exact:true})
  await expect(run).toBeDisabled()
  await page.getByRole('checkbox',{name:/Tôi xác nhận HEX/}).check()
  await run.click()
  await expect(page.locator('.firmware-avr-frame')).toContainText(/D13: (HIGH|LOW)/)
  await expect(page.getByRole('button',{name:'Tải trace D13 · CSV'})).toBeVisible()
  await inspectPane(page,'Pico · UF2')
  await page.getByRole('button',{name:'Nạp firmware Pico mẫu · nháy GP25'}).click()
  await page.getByRole('button',{name:'Chạy trên RP2040'}).click()
  await expect(page.locator('.rp2040-panel')).toContainText('Logic analyzer · 1 kênh GPIO',{timeout:30000})
  await expect(page.locator('.rp2040-panel')).toContainText('GP25')
  await shot(page,'Mach-Mo-AVR-va-Pico-1366')
  await inspectPane(page,'D13 & Serial')
  await expect(page.getByRole('button',{name:'Tải trace D13 · CSV'})).toBeVisible()
  await dimensions(page,3)
})

test('laptop model: genuine ngspice parity at 10%, fault selection and read-only round trip', async ({page}) => {
  await page.setViewportSize({width:1366,height:768})
  await page.goto('/app/components?lab=motion&board=esp32-devkit')
  await page.evaluate(()=>localStorage.setItem('machmo-freestyle-v1','tool-workspace-unmodified'))
  await inspectPane(page,'Thông số')
  await page.getByRole('slider',{name:'Vị trí cần gạt'}).fill('10')
  await page.getByRole('slider',{name:'Trần PWM trong code'}).fill('10')
  await expect(page.locator('.ms-meters')).toContainText('410')
  await inspectPane(page,'Kiểm tra & nguồn')
  await page.getByRole('button',{name:'Chạy ngspice DC'}).click()
  await expect(page.locator('.ms-trial [role=status]')).toContainText('ADC 410 → PWM 1/255',{timeout:30000})
  await inspectPane(page,'Thông số')
  await page.getByRole('slider',{name:'Vị trí cần gạt'}).fill('51')
  await page.getByRole('slider',{name:'Trần PWM trong code'}).fill('255')
  await page.getByRole('radio',{name:'Hở LED'}).check()
  await inspectPane(page,'Kiểm tra & nguồn')
  await page.getByRole('button',{name:/Mở bản xem mạch/}).click()
  await expect(page).toHaveURL(/\/app\/lab\/freestyle#s=1\./)
  await page.goBack()
  await inspectPane(page,'Mô hình & số đo')
  await expect(page.locator('.ms-meters')).toContainText('2.088')
  await expect(page.locator('.ms-meters')).toContainText('130 /255')
  await expect(page.locator('.ms-meters dd').last()).toHaveText('0 mA')
  expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe('tool-workspace-unmodified')
  await dimensions(page,3)
})

test('concept labs preserve real exercise state when opening instructions; regular catalog stays a page', async ({page}) => {
  await page.setViewportSize({width:1366,height:768})
  await page.goto('/learn/digital-lab?lab=lcd')
  await page.getByRole('button',{name:'Quét bus I²C ảo'}).click()
  await expect(page.getByRole('region',{name:'Gửi chữ tới LCD qua I²C'}).getByRole('status')).toContainText('0x27')
  await inspectPane(page,'Hướng dẫn & nguồn')
  await page.getByText('Phạm vi của model',{exact:true}).click()
  await inspectPane(page,'Thực hành')
  await expect(page.getByRole('region',{name:'Gửi chữ tới LCD qua I²C'}).getByRole('status')).toContainText('0x27')
  await page.goto('/app/robot-simulation')
  await page.getByRole('button',{name:'Thử tình huống chướng ngại vật'}).click()
  await expect(page.getByRole('status',{name:'Trạng thái robot ảo'})).toContainText('Dừng trước chướng ngại vật')
  await inspectPane(page,'Các bước & giới hạn')
  await page.getByRole('button',{name:'Hoàn thành: Gặp chướng ngại vật',exact:true}).click()
  await expect(page.locator('.robot-completion')).toContainText('1/3')
  await inspectPane(page,'Sân thử ảo')
  await expect(page.getByRole('status',{name:'Trạng thái robot ảo'})).toContainText('Dừng trước chướng ngại vật')
  await page.goto('/components')
  await expect(page.getByRole('heading',{name:'Kho linh kiện',exact:true})).toBeVisible()
  await expect(page.locator('.technical-workbench')).toHaveCount(0)
  expect(await page.evaluate(()=>document.querySelector('.site-scroll').scrollHeight-document.querySelector('.site-scroll').clientHeight)).toBeGreaterThan(10)
})

test('phone scroll gesture reaches lower tools inside the pane without moving the page', async ({browser,baseURL}) => {
  const context = await browser.newContext({ baseURL, hasTouch:true, isMobile:true, viewport:{width:390,height:844} })
  try {
    const page=await context.newPage()
    await page.goto('/tools/spice')
    await page.getByRole('combobox',{name:'Bắt đầu từ ví dụ'}).selectOption('divider')
    const advanced=page.getByText('Nhập netlist KiCad từ schematic hoặc PCB',{exact:true})
    await advanced.click()
    const pane=page.getByRole('region',{name:'Netlist & bài đo',exact:true})
    await pane.evaluate(el=>{el.scrollTop=0})
    const box=await pane.boundingBox()
    const session=await context.newCDPSession(page)
    const x=box.x+5, y=box.y+Math.min(box.height-25,205)
    const touch=(type,point)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y:point}]})
    await touch('touchStart',y)
    for(const n of [22,45,72,96,116]) await touch('touchMove', y-n)
    await touch('touchEnd',0)
    await expect.poll(()=>pane.evaluate(el=>el.scrollTop)).toBeGreaterThan(12)
    expect(await page.evaluate(()=>document.scrollingElement.scrollTop)).toBe(0)
    await page.getByText('Nhập netlist XML từ KiCad Eeschema',{exact:true}).scrollIntoViewIfNeeded()
    await dimensions(page,1)
  } finally { await context.close() }
})
