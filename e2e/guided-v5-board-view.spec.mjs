import { expect, test } from '@playwright/test'

test('decorative bench lane cannot block ESP32-S3 GPIO9', async ({page, baseURL}) => {
  await page.route('http**/*', route => route.request().url().startsWith(baseURL + '/') ? route.continue() : route.abort())
  await page.setViewportSize({width:1366,height:768})
  await page.goto('/app/lab?lesson=button-led&guided=1&board=esp32-s3-devkitc-1')
  await page.getByRole('button', { name: 'Lắp dây · breadboard', exact: true }).click()
  await page.locator('.circuit-v2-preview-banner button').first().click()
  await page.locator('.diagram-board').first().evaluate(el => el.scrollIntoView({block:'center',behavior:'instant'}))
  const pin=page.locator('.diagram-board-pin-hit-target[aria-label*="GPIO9"],.diagram-board-pin-hit-target[aria-label*="GPIO 9"]').first()
  const point=await pin.evaluate(n=>{
    const q=new DOMPoint(n.cx.baseVal.value,n.cy.baseVal.value).matrixTransform(n.getScreenCTM())
    return {x:q.x,y:q.y,key:n.dataset.diagramEndpoint,hit:document.elementFromPoint(q.x,q.y)?.closest('[data-diagram-endpoint]')?.dataset.diagramEndpoint}
  })
  expect(point.hit).toBe(point.key)
  await page.mouse.click(point.x,point.y)
  await expect(pin).toHaveAttribute('aria-pressed','true')
})

test('approved Nucleo virtual input displays its physical name and old drafts stay unmodified', async ({page,baseURL}) => {
  await page.route('http**/*', route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort())
  const route='/app/lab?lesson=button-led&guided=1&board=stm32-nucleo'
  const scoped='machmo-guided-standard-v5-button-led-stm32-nucleo', shared='machmo-builder-session-v5'
  const start=page.locator('.circuit-v2-preview-banner button').first()
  await page.goto(route)
  await page.getByRole('button', { name: 'Lắp dây · breadboard', exact: true }).click()
  await expect(page.locator('[data-guided-stm32-r1]')).toContainText('D2 / PA10')
  await start.click()
  await expect(page.locator('[data-diagram-wire]')).toHaveCount(6)
  await page.locator('#builder-stepper button').nth(2).click()
  await expect(page.getByText(/buttonPin = PA10;/).first()).toBeVisible()
  await page.locator('.tw-guided-run').first().click()
  await expect(page.locator('.tw-guided-run').first()).toHaveText('Tạm dừng mô phỏng')
  const bytes=await page.evaluate(key=>sessionStorage.getItem(key),scoped)
  expect(JSON.parse(bytes).circuit.guidedInput).toMatchObject({boardId:'stm32-nucleo'})
  await page.reload()
  await expect(page.locator('[data-diagram-wire]')).toHaveCount(6)
  expect(await page.evaluate(key=>sessionStorage.getItem(key),scoped)).toBe(bytes)
  const old=JSON.parse(bytes);delete old.circuit.guidedInput
  await page.evaluate(({scoped,shared,old})=>{sessionStorage.removeItem(scoped);sessionStorage.setItem(shared,JSON.stringify(old))},{scoped,shared,old})
  await page.reload()
  await expect(page.locator('[data-guided-v5-unresolved]')).toContainText('Dây input')
  await expect(page.locator('[data-diagram-wire]')).toHaveCount(5)
  expect(await page.evaluate(key=>sessionStorage.getItem(key),scoped)).toBeNull()
  expect(await page.evaluate(key=>sessionStorage.getItem(key),shared)).toBe(JSON.stringify(old))
})
