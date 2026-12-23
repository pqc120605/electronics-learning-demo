import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1, components: 1 }))
  })
})

test('catalog entry, model selection, search and old routes', async ({ page }) => {
  await page.goto('/components')
  await page.getByRole('link', { name: /Mô hình & tín hiệu/ }).first().click()
  await expect(page.getByRole('heading', { level: 1, name: 'Mô hình & tín hiệu' })).toBeVisible()
  await page.getByText('Tìm trong kho', { exact: true }).click()
  await page.getByRole('searchbox', { name: 'Tìm mô hình' }).fill('thanh rang')
  await page.getByRole('button', { name: 'Bánh răng → thanh răng' }).click()
  await expect(page.getByRole('combobox', { name: 'Chọn mô hình' })).toHaveValue('rack')
  await page.goto('/components?component=led')
  await expect(page.getByRole('heading', { name: /LED 5 mm/ })).toBeVisible()
  await page.getByRole('link', { name: /Biến trở → ADC/ }).first().click()
  await expect(page.locator('.ms-meters')).toContainText('512')
})

test('SPICE solver returns actual transient RC and RL points and loaded DC divider result', async ({ page }) => {
  await page.goto('/components?lab=motion&model=rc-charge')
  for (const [id, parameter, next] of [['rc-charge', 'Điện dung', '22'], ['rl-current', 'Độ tự cảm', '220'], ['divider']]) {
    await page.getByRole('combobox', { name: 'Chọn mô hình' }).selectOption(id)
    await expect(page.locator('.ms-bay-head h2')).toHaveText((await page.locator('option[value="' + id + '"]').textContent()).trim())
    if (next) {
      await page.getByRole('slider', { name: 'Thời gian theo τ' }).fill('5')
      await expect(page.locator('.ms-trial')).toContainText('Đồ thị đang xem công thức tại 5τ')
    }
    for (const value of next ? [null, next] : [null]) {
      if (value) await page.getByRole('slider', { name: parameter }).fill(value)
      await page.getByRole('button', { name: next ? 'Chạy ngspice tại 1τ' : 'Chạy ngspice DC' }).click()
      const receipt = page.locator('.ms-trial [role="status"]')
      await expect(receipt).toContainText('Trong dung sai', { timeout: 30000 })
      if (next) await expect(receipt).toContainText('ngspice tại 1τ')
      if (id === 'rc-charge') {
        await expect(receipt).toContainText('3,161 V')
        await expect(receipt).toContainText('× 10⁻⁵')
        await expect(page.locator('.ms-meters')).toContainText('4,966 V')
      }
      console.log(id, value, await page.locator('.ms-trial [role="status"]').innerText())
    }
  }
})

test('board-specific solver DC replay, stale result clearing and live fault isolation', async ({ page }) => {
  await page.goto('/app/components?lab=motion')
  for (const id of ['arduino-uno-r3','esp32-devkit']) {
    await page.getByRole('combobox', { name: 'Board dùng để chạy' }).selectOption(id)
    await page.getByRole('button', { name: 'Chạy ngspice DC' }).click()
    await expect(page.locator('.ms-trial [role="status"]')).toContainText('Đưa điện áp SPICE vào sketch', { timeout: 30000 })
    console.log(id, await page.locator('.ms-trial [role="status"]').innerText())
    await page.getByRole('slider', { name: 'Vị trí cần gạt' }).fill('100')
    await expect(page.locator('.ms-trial')).toHaveCount(0)
    await expect(page.locator('.ms-meters')).toContainText('255')
    const faults = page.getByRole('group', {name:/Thử hở dây/})
    await faults.getByRole('radio', {name:'Hở ADC'}).check()
    await expect(page.locator('.ms-meters')).toContainText('Không xác định')
    await faults.getByRole('radio', {name:'Hở LED'}).check()
    await expect(faults.getByRole('radio', {name:'Hở ADC'})).not.toBeChecked()
    await expect(faults.getByRole('radio', {checked:true})).toHaveCount(1)
    await expect(page.locator('.ms-meters')).not.toContainText('Không xác định')
    await expect(page.locator('.ms-meters dd').last()).toContainText('0 mA')
    await faults.getByRole('radio', {name:'Bình thường'}).check()
    await expect(page.locator('.ms-meters dd').last()).not.toHaveText('0 mA')
    await page.locator('.ms-bay-head button').click()
    await expect(faults.getByRole('radio', {name:'Bình thường'})).toBeChecked()
    await expect(page.getByRole('slider',{name:'Vị trí cần gạt'})).toHaveValue('50')
  }
})

