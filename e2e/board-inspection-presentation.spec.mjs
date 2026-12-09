import{test,expect}from'@playwright/test'
const sourceBoard='ESP32-S2-DevKitC-1-N8R2'
const fields=[['model-sw1','Nút BOOT','SW1'],['model-sw2','Nút RESET','SW2'],['model-j2','J2 · micro-USB tới cầu USB–UART',''],['model-j4','J4 · micro-USB native ESP32-S2','']]
const expected=(name,reference)=>`${name} trên ${sourceBoard}.${reference?' · '+reference:''} · Vai trò có nguồn đối chiếu. · Đối chiếu đúng mã board và tài liệu hãng trước khi đấu mạch thật.`
test.beforeEach(async({context,page})=>{
 await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort())
 await page.route('**/api/local-tools/**',r=>r.fulfill({status:404}))
})

async function accessibilityFor(page, context) {
  const ax = await context.newCDPSession(page)
  return async selector => {
    const { root } = await ax.send('DOM.getDocument')
    const { nodeId } = await ax.send('DOM.querySelector', { nodeId: root.nodeId, selector })
    expect(nodeId, selector).toBeGreaterThan(0)
    const { nodes } = await ax.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false })
    return { role: nodes[0].role?.value, description: nodes[0].description?.value ?? '' }
  }
}

test('Chromium exposes the confirmed component details through a stable status in both bench views', async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 980 })
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  const readAccessibility = await accessibilityFor(page, context)
  const switchTo = mode => page.getByRole('button', { name: `Lắp mạch ${mode}`, exact: true }).click()
  await page.goto('/build/freestyle?board=esp32-s2-devkitc-1')
  const draft = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  await expect.poll(draft).toBeTruthy()
  const original = await draft()
  for (const mode of ['2D', '3D']) {
    if (mode === '3D') await switchTo(mode)
    const view = mode === '2D' ? '.breadboard-diagram' : '.freestyle-assembly'
    const pickerSelector = `${view} .freestyle-feature-list select`
    const status = page.locator(view).getByRole('status', { name: 'Lựa chọn linh kiện trên board' })
    const originalStatus = await status.elementHandle({ timeout: 5000 })
    const picker = page.locator(pickerSelector)
    await picker.locator('xpath=ancestor::details').locator('summary').click()
    await picker.selectOption('model-sw1')
    const boot = await readAccessibility(pickerSelector)
    expect(boot.role).toBe('combobox')
    expect(boot.description).toMatch(/Nút BOOT.*Vai trò có nguồn đối chiếu/)
    await expect(status).toContainText('Nút BOOT')
    await picker.selectOption('model-sw2')
    const reset = await readAccessibility(pickerSelector)
    expect(reset.role).toBe('combobox')
    expect(reset.description).toMatch(/Nút RESET.*Vai trò có nguồn đối chiếu/)
    await expect(status).toContainText('Nút RESET')
    expect(await status.evaluate((current, original) => current === original, originalStatus)).toBe(true)
  }
  expect(await draft()).toBe(original)
})

test('Chromium exposes why a Blue Pill contact is inspection-only in both bench views', async ({ page, context }) => {
  const readAccessibility = await accessibilityFor(page, context)
  await page.setViewportSize({ width: 1440, height: 980 })
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  await page.goto('/build/freestyle?board=stm32-blue-pill-f103')
  for (const mode of ['2D', '3D']) {
    if (mode === '3D') {
      await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
      await page.locator('.freestyle-assembly .freestyle-pin-list summary').first().click()
    }
    const selector = mode === '2D' ? '.breadboard-diagram-svg [data-circuit-endpoint="board:aux-j4-1"]'
      : '.freestyle-assembly button[data-pin-key="board:aux-j4-1"]'
    const pin = page.locator(selector)
    await pin.focus()
    await expect(pin).toBeFocused()
    const description = await readAccessibility(selector)
    expect(description.role).toBe('button')
    expect(description.description).toMatch(/chỉ để tra cứu vì tín hiệu chưa được xác minh/)
  }
})

