import { expect, test } from '@playwright/test'

test('sample schematics expose real named terminals, no placeholder, no draft mutation', async ({page}) => {
  await page.setViewportSize({width:1366,height:768})
  await page.goto('/app/lab/freestyle?board=esp32-devkit')
  for (const [sample, symbols] of [
    ['ultrasonic', ['ultrasonic','battery']], ['servo-pulse', ['servo']], ['motor', ['dc-motor']], ['relay-led', ['relay']],
  ]) {
    await page.getByRole('combobox', {name:'Mạch mẫu',exact:true}).selectOption(sample)
    await page.getByRole('button', {name:'Dựng mạch mẫu',exact:true}).click()
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1')).doc)
    await expect.poll(async () => (await stored()).parts.some(p => p.type === symbols[0])).toBe(true)
    const before = await stored()
    await page.getByRole('button',{name:'Sơ đồ (Schematic)',exact:true}).click()
    const view = page.locator('.freestyle-stage .circuit-schematic-v2')
    await expect(view).toBeVisible()
    await expect(view.locator('.circuit-symbol-unsupported')).toHaveCount(0)
    for (const type of symbols) {
      await expect(view.locator('[data-symbol-type="' + type + '"]').first()).toBeVisible()
    }
    if (sample === 'ultrasonic') {
      const id = before.parts.find(p => p.type === 'ultrasonic').id
      for (const pin of ['trig','echo','vcc','gnd']) {
        const terminal = view.locator('[data-pin-key="' + id + ':' + pin + '"]')
        await expect(terminal).toHaveAccessibleName(new RegExp(pin, 'i'))
        await terminal.locator('circle').click()
      }
    }
    await page.getByRole('button',{name:'Lắp mạch 2D',exact:true}).click()
    expect(await stored()).toEqual(before)
  }
})


test('KW11: pick COM, NO and NC on the 2D illustration and the 3D canvas', async ({page}) => {
  await page.setViewportSize({width:1366,height:768})
  await page.goto('/app/components?component=limit-switch')
  const visual = page.locator('.component-visual').filter({has:page.getByRole('button',{name:'Mặt trên 2D',exact:true})}).first()
  await visual.getByRole('button',{name:'Mặt trên 2D',exact:true}).click()
  const model = page.locator('.component-visual').filter({has:page.locator('.component-visual-pins')}).first()
  await model.locator('.component-top-plane img').evaluate(img => img.decode())
  await expect(model.locator('.component-top-pin')).toHaveCount(3)
  const select = model.locator('.component-visual-pins select')
  const ids = ['com','no','nc']
  for (const id of ids) {
    const pin = model.locator('.component-top-pin[aria-label^="Chọn chân ' + id.toUpperCase() + '"]')
    await pin.click()
    await expect(pin).toHaveAttribute('aria-pressed','true')
    await expect(select).toHaveValue(id)
  }
  await model.getByRole('button',{name:'Xem mô hình 3D',exact:true}).click()
  const canvas = model.locator('.component-model-viewer canvas')
  await canvas.scrollIntoViewIfNeeded()
  const marker = model.locator('.component-model-marker')
  for (const id of ids) {
    await select.selectOption(id)
    await expect(marker).toBeVisible()
    const point = await marker.boundingBox()
    await select.selectOption('')
    await expect(marker).toBeHidden()
    await canvas.scrollIntoViewIfNeeded()
    await page.mouse.click(point.x + point.width / 2, point.y + point.height / 2)
    await expect(select).toHaveValue(id)
  }
})
