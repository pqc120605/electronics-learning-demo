import { expect, test } from '@playwright/test'

const restoredBlinkBoards = [
  'adafruit-feather-esp32-s3-tft-5483', 'adafruit-feather-esp32-s3-5323',
  'stm32-nucleo', 'stm32-nucleo-f411re', 'stm32-nucleo-f446re', 'stm32-nucleo-l476rg',
  'arduino-uno-r4-minima', 'arduino-uno-r4-wifi', 'arduino-nano-esp32', 'arduino-nano-every',
]
const wires = page => page.locator('.freestyle-stage [data-diagram-wire]')
const build = page => page.getByRole('button', { name: 'Dựng mạch mẫu', exact: true })
const chooser = page => page.getByRole('combobox', { name: 'Mạch mẫu', exact: true })
const status = page => page.locator('[data-sample-compatibility]')
const open = (page, board) => page.goto('/app/lab/freestyle?board=' + board)
const saved = page => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))

for (const [index,board] of restoredBlinkBoards.entries()) {
  test(`Blink on ${board} includes every real 2D wire`, async ({page}) => {
    await page.setViewportSize([[1280,720],[1366,768],[1440,900]][index % 3].reduce((r,v,i)=>({...r,[i?'height':'width']:v}),{}))
    await open(page,board)
    await chooser(page).selectOption('blink')
    await expect(build(page)).toBeEnabled()
    await build(page).click()
    await expect(wires(page)).toHaveCount(4)
    await expect(status(page)).toContainText('2D 4/4')
    await expect(status(page)).toContainText('3D 4/4')
    await expect(page.locator('.breadboard-diagram-diagnostic').filter({hasText:/không vẽ dây|thiếu vị trí/})).toHaveCount(0)
    await expect.poll(async () => JSON.parse(await saved(page) || '{}').doc?.wires?.length ?? 0).toBe(4)
  })
}

test('XIAO S3 approved R1 previews preserve the draft until each verified build', async ({page},info) => {
  await page.setViewportSize({width:1366,height:768})
  await open(page,'seeed-xiao-esp32-s3')
  await build(page).click()
  await expect(wires(page)).toHaveCount(4)
  await expect.poll(async () => JSON.parse(await saved(page) || '{}').doc?.wires?.length ?? 0).toBe(4)
  const original = await saved(page)
  for (const id of ['dual-led','ultrasonic','seg-display']) {
    await chooser(page).selectOption(id)
    await expect(build(page)).toBeEnabled()
    await expect(page.locator('#freestyle-sample-help')).toHaveCount(0)
    expect(await saved(page)).toEqual(original)
    await expect(wires(page)).toHaveCount(4)
  }
  await chooser(page).selectOption('ultrasonic')
  await page.getByText('Mạch & tệp', { exact: true }).click()
  await page.getByRole('button',{name:'Khám phá mạch mẫu',exact:true}).click()
  const catalog = page.getByRole('dialog',{name:'Khám phá mạch mẫu'})
  await catalog.getByRole('searchbox').fill('sieu am')
  await expect(catalog.getByRole('heading',{name:'Siêu âm đo khoảng cách'})).toBeVisible()
  await expect(catalog.getByText(/2D 9\/9 · 3D 9\/9/)).toBeVisible()
  await expect(catalog.getByText(/R1 chỉ minh họa đấu nối/)).toBeVisible()
  await page.screenshot({path:info.outputPath('xiao-verified-preview.png')})
  await catalog.getByRole('button',{name:'Đóng',exact:true}).click()
  expect(await saved(page)).toEqual(original)
  for (const [id,count,tokens] of [['dual-led',7,['D5','D0']],['ultrasonic',9,['D0','D1']],['seg-display',9,['D0','D1','D3']]]) {
    await chooser(page).selectOption(id)
    await build(page).click()
    await expect.poll(async () => JSON.parse(await saved(page)).sampleId).toBe(id)
    await expect(wires(page)).toHaveCount(count)
    const state = JSON.parse(await saved(page))
    expect(state.code.match(/\bD\d+\b/g)).toEqual(tokens)
    expect(state.doc.wires.map(w => w.id).sort()).toEqual((await wires(page).evaluateAll(list => list.map(el => el.dataset.diagramWire))).sort())
    await expect(status(page)).toContainText('2D ' + count + '/' + count + ' · 3D ' + count + '/' + count)
  }
})

test('guided HC-SR04 opens its own circuit, with the ECHO divider, and no Blink fallback', async ({page}) => {
  await page.setViewportSize({width:1280,height:720})
  await page.goto('/app/lab?guided=1&lesson=ultrasonic-distance&board=esp32-devkit')
  await page.getByRole('button',{name:'Lắp dây · breadboard',exact:true}).click()
  await expect(page.locator('[data-diagram-part="sonar-1"]')).toBeVisible()
  const wires=page.locator('[data-diagram-wire]')
  await expect(wires).toHaveCount(8)
  for (const pin of ['trig','echo','v5','gnd']) await expect(page.locator('[data-diagram-wire][aria-label*="board-1:'+pin+'"]').first()).toBeAttached()
  await expect(page.getByText('1 kΩ',{exact:true}).first()).toBeVisible()
  await expect(page.getByText('2 kΩ',{exact:true}).first()).toBeVisible()
  await expect(page.getByRole('button',{name:'Lắp mạch · 3D',exact:true})).toBeEnabled()
  await expect(page.getByRole('button',{name:'Mạch lắp thử · logic',exact:true})).toBeEnabled()
  await page.getByRole('button',{name:'Sơ đồ nguyên lý',exact:true}).click()
  await expect(page.getByRole('button',{name:'Sơ đồ nguyên lý',exact:true})).toHaveAttribute('aria-pressed','true')
})