for (const width of [375, 1440]) test(`bench search filters the CAD list without clearing the selected component at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 375 ? 812 : 980 })
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  await page.goto('/build/freestyle?board=esp32-s2-devkitc-1')
  const draft = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  await expect.poll(draft).toBeTruthy()
  const before = await draft()
  for (const mode of ['2D', '3D']) {
    if (mode === '3D') await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
    const host = mode === '2D' ? page.locator('.breadboard-diagram') : page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    const panel = host.locator('.freestyle-feature-list')
    await panel.locator('summary').press('Enter')
    const search = panel.getByRole('searchbox', { name: 'Tìm linh kiện trên board' })
    await expect(search).toBeVisible({ timeout: 3000 })
    const picker = panel.getByRole('combobox')
    const allOptions = await picker.locator('option').count()
    expect(allOptions).toBeGreaterThan(4)
    await search.fill('nut boot sw1')
    await expect(picker.locator(':scope > option')).toHaveCount(2)
    await expect(picker.locator('option[value="model-sw1"]')).toHaveCount(1)
    await picker.selectOption('model-sw1')
    const selected = host.getByRole('status', { name: 'Lựa chọn linh kiện trên board' })
    await expect(selected).toContainText('Nút BOOT')
    await search.fill('nut reset sw2')
    await expect(picker.locator(':scope > option')).toHaveCount(2)
    await expect(picker.locator('optgroup option[value="model-sw1"]')).toHaveCount(1)
    await expect(picker).toHaveValue('model-sw1')
    await search.fill('khong-co-linh-kien-xyz')
    await expect(panel.getByRole('status')).toContainText('Không tìm thấy linh kiện phù hợp')
    await expect(picker).toHaveValue('model-sw1')
    await search.fill('')
    await expect(picker.locator('option')).toHaveCount(allOptions)
    await expect(picker).toHaveValue('model-sw1')
    await expect.poll(draft).toBe(before)
  }
})

test('bench search finds the exact Nano Every part number in both views', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 980 })
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  await page.goto('/build/freestyle?board=arduino-nano-every')
  for (const mode of ['2D', '3D']) {
    if (mode === '3D') await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
    const host = mode === '2D' ? page.locator('.breadboard-diagram') : page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    const panel = host.locator('.freestyle-feature-list')
    await panel.locator('summary').press('Enter')
    const search = panel.getByRole('searchbox', { name: 'Tìm linh kiện trên board' })
    const picker = panel.getByRole('combobox')
    await search.fill('BSS138PS 115')
    await expect(panel.getByRole('status')).toHaveText('2 mục phù hợp')
    await expect(picker.locator('option[value="model-q1"], option[value="model-q2"]')).toHaveCount(2)
    await search.fill('BSS138PS 115 Q2')
    await expect(panel.getByRole('status')).toHaveText('1 mục phù hợp')
    await expect(picker.locator(':scope > option')).toHaveCount(2)
    await picker.selectOption('model-q2')
    await expect(host.getByRole('status', { name: 'Lựa chọn linh kiện trên board' })).toContainText('Q2 · BSS138PS,115')
  }
})

for (const width of [375, 1440]) test(`closing an inspection returns keyboard focus to the CAD controls at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 375 ? 812 : 980 })
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  await page.goto('/build/freestyle?board=esp32-s2-devkitc-1')
  const draft = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  await expect.poll(draft).toBeTruthy()
  const before = await draft()
  const twoD = page.locator('.breadboard-diagram')
  const threeD = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  const switchTo = mode => page.getByRole('button', { name: `Lắp mạch ${mode}`, exact: true }).click()
  const marker = twoD.locator('[data-board-feature-2d="model-sw1"]').first()
  const summary = view => view.locator('.freestyle-feature-list > summary')
  const picker = view => view.locator('.freestyle-feature-list select')

  async function closeInspection(view, buttonName, cardSelector, expectedFocus) {
    const close = view.getByRole('button', { name: buttonName, exact: true })
    await expect(close).toBeVisible()
    await close.focus()
    await expect(close).toBeFocused()
    await close.press('Enter')
    await expect(view.locator(cardSelector)).toHaveCount(0)
    await expect(expectedFocus).toBeFocused({ timeout: 2000 })
  }

  await expect(marker).toBeVisible()
  await marker.press('Enter')
  await closeInspection(twoD, 'Đóng thông tin trên board', '[data-board-feature-info]', summary(twoD))
  await summary(twoD).press('Enter')
  await picker(twoD).selectOption('model-sw2')
  await closeInspection(twoD, 'Đóng thông tin trên board', '[data-board-feature-info]', picker(twoD))
  await expect(picker(twoD)).toHaveValue('')

  await picker(twoD).selectOption('model-sw1')
  await switchTo('3D')
  await closeInspection(threeD, 'Đóng thông tin linh kiện3D', '[data-board-feature-3d]', summary(threeD))
  await summary(threeD).press('Enter')
  await picker(threeD).selectOption('model-sw2')
  await closeInspection(threeD, 'Đóng thông tin linh kiện3D', '[data-board-feature-3d]', picker(threeD))
  await expect(picker(threeD)).toHaveValue('')
  await expect.poll(draft).toBe(before)
})

