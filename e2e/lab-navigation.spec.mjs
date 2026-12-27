import { test, expect } from '@playwright/test'

const noOverflow = async page => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
}
const open = async (page, route) => {
  await page.goto(route)
  await expect(page.locator('main h1').first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}
const guided = '/app/lab?lesson=blink&guided=1&board=esp32-devkit'

test('Quick finder is keyboard accessible, distinguishes workspaces and searches Vietnamese without accents', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await open(page, '/app')
  const trigger = page.getByRole('button', { name: 'Tìm nhanh bài và công cụ' })
  await trigger.click()
  const finder = page.getByRole('dialog', { name: 'Tìm bài và công cụ' })
  const input = finder.getByRole('searchbox')
  await expect(input).toBeFocused()
  await input.fill('zzzz-no-match')
  await expect(finder.getByRole('status')).toContainText('Không tìm thấy')
  await input.fill('dien tro')
  await expect(finder.getByRole('link', { name: /Bộ tính điện tử/ })).toHaveAttribute('href', '/app/tools/calculators')
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await trigger.click()
  await expect(input).toHaveValue('')
  await input.fill('co khi')
  await finder.getByRole('link', { name: /Mô hình/ }).click()
  await expect(page).toHaveURL(/\/app\/components\?lab=motion/)
  await expect(finder).not.toBeVisible()
  await noOverflow(page)
})

test('Desk gives the board room without losing the sample, tools or selected board', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await open(page, '/app/lab/freestyle')
  const stage = page.locator('.freestyle-stage')
  const board = page.getByRole('radio', { name: /ESP32 DevKit V1/ }).first()
  await board.check()
  await page.getByRole('button', { name: 'Dựng mạch mẫu', exact: true }).click()
  await expect(stage.locator('.breadboard-diagram-svg').first()).toBeVisible()
  const focus = page.getByRole('button', { name: 'Tập trung vào bàn mạch' })
  const initial = await stage.boundingBox()
  expect(initial.height).toBeGreaterThan(325)
  await focus.click()
  await expect(focus).toHaveAttribute('aria-pressed','true')
  await expect.poll(async () => (await stage.boundingBox())?.width ?? 0).toBeGreaterThan(initial.width)
  await expect(page.locator('.freestyle-view-tabs button')).toHaveCount(4)
  await expect(page.locator('.freestyle-steps [role="tab"]')).toHaveCount(4)
  await focus.click()
  await expect(stage.locator('.breadboard-diagram-svg').first()).toBeVisible()
  await page.getByText('Mạch & tệp', { exact: true }).click()
  for (const name of ['Bản nháp', 'Công cụ', 'Chia sẻ mạch']) await expect(page.getByRole('button', { name, exact: true }).first()).toBeVisible()
  await noOverflow(page)
})

test('Guided lesson starts with visible board instead of notice stack on a laptop', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await open(page, guided)
  const drawing = page.locator('.builder-main .breadboard-diagram-svg').first()
  await expect(drawing).toBeInViewport({ ratio: .2 })
  await expect(page.locator('.builder-view-switch button').first()).toBeVisible()
  await noOverflow(page)
})

test('Mobile: unobscured guided controls, project library, comparison and teacher tools', async ({ page }) => {
  await page.setViewportSize({width:375,height:812})
  await open(page, guided)
  const bar = page.locator('.builder-stepper')
  await expect(bar).toBeVisible()
  const next = await page.locator('.builder-step-actions').boundingBox()
  const steps = await bar.boundingBox()
  expect(next.y).toBeGreaterThanOrEqual(steps.y + steps.height - 1)
  for (const [route, label, id] of [
    ['/app/projects', 'Đến project đã lưu ↓', 'saved-projects'],
    ['/app/classroom-kits','Thiết lập','classroom-kit-setup-title'],
    ['/app/boards','Xem bảng so sánh','lab-compare'],
    ['/app/tools/calculators', 'Hằng số RC', 'calc-rc-title'],
    ['/app/tools/sketch','Serial, chân & dạng sóng','lab-serial'],
  ]) {
    await open(page, route)
    // The comparison opens only once the learner picks boards.
    if (route === '/app/boards') for (const i of [0, 1]) await page.locator('.board-list .compare-checkbox input').nth(i).check()
    await page.getByRole('link',{name:label,exact:true}).or(page.getByRole('button',{name:label,exact:true})).click()
    await expect(page.locator('#'+id)).toBeInViewport()
    await noOverflow(page)
  }
})

test('Classroom changes stay local while moving between kit and configuration', async ({ page }) => {
  await open(page,'/app/classroom-kits')
  const title = page.getByLabel('Tên kế hoạch').first()
  await title.fill('LED · lớp K68')
  await page.getByRole('link',{name:'Dụng cụ',exact:true}).click()
  await expect(page.locator('#classroom-kit-inventory-title')).toBeInViewport()
  await page.getByRole('link',{name:'Thiết lập',exact:true}).click()
  await expect(title).toHaveValue('LED · lớp K68')
  await expect(page.getByRole('button',{name:'Tải gói JSON'})).toBeVisible()
})

for (const width of [320,768]) {
  test('Every visible header control is reachable at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 768 })
    for (const href of ['/?surface=web','/app/lab/freestyle']) {
      await open(page,href)
      const buttons = page.locator('.site-header button:visible,.site-header a:visible,.workspace-topbar button:visible,.workspace-topbar a:visible,.guide-launcher:visible')
      const occluded = await buttons.evaluateAll(controls => controls.filter(control => {
        const r = control.getBoundingClientRect()
        return !control.contains(document.elementFromPoint(r.left + r.width/2,r.top + r.height/2))
      }).map(control => control.getAttribute('aria-label') || control.textContent.trim()))
      expect(occluded).toEqual([])
      await noOverflow(page)
    }
  })
}

test('Desktop guide button leaves the first lesson shortcut clickable', async ({ page }) => {
  await page.setViewportSize({width:1536,height:900})
  await open(page,'/app')
  const learn = page.getByRole('link', { name: 'Học nhanh từ nền tảng' })
  await expect(learn).toBeInViewport({ratio:.95})
  await expect(page.getByRole('button', {name:'Hỏi Mở',exact:true})).toBeVisible()
  const rect = await learn.boundingBox()
  await learn.click({ position: { x: rect.width - 10, y: rect.height / 2 } })
  await expect(page).toHaveURL(/\/app\/learn\/basics/)
})