test('read-only transfer preserves existing draft, chosen board and modified interpreted code', async ({ page }) => {
  await page.goto('/app/components?lab=motion&board=esp32-devkit&model=servo-pulse')
  await page.evaluate(() => localStorage.setItem('machmo-freestyle-v1', 'sentinel-before-copy'))
  await page.getByRole('slider', { name: 'Độ rộng xung đặt' }).fill('1700')
  await expect(page.locator('.ms-meters')).toContainText('126')
  await page.getByRole('button', { name: /Mở bản xem mạch 2D/ }).click()
  await expect(page).toHaveURL(/\/app\/lab\/freestyle#s=1\./)
  await expect(page.locator('.freestyle-bench')).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe('sentinel-before-copy')
})

test('unknown model and board never fall through to a working Uno', async ({ page }) => {
  for (const suffix of ['model=missing', 'board=invalid']) {
    await page.goto('/components?lab=motion&' + suffix)
    await expect(page.locator('.ms-lab [role="alert"]')).toContainText('chưa hỗ trợ')
    await expect(page.locator('.ms-bench')).toHaveCount(0)
  }
})

for (const width of [320, 390, 1440]) test('every model renders, keyboard controllable, no page overflow at ' + width, async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.setViewportSize({ width, height: 860 })
  await page.goto('/components?lab=motion')
  const select = page.getByRole('combobox', { name: 'Chọn mô hình' })
  await expect(select.locator('option')).toHaveCount(16)
  const ids = await select.locator('option').evaluateAll(list => list.map(option => option.value))
  expect(ids).toHaveLength(16)
  for (const id of ids) {
    await select.selectOption(id)
    await expect(page.locator('.ms-plot svg[role=img]')).toBeVisible()
    await expect(page.locator('.ms-meters')).not.toContainText(/NaN|Infinity/)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), id).toBeLessThanOrEqual(1)
    expect(await page.locator('.ms-lab').evaluate(el => el.scrollWidth - el.clientWidth), id).toBeLessThanOrEqual(1)
  }
  await select.selectOption('gear')
  await expect(page.locator('.ms-bay-head h2')).toHaveText('Cặp bánh răng ngoài')
  if (width <= 1080) await page.locator('.tw-switch').getByRole('button', { name: 'Thông số', exact: true }).click()
  const angle = page.getByRole('slider', { name: 'Góc trục vào' })
  await angle.focus()
  await angle.press('ArrowRight')
  await expect(angle).toHaveValue('95')
  await page.getByRole('button', { name: 'Quét một lượt' }).click()
  await expect.poll(async () => Number(await angle.inputValue())).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Dừng quét' }).click()
  expect(errors).toEqual([])
})

test('E3 real ngspice: ADC threshold parity before and after half-step, at 10-bit and 12-bit; actual PWM ceilings', async ({page}) => {
  for (const [board,bits,levels] of [['esp32-devkit',12,[[9,10],[10,10],[10,20],[10,100],[10,250],[10,255],[11,10]]],
    ['arduino-uno-r3',10,[[49,100],[50,10],[50,100],[50,255],[51,100]]]]) {
    await page.goto('/components?lab=motion&model=pot-dimmer&board='+board)
    for (const [level,cap] of levels) {
      await page.getByRole('slider',{name:'Vị trí cần gạt'}).fill(String(level))
      await page.getByRole('slider',{name:'Trần PWM trong code'}).fill(String(cap))
      await page.getByRole('button',{name:'Chạy ngspice DC'}).click()
      const stats = page.locator('.ms-meters'), receipt = page.locator('.ms-trial [role=status]')
      const max = 2 ** bits - 1, adc = Math.round(level * max / 100), pwm = Math.floor(adc * cap / max)
      await expect(stats.locator('dd').nth(1)).toHaveText(adc.toLocaleString('vi-VN'))
      await expect(stats.locator('dd').nth(2)).toContainText(pwm+' /255')
      await expect(receipt).toContainText('Trong dung sai', {timeout:30000})
      await expect(receipt).toContainText('ADC '+adc+' → PWM '+pwm+'/255')
      await expect(receipt).not.toContainText('mã ADC lệch')
      console.log('E3',board,level,cap,await receipt.innerText())
    }
  }
})