for(const width of[375,1440])test(`inspection prose keeps facts once in real2D3D at${width}`,async({page},info)=>{
 test.setTimeout(90000)
 await page.setViewportSize({width,height:1000})
 await page.addInitScript(()=>localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1})))
 await page.goto('/build/freestyle?board=esp32-s2-devkitc-1')
 await expect(page.locator('[data-board-feature-2d="model-sw1"]').first()).toBeAttached({timeout:25000})
 const before=await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))
 for(const[id,name,reference]of fields){
  const target=page.locator(`[data-board-feature-2d="${id}"]`).first()
  await expect(target.locator('title')).toHaveText(expected(name,reference))
  await target.focus();const aside=page.locator('[data-board-feature-info]')
  await expect(aside).toContainText(expected(name,reference));expect((await aside.textContent()).split(name).length-1).toBe(1)
 }
 await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click()
 const host=page.getByRole('region',{name:'Lắp mạch 3D'})
 await expect(host.locator('canvas')).toBeVisible();await expect(host.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model',{timeout:30000})
 await host.locator('.freestyle-feature-list summary').click();const choose=host.getByRole('combobox',{name:'Chọn linh kiện hoặc nhóm CAD3D',exact:true})
 for(const[id,name,reference]of fields){await choose.selectOption(id);const aside=host.locator(`[data-board-feature-3d="${id}"]`);await expect(aside).toContainText(expected(name,reference));expect((await aside.textContent()).split(name).length-1).toBe(1);await expect(host.locator('[data-selected-feature-actions]')).toHaveAttribute('data-selected-feature-actions',id)}
 expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(before)
 await page.screenshot({path:info.outputPath('readable-inspection.png'),fullPage:true})
})

for (const width of [375, 1440]) test(`an explicitly inspected board component follows 2D and 3D at ${width}px`, async ({ page }) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 })
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  await page.goto('/build/freestyle?board=esp32-s2-devkitc-1')
  const bench = page.locator('.freestyle-bench')
  const feature = id => bench.locator(`[data-board-feature-2d="${id}"]`).first()
  await expect(feature('model-sw1')).toBeAttached({ timeout: 25000 })
  const draft = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  const before = await draft()
  const switchTo = mode => bench.getByRole('button', { name: `Lắp mạch ${mode}`, exact: true }).click()

  await feature('model-sw1').press('Enter')
  const aside2D = bench.locator('[data-board-feature-info]')
  await expect(aside2D).toHaveAttribute('data-board-feature-info', 'model-sw1')
  await feature('model-sw2').focus()
  await expect(aside2D).toHaveAttribute('data-board-feature-info', 'model-sw2')
  await switchTo('3D')
  const scene = bench.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  await expect(scene.locator('[data-selected-feature-actions]')).toHaveAttribute('data-selected-feature-actions', 'model-sw1', { timeout: 12000 })
  await expect(scene.locator('[data-board-feature-3d="model-sw1"]')).toContainText('Nút BOOT')

  await scene.locator('.freestyle-feature-list summary').click()
  await scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true }).selectOption('model-j4')
  await switchTo('2D')
  await expect(aside2D).toHaveAttribute('data-board-feature-info', 'model-j4')
  await expect(aside2D).toContainText('J4 · micro-USB native ESP32-S2')
  expect(await draft()).toBe(before)
  await bench.getByRole('button', { name: 'Đóng thông tin trên board', exact: true }).click()
  await switchTo('3D')
  await expect(scene.locator('[data-selected-feature-actions]')).toHaveCount(0)
  expect(await draft()).toBe(before)
})