test('ESP32 supported Blink runs without a stale start instruction', async ({page}) => {
  await page.setViewportSize({width:1440,height:900})
  await open(page,'esp32-devkit')
  await build(page).click()
  await expect(wires(page)).toHaveCount(4)
  const run = page.getByRole('button',{name:/^▶ Chạy/}).first()
  await expect(run).toBeEnabled()
  await run.click()
  await expect(page.locator('.freestyle-workbar')).toContainText('Dừng')
  await expect(status(page)).toContainText('2D 4/4')
  await expect(page.getByText(/Đã dựng mạch mẫu.*Bấm.*Chạy/)).toHaveCount(0)
})



test('Pico HC-SR04 opens with nine real 2D wires and preserves the same nine 3D connections', async ({page}) => {
  await page.setViewportSize({width:1366,height:768})
  await open(page,'raspberry-pi-pico')
  await chooser(page).selectOption('ultrasonic')
  await build(page).click()
  const layout2d = page.getByRole('button',{name:'Lắp mạch 2D',exact:true})
  await expect(layout2d).toHaveAttribute('aria-pressed','true')
  await expect(wires(page)).toHaveCount(9)
  await expect(status(page)).toContainText('2D 9/9 · 3D 9/9')
  await expect(page.locator('.freestyle-stage [data-unrouted-wire]')).toHaveCount(0)
  const trigger = page.locator('.freestyle-stage [data-diagram-wire="w5"]')
  await expect(trigger).toHaveAccessibleName(/board:trig nối bb1:8e/)
  const clickPoint = await trigger.evaluate(group => {
    const path = group.querySelector('.diagram-wire-color')
    const matrix = path?.getScreenCTM()
    if (!matrix) return null
    for (let i = 1; i < 20; i++) {
      const point = path.getPointAtLength(path.getTotalLength() * i / 20).matrixTransform(matrix)
      if (document.elementFromPoint(point.x, point.y)?.closest('[data-diagram-wire]') === group) return {x:point.x,y:point.y}
    }
    return null
  })
  expect(clickPoint).not.toBeNull()
  await page.mouse.click(clickPoint.x, clickPoint.y)
  await expect(trigger).toHaveClass(/is-selected/)
  const before = JSON.parse(await saved(page)).doc.wires
  expect(before.find(wire => wire.id === 'w5')).toMatchObject({
    from:{kind:'pin', partId:'board', pinId:'trig'}, to:{kind:'hole', holeId:'bb1:8e'},
  })
  await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click()
  await expect(page.locator('.freestyle-stage canvas').first()).toBeVisible()
  await expect(status(page)).toContainText('2D 9/9 · 3D 9/9')
  expect(JSON.parse(await saved(page)).doc.wires).toEqual(before)
})

test('Uno to ESP32 pristine sonar keeps the actual level-shifted sample instead of old-board pins', async ({page}) => {
  await page.setViewportSize({width:1440,height:900})
  await open(page,'arduino-uno-r3')
  await chooser(page).selectOption('ultrasonic')
  await build(page).click()
  await expect(wires(page)).toHaveCount(5)
  const esp = page.locator('input[type=radio][name=freestyle-board][value=esp32-devkit]')
  // The shelf folds away once a sample is built, so the circuit gets the room.
  await page.getByRole('button', { name: 'Mở kệ' }).click()
  await esp.check()
  await expect(wires(page)).toHaveCount(9)
  await expect(status(page)).toContainText('2D 9/9 · 3D 9/9')
  await expect.poll(async () => JSON.parse(await saved(page) || '{}').boardId).toBe('esp32-devkit')
})

test('A1 Uno DHT11 HEX controls are hit-testable before wheel and real firmware produces an update', async ({page},info) => {
  await page.setViewportSize({width:1366,height:768})
  await page.goto('/app/lab/freestyle?fixture=a1-dht11')
  const controls = page.locator('[data-a1-quick-actions=true]')
  const load = controls.getByRole('button',{name:'Mở firmware Uno đã biên dịch'})
  const run = controls.getByRole('button',{name:'Chạy HEX cùng mạch'})
  async function clickInFirstScreen(button) {
    await expect(button).toBeVisible()
    const hit = await button.evaluate(el => {
      const box = el.getBoundingClientRect(), x = (box.left+box.right)/2, y = (box.top+box.bottom)/2
      return {x,y,hit:el.contains(document.elementFromPoint(x,y)),scroll:el.closest('.tw-free-inspector')?.scrollTop ?? 0}
    })
    expect(hit.hit,JSON.stringify(hit)).toBe(true)
    expect(hit.scroll).toBe(0)
    await page.mouse.click(hit.x,hit.y)
  }
  await clickInFirstScreen(load)
  await expect(run).toBeEnabled()
  await page.screenshot({path:info.outputPath('a1-1366-ready.png')})
  await clickInFirstScreen(run)
  await expect.poll(async () => Number(await page.locator('[data-coupled-events]').getAttribute('data-coupled-events'))).toBeGreaterThan(0)
  await expect(page.getByLabel('Đầu ra Serial')).toContainText('DHT11 230 dC 550 dRH OK')
  await expect(controls.getByRole('link',{name:'Tải mã nguồn Arduino',includeHidden:true})).toHaveAttribute('href','/firmware/uno-peripherals-a1/dht11.ino')
})