test('E7 restores ESP32 51% / 7-wire open LED after Back and reload, without touching other model, board, route or tab', async ({page,browser,baseURL}) => {
  const url = '/app/components?lab=motion&model=pot-dimmer&board=esp32-devkit'
  await page.goto(url)
  await page.evaluate(() => localStorage.setItem('machmo-freestyle-v1','untouched-E7'))
  const pot = page.getByRole('slider',{name:'Vị trí cần gạt'}), meters = page.locator('.ms-meters')
  await pot.fill('51')
  await page.getByRole('radio',{name:'Hở LED'}).check()
  const confirm = async () => {
    await expect(page.getByRole('combobox',{name:'Board dùng để chạy'})).toHaveValue('esp32-devkit')
    await expect(pot).toHaveValue('51')
    await expect(page.getByRole('radio',{name:'Hở LED'})).toBeChecked()
    await expect(meters).toContainText('2.088')
    await expect(meters).toContainText('130 /255')
    await expect(meters.locator('dd').last()).toHaveText('0 mA')
    await expect(page.getByText(/Code và Serial · 7 dây/)).toBeVisible()
    expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe('untouched-E7')
  }
  await confirm()
  await page.getByRole('button',{name:/Mở bản xem mạch 2D/}).click()
  await expect(page).toHaveURL(/\/app\/lab\/freestyle#s=1\./)
  await expect(page.locator('.freestyle-bench')).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/board=esp32-devkit/)
  await confirm()
  await page.reload(); await confirm()
  const context = await browser.newContext({baseURL})
  try {
    const other = await context.newPage()
    await other.goto(url)
    await expect(other.getByRole('slider',{name:'Vị trí cần gạt'})).toHaveValue('50')
    await expect(other.getByRole('radio',{name:'Bình thường'})).toBeChecked()
  } finally { await context.close() }
  await page.goto(url.replace('/app',''))
  await expect(pot).toHaveValue('50')
  await expect(page.getByRole('radio',{name:'Bình thường'})).toBeChecked()
  await page.goto(url.replace('esp32-devkit','arduino-uno-r3'))
  await expect(pot).toHaveValue('50')
  await page.getByRole('combobox',{name:'Board dùng để chạy'}).selectOption('esp32-devkit')
  await expect(page.getByRole('radio',{name:'Bình thường'})).toBeChecked()
  await page.goto(url); await confirm()
})

test('E7 restores servo 3D camera, selected linkage and modified code through read-only copy, Back and reload', async ({page}) => {
  await page.goto('/app/components?lab=motion&model=servo-pulse&board=esp32-devkit')
  await page.getByRole('slider',{name:'Độ rộng xung đặt'}).fill('1700')
  await page.getByRole('button',{name:'Khám phá 3D'}).click()
  await page.locator('.ms-kin canvas').press('ArrowRight')
  await page.getByRole('button',{name:'Phóng to'}).click()
  await page.getByRole('button',{name:'Con trượt',exact:true}).click()
  const assertState = async () => {
    await expect(page.getByRole('slider',{name:'Độ rộng xung đặt'})).toHaveValue('1700')
    await expect(page.getByRole('button',{name:'Khám phá 3D'})).toHaveAttribute('aria-pressed','true')
    await expect(page.getByRole('button',{name:'Con trượt',exact:true})).toHaveAttribute('aria-pressed','true')
    await expect(page.locator('.ms-angle')).toContainText('Ngang 36° · Dọc 34° · 120%')
    await expect(page.locator('.ms-meters')).toContainText('126')
  }
  await assertState()
  await page.getByRole('button',{name:/Mở bản xem mạch 2D/}).click()
  await expect(page).toHaveURL(/\/app\/lab\/freestyle#s=1\./)
  await page.goBack()
  await assertState()
  await page.reload()
  await assertState()
  await page.getByRole('button',{name:'Đặt lại thí nghiệm'}).click()
  await expect(page.getByRole('slider',{name:'Độ rộng xung đặt'})).toHaveValue('1500')
  await expect(page.getByRole('button',{name:'Sơ đồ 2D'})).toHaveAttribute('aria-pressed','true')
  await page.getByRole('button',{name:'Khám phá 3D'}).click()
  await expect(page.locator('.ms-angle')).toContainText('Ngang 24° · Dọc 34° · 100%')
})