test('2D inspection returns to the keyboard-focused component when the pointer leaves', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  await page.goto('/build/freestyle?board=esp32-s2-devkitc-1')
  const bench = page.locator('.freestyle-bench')
  const boot = bench.locator('[data-board-feature-2d="model-sw1"]').first()
  const reset = bench.locator('[data-board-feature-2d="model-sw2"]').first()
  const aside = bench.locator('[data-board-feature-info]')
  await expect(boot).toBeAttached({ timeout: 25000 })
  const before = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))

  await boot.focus()
  await expect(aside).toHaveAttribute('data-board-feature-info', 'model-sw1')
  await reset.hover()
  await expect(boot).toBeFocused()
  await expect(aside).toHaveAttribute('data-board-feature-info', 'model-sw2')
  await page.mouse.move(3, 3)
  await expect(boot).toBeFocused()
  await expect(aside).toHaveAttribute('data-board-feature-info', 'model-sw1', { timeout: 3500 })

  await boot.press('Tab')
  await expect(boot).not.toBeFocused()
  await expect(aside).not.toHaveAttribute('data-board-feature-info', 'model-sw1')
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(before)
})

for (const width of [375, 1440]) test(`footprints without a body can be looked up directly in 2D at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 })
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  await page.goto('/build/freestyle?board=seeed-xiao-esp32c3')
  const bench = page.locator('.freestyle-bench')
  const diagram = bench.getByRole('region', { name: 'Mạch lắp thử nhìn từ trên xuống', exact: true })
  await expect(diagram.locator('[data-board-feature-2d="cad-q1"]')).toBeAttached({ timeout: 25000 })
  const saved = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))

  await diagram.getByText('Tra cứu linh kiện trên board', { exact: true }).click({ timeout: 5000 })
  const list = diagram.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD trong 2D', exact: true })
  const aside = diagram.locator('[data-board-feature-info]')
  const footprints = [
    ['cad-boot0', 'BOOT0', 'TD-1183SN-A3N-D1R'],
    ['cad-rst0', 'RST0', 'TD-1183SN-A3N-D1R'],
    ['cad-usb0', 'USB0', 'UBF31-0171'],
    ['cad-x4', 'X4', '40MHz/306011483'],
  ]
  for (const [id, reference, value] of footprints) {
    await list.selectOption(id)
    await expect(aside).toHaveAttribute('data-board-feature-info', id)
    await expect(aside).toContainText(reference)
    await expect(aside).toContainText(value)
    await expect(aside).toContainText('Chưa có thân 3D trong model nguồn')
    await expect(diagram.locator(`[data-board-feature-2d="${id}"]`)).toHaveCount(0)
  }
  const optionIds = picker => picker.locator('option').evaluateAll(options => options.map(option => option.value).filter(Boolean).sort())
  const ids2D = await optionIds(list)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 2)

  await bench.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  const scene = bench.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  await expect(scene.locator('[data-selected-feature-actions]')).toHaveAttribute('data-selected-feature-actions', 'cad-x4')
  await expect(scene.getByRole('button', { name: 'Phóng gần linh kiện', exact: true })).toBeDisabled()
  await scene.locator('.freestyle-feature-list summary').click()
  const list3D = scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true })
  await expect.poll(() => optionIds(list3D)).toEqual(ids2D)
  await bench.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).click()
  await expect(aside).toHaveAttribute('data-board-feature-info', 'cad-x4')
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(saved)
})

test('source lookup remains available in both views while board geometry is stalled or unavailable', async ({ page }) => {
  const response = Promise.withResolvers()
  const requested = Promise.withResolvers()
  const geometryUrl = /\/models\/(?:optimized\/)?seeed-xiao-esp32-c3(?:\.meshopt)?\.glb(?:\?|$)/
  await page.route(geometryUrl, async route => {
    requested.resolve()
    await response.promise
    await route.fulfill({ status: 503, body: 'Geometry unavailable in test' })
  })
  try {
    await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
    await page.goto('/build/freestyle?board=seeed-xiao-esp32c3', { waitUntil: 'domcontentloaded' })
    await requested.promise
    const bench = page.locator('.freestyle-bench')
    const diagram = bench.getByRole('region', { name: 'Mạch lắp thử nhìn từ trên xuống', exact: true })
    const aside = diagram.locator('[data-board-feature-info]')
    await diagram.getByText('Tra cứu linh kiện trên board', { exact: true }).click({ timeout: 6000 })
    const picker = diagram.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD trong 2D', exact: true })
    await picker.selectOption('cad-x4')
    await expect(aside).toContainText('40MHz/306011483')
    await expect(diagram.locator('[data-board-feature-2d]')).toHaveCount(0)
    const saved = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))

    response.resolve()
    await expect(diagram.getByRole('status').filter({ hasText: 'Chưa tải được hình học để chọn trực tiếp trên board' })).toBeVisible()
    await expect(aside).toHaveAttribute('data-board-feature-info', 'cad-x4')
    await bench.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
    const scene = bench.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    await expect(scene.locator('[data-board-feature-3d]')).toContainText('40MHz/306011483')
    await expect(scene.getByRole('button', { name: 'Phóng gần linh kiện', exact: true })).toBeDisabled()
    await scene.locator('.freestyle-feature-list summary').click()
    await scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true }).selectOption('cad-q1')
    await expect(scene.locator('[data-board-feature-3d]')).toHaveAttribute('data-board-feature-3d', 'cad-q1')
    await expect(scene.getByRole('button', { name: 'Phóng gần linh kiện', exact: true })).toBeDisabled()
    await page.unroute(geometryUrl)
    await bench.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).click()
    await expect(diagram.locator('[data-board-feature-2d="cad-q1"]').first()).toBeAttached({ timeout: 25000 })
    await expect(aside).toHaveAttribute('data-board-feature-info', 'cad-q1')
    expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(saved)
  } finally {
    response.resolve()
  }
})

for (const mode of ['2D', '3D']) {
  test(`retry board geometry in ${mode} without losing inspection or draft`, async ({ page }) => {
    let unavailable = true
    await page.route(/\/models\/(?:optimized\/)?seeed-xiao-esp32-c3(?:\.meshopt)?\.glb(?:\?|$)/, route =>
      unavailable ? route.fulfill({ status: 503, body: 'Geometry temporarily unavailable' }) : route.continue())
    await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
    await page.goto('/build/freestyle?board=seeed-xiao-esp32c3', { waitUntil: 'domcontentloaded' })
    const bench = page.locator('.freestyle-bench')
    if (mode === '3D') await bench.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
    const region = bench.getByRole('region', { name: mode === '2D' ? 'Mạch lắp thử nhìn từ trên xuống' : 'Lắp mạch 3D', exact: true })
    const details = region.locator('.freestyle-feature-list')
    await details.locator('summary').click()
    const picker = details.getByRole('combobox', { name: mode === '2D' ? 'Chọn linh kiện hoặc nhóm CAD trong 2D' : 'Chọn linh kiện hoặc nhóm CAD3D', exact: true })
    await picker.selectOption('cad-q1')
    await expect(picker).toHaveValue('cad-q1')
    const saved = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
    expect(saved).toBeTruthy()

    if (mode === '2D') await expect(region.getByRole('status').filter({ hasText: 'Chưa tải được hình học để chọn trực tiếp trên board' })).toBeVisible()
    else await expect(region.getByRole('status').filter({ hasText: 'Bạn vẫn có thể nối dây ở chế độ 2D' })).toBeVisible()
    const retry = region.getByRole('button', { name: 'Thử tải lại mô hình', exact: true })
    await expect(retry).toBeVisible({ timeout: 4000 })
    unavailable = false
    await retry.press('Enter')
    if (mode === '2D') await expect(region.locator('[data-board-feature-2d="cad-q1"]').first()).toBeAttached()
    else await expect(region.getByRole('button', { name: 'Phóng gần linh kiện', exact: true })).toBeEnabled()
    await expect(retry).toHaveCount(0)
    await expect(picker).toHaveValue('cad-q1')
    if (mode === '2D') await expect(picker).toBeFocused()
    else await expect(region.getByRole('button', { name: 'Xoay trái 3D' })).toBeFocused()
    expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(saved)
  })
}

test('3D inspection recovers after real WebGL context loss', async ({ page }) => {
  test.setTimeout(90000)
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  await page.goto('/build/freestyle?board=seeed-xiao-esp32c3')
  const bench = page.locator('.freestyle-bench')
  await bench.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  const scene = bench.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  const canvas = scene.locator('canvas')
  const zoom = scene.getByRole('button', { name: 'Phóng gần linh kiện', exact: true })
  const rotate = scene.getByRole('button', { name: 'Xoay trái 3D', exact: true })
  const draft = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  const before = await draft()
  expect(before).toBeTruthy()

  await scene.locator('.freestyle-feature-list summary').click()
  const picker = scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true })
  await picker.selectOption('cad-q1')
  await expect(zoom).toBeEnabled({ timeout: 25000 })

  await canvas.evaluate(element => {
    const gl = element.getContext('webgl2')
    const extension = gl?.getExtension('WEBGL_lose_context')
    if (!extension) throw new Error('Chrome does not expose WEBGL_lose_context for this test')
    element.webglLossTest = { gl, extension, restoredEvents: 0 }
    element.addEventListener('webglcontextrestored', () => { element.webglLossTest.restoredEvents += 1 })
    extension.loseContext()
  })
  await expect(scene.getByRole('alert')).toContainText('WebGL')
  await expect(zoom).toBeDisabled()
  await expect(rotate).toBeDisabled()
  await expect(picker).toHaveValue('cad-q1')
  await expect(scene.locator('[data-board-feature-3d="cad-q1"]')).toBeVisible()
  expect(await draft()).toBe(before)

  await canvas.evaluate(element => element.webglLossTest.extension.restoreContext())
  await expect.poll(() => canvas.evaluate(element => element.webglLossTest.restoredEvents)).toBe(1)
  await expect(scene.getByRole('alert')).toHaveCount(0)
  await expect(zoom).toBeEnabled({ timeout: 25000 })
  await expect(rotate).toBeEnabled()
  await zoom.click()
  await expect(picker).toHaveValue('cad-q1')
  expect(await draft()).toBe(before)
  await bench.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).click()
  await expect(bench.locator('[data-board-feature-info="cad-q1"]')).toBeVisible()
  expect(await draft()).toBe(before)
})


for (const { board, feature, front, width } of [
  { board: 'adafruit-qtpy-esp32-c3-5405', feature: 'cad-u2', front: 'cad-c8', width: 1440 },
  { board: 'adafruit-feather-esp32-s3-tft-5483', feature: 'cad-disp1', front: 'cad-r3', width: 375 },
]) {
  test('inspect source-backed underside components directly in 2D and 3D on ' + board, async ({ page }) => {
    test.setTimeout(90000)
    await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 })
    await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
    await page.goto('/build/freestyle?board=' + board)
    const bench = page.locator('.freestyle-bench')
    const diagram = bench.getByRole('region', { name: 'Mạch lắp thử nhìn từ trên xuống', exact: true })
    const body = id => diagram.locator('[data-board-feature-2d="' + id + '"]').first()
    await expect(body(front)).toBeAttached({ timeout: 30000 })
    const draft = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
    const before = await draft()
    expect(before).toBeTruthy()
    const bottom = diagram.getByRole('button', { name: 'Mặt dưới board', exact: true })
    await expect(bottom).toBeVisible()
    await expect(body(feature)).not.toBeAttached()
    const qtTopPad = diagram.locator('[data-circuit-endpoint="board:aux-conn1-1"]')
    if (width === 1440) await expect(qtTopPad).toBeAttached()
    await bottom.click()
    if (width === 1440) await expect(qtTopPad).toHaveCount(0)
    await expect(bottom).toHaveAttribute('aria-pressed', 'true')
    await expect(body(front)).not.toBeAttached()
    if (width === 1440) {
      await body(feature).hover()
      await expect(diagram.locator('[data-board-feature-info="' + feature + '"]')).toBeVisible()
    }
    await body(feature).press('Enter')
    await expect(diagram.locator('[data-board-feature-info="' + feature + '"]')).toBeVisible()
    await bench.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
    const scene = bench.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    await expect(scene.getByText('Đang nhìn từ dưới:', { exact: false })).toBeVisible({ timeout: 25000 })
    await expect(scene.locator('[data-board-feature-3d="' + feature + '"]')).toBeVisible()
    await expect(scene.getByRole('button', { name: 'Phóng gần linh kiện', exact: true })).toBeEnabled({ timeout: 25000 })
    await bench.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).click()
    await expect(bottom).toHaveAttribute('aria-pressed', 'true')
    await expect(body(feature)).toBeAttached()
    expect(await draft()).toBe(before)
  })
}


test('exact XIAO component details are accessible when only the inspection catalog module fails', async ({ page }) => {
  test.setTimeout(90000)
  let catalogFailures = 0
  await page.route(/\/src\/lib\/boardCatalogModels\.ts(?:\?|$)/, route => {
    catalogFailures++
    return route.fulfill({ status: 503, body: 'Inspection catalog unavailable' })
  })
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  await page.goto('/build/freestyle?board=seeed-xiao-esp32c3')
  const bench = page.locator('.freestyle-bench')
  const diagram = bench.getByRole('region', { name: 'Mạch lắp thử nhìn từ trên xuống', exact: true })
  await expect(diagram.locator('[data-board-art]')).toBeVisible({ timeout: 35000 })
  await expect.poll(() => catalogFailures, { timeout: 15000 }).toBeGreaterThan(0)
  const before = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  expect(before).toBeTruthy()

  const details = diagram.locator('.freestyle-feature-list')
  await details.locator('summary').click({ timeout: 5000 })
  await expect(details.getByRole('status')).toContainText('Đang dùng dữ liệu có sẵn của board')
  await expect(diagram.locator('[data-board-feature-2d="cad-c1"]').first()).toBeAttached({ timeout: 25000 })
  await details.getByRole('combobox').selectOption('cad-x4')
  await expect(diagram.locator('[data-board-feature-info="cad-x4"]')).toContainText('40MHz/306011483')
  await bench.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  await expect(bench.locator('[data-board-feature-3d="cad-x4"]')).toContainText('40MHz/306011483')
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(before)
})

test.describe('2D source inspection with touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 812 } })

  test('tapping a board component keeps the correct details across views', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
    await page.goto('/build/freestyle?board=esp32-s2-devkitc-1')
    const bench = page.locator('.freestyle-bench')
    const boot = bench.locator('[data-board-feature-2d="model-sw1"]').first()
    await expect(boot).toBeAttached({ timeout: 25000 })
    const before = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
    await boot.tap()
    const aside = bench.locator('[data-board-feature-info]')
    await expect(aside).toHaveAttribute('data-board-feature-info', 'model-sw1')
    await bench.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).tap()
    await expect(bench.locator('[data-selected-feature-actions]')).toHaveAttribute('data-selected-feature-actions', 'model-sw1')
    await expect(bench.locator('[data-board-feature-3d="model-sw1"]')).toContainText('Nút BOOT')
    await bench.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).tap()
    await expect(aside).toHaveAttribute('data-board-feature-info', 'model-sw1')
    expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(before)
  })
})
