import { expect, test } from '@playwright/test'

test.use({ locale: 'vi-VN' })

for (const width of [375, 1440]) {
  test('decimal comma uses the same LED calculation and SPICE values as a point at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/tools/electronics-calculators')
    const supply = page.locator('#calc-led-supply')
    const led = page.locator('[aria-labelledby="calc-led-title"]')
    for (const raw of ['2.2', '2,2']) {
      await supply.fill('')
      await supply.pressSequentially(raw)
      await expect(supply).toHaveValue(raw)
      await expect(led.locator('.electronics-result strong')).toHaveText('20 Ω')
    }
    await led.locator('.electronics-spice-action').click()
    await expect(page).toHaveURL(/calculatorSpice=/)
    const handoff = JSON.parse(new URL(page.url()).searchParams.get('calculatorSpice'))
    expect(handoff.calculator).toBe('led')
    expect(handoff.netlist).toMatch(/^V1 VIN 0 DC 2\.2e\+0$/m)
    expect(handoff.netlist).toMatch(/^R1 VIN ANODE 2e\+1$/m)
  })
}

test('decimal comma works on every calculator; mixed separators never produce a result', async ({ page }) => {
  await page.goto('/app/tools/calculators')
  for (const [key, field, value] of [
    ['led', 'supply', '2.2'], ['adc', 'maximum', '3.1'],
    ['i2c', 'supply', '3.3'], ['rc', 'capacitance', '1.5'],
  ]) {
    const input = page.locator('#calc-' + key + '-' + field)
    const card = page.locator('[aria-labelledby="calc-' + key + '-title"]')
    const result = card.locator('.electronics-result')
    await input.fill(value)
    const expected = await result.innerText()
    await input.fill(value.replace('.', ','))
    await expect(result).toHaveText(expected, { useInnerText: true })
    for (const invalid of ['2,2.0', '2,,2', '0x10', '', '-1']) {
      await input.fill(invalid)
      await expect(input).toHaveAttribute('aria-invalid', 'true')
      await expect(result).toHaveCount(0)
    }
    await input.fill(value)
    await expect(result).toHaveText(expected, { useInnerText: true })
  }
})
