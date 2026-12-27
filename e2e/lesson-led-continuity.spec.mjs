import { createHash } from 'node:crypto'
import { expect, test } from '@playwright/test'
const lesson = '/app/learn/esp32-led?board=esp32-devkit&exercise=ground&step=wiring'
const approved = '1c02c185b0eab0a423192a6e3164199aa6368f3476a7c2dcae1ea3289b1d5e09'
const workspace = page => page.locator('.lesson-circuit-heading')
const pageTab = (page,name) => page.getByRole('tab',{name})

test('E2 lesson keeps 4 exact wires and edited 750/500 code in a separate actual guided builder and after Back', async ({page}) => {
  const existing = {
    'machmo-guided-workspace-v5-blink':'untouched: guided',
    'machmo-guided-workspace-blink':'untouched: guided legacy',
    'machmo-guided-lesson-drafts-blink':'untouched: draft',
    'machmo-guided-branch-session-blink':'untouched: branch',
  }
  await page.goto('/app/lab?lesson=blink&guided=1&board=esp32-devkit')
  await page.locator('.lesson-file-menu').evaluate(menu => { menu.open = true })
  await page.getByRole('textbox',{name:'Tên project cần lưu'}).fill('Mạch gốc không thay đổi')
  await page.getByRole('button',{name:'Lưu project',exact:true}).click()
  await expect(page.locator('.lesson-file-menu')).toContainText('Đã lưu')
  const oldLibrary = await page.evaluate(() => localStorage.getItem('machmo-saved-projects'))
  expect(oldLibrary).toContain('Mạch gốc không thay đổi')
  await page.evaluate(seed => { for (const [key,value] of Object.entries(seed)) sessionStorage.setItem(key,value) },existing)
  await page.addInitScript(seed => {
    for(const [k,v] of Object.entries(seed)) if (!sessionStorage.getItem(k)) sessionStorage.setItem(k,v)
    if(!localStorage.getItem('machmo-freestyle-v1')) localStorage.setItem('machmo-freestyle-v1','untouched: freestyle')
  }, existing)
  await page.goto(lesson)
  await page.getByRole('button',{name:'1. Chọn GND'}).click()
  await page.getByRole('button',{name:'2. Ray âm trên · lỗ 2'}).click()
  await expect(workspace(page)).toContainText('4 dây')
  await page.getByRole('button',{name:/Tiếp: Chỉnh code/}).click()
  await page.getByRole('button',{name:'Tự viết code C++'}).click()
  const editor = page.locator('#lesson-code textarea')
  const code = (await editor.inputValue()).replace('delay(500)','delay(750)')
  await editor.fill(code)
  await pageTab(page,/Đo xung/).click()
  const run = page.getByRole('button',{name:'Chạy và đo GPIO 23'})
  await run.click()
  await expect(page.locator('#lesson-measure .lab-scope')).toContainText('0,8 Hz')
  await page.getByRole('button',{name:/Tiếp tục mạch này trong phòng thử/}).click()
  await expect(page).toHaveURL(/\/app\/lab\?.*ledHandoff=/)
  await expect(page.locator('.lesson-file-menu')).toContainText('Đã nhận mạch và code từ bài LED.')
  await expect(page.locator('.builder-code textarea').first()).toHaveValue(code)
  await expect(page.locator('.builder-main .breadboard-wire-list summary')).toContainText('4 dây')
  const copy = await page.evaluate(() => {
    const id = new URLSearchParams(location.search).get('ledHandoff')
    return JSON.parse(sessionStorage.getItem('machmo-guided-led-handoff-v1-' + id))
  })
  expect(copy.circuit.wires.some(w => w.from?.pinId === 'gnd' && w.to?.holeId === 'bb1:T-:2')).toBe(true)
  expect(copy.workspaceFields.code).toEqual(code)
  expect(await page.evaluate(keys => Object.fromEntries(Object.keys(keys).map(k=>[k,sessionStorage.getItem(k)])),existing)).toEqual(existing)
  expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe('untouched: freestyle')
  await page.getByRole('button',{name:'Chạy thử'}).click()
  await page.getByRole('button',{name:'▶ Chạy mô phỏng'}).click()
  await expect(page.getByRole('button',{name:'Tạm dừng mô phỏng'})).toBeVisible()
  await page.locator('.lesson-file-menu').evaluate(menu => { menu.open = true })
  await page.getByRole('textbox',{name:'Tên project cần lưu'}).fill('LED 0,8 Hz · Bản độc lập')
  await page.getByRole('button',{name:'Lưu project',exact:true}).click()
  await expect(page.locator('.lesson-file-menu')).toContainText('Đã lưu bản sao')
  expect(await page.evaluate(()=>localStorage.getItem('machmo-saved-projects'))).toBe(oldLibrary)
  await page.goBack()
  await expect(workspace(page)).toContainText('4 dây')
  await run.click()
  await expect(page.locator('#lesson-measure .lab-scope')).toContainText('0,8 Hz')
  await page.reload()
  await run.click()
  await expect(page.locator('#lesson-measure .lab-scope')).toContainText('HIGH 750 ms · LOW 500 ms')
  await page.goto('/app/projects')
  const saved=page.locator('.saved-project-card').filter({hasText:'LED 0,8 Hz · Bản độc lập'})
  await expect(saved).toContainText('4 dây')
  await expect(page.locator('.saved-project-card').filter({hasText:'Mạch gốc không thay đổi'})).toBeVisible()
  await page.getByRole('searchbox',{name:'Tìm project'}).fill('ban doc lap')
  await expect(page.locator('.saved-project-tools')).toContainText('1/2')
  await saved.getByRole('button',{name:'Mở bản sao',exact:true}).click()
  await expect(page.locator('.builder-code textarea').first()).toHaveValue(code)
  await expect(page.locator('.builder-main .breadboard-wire-list summary')).toContainText('4 dây')
  expect(await page.evaluate(()=>localStorage.getItem('machmo-saved-projects'))).toBe(oldLibrary)
})
test('E2 broken handoff does not substitute the sample or mutate the existing builder', async ({page}) => {
  await page.goto('/app/lab?lesson=blink&guided=1&board=esp32-devkit&ledHandoff=broken')
  await expect(page.getByRole('heading',{name:/Không mở được mạch thí nghiệm/})).toBeVisible()
  await expect(page.locator('.builder-workbench')).toHaveCount(0)
  await expect(page.getByRole('link',{name:/Mở phòng theo bài, không dùng bản chuyển/})).toBeVisible()
})
test('UX3 accentless search opens canonical model and catalog entries', async ({page}) => {
  const trigger=page.getByRole('button',{name:'Tìm nhanh bài và công cụ'})
  for(const [query,title,id] of [
    ['banh rang',/Cặp bánh răng ngoài/,'gear'], ['PWM',/Biến trở → ADC → PWM/,'pot-dimmer'],
    ['encoder',/Encoder vuông pha/,'encoder'], ['hc sr04',/HC-SR04 →/,'ultrasonic'], ['nut nhan',/Nút nhấn kéo lên/,'button-led'],
  ]){
    await page.goto('/app')
    await trigger.click()
    const dialog=page.getByRole('dialog',{name:'Tìm bài và công cụ'})
    await dialog.getByRole('searchbox').fill(query)
    await dialog.getByRole('link',{name:title}).first().click()
    await expect(page).toHaveURL(new RegExp('lab=motion&model='+id))
    await expect(page.getByRole('heading',{level:1,name:'Mô hình & tín hiệu'})).toBeVisible()
  }
})
for(const width of [390,1440]) {
  test('E4 approved board view and one LED-first call to action ' + width, async ({page,request}) => {
    await page.setViewportSize({width,height:900})
    await page.goto('/?surface=web')
    await page.getByRole('button',{name:'Board',exact:true}).click()
    const image=page.locator('.lab-image img')
    await expect(image).toBeVisible()
    const src=await image.getAttribute('src')
    expect(src).toMatch(/esp32-dev-kit-upright/)
    const raw=await (await request.get(src)).body()
    expect(createHash('sha256').update(raw).digest('hex')).toBe(approved)
    const primary=page.locator('.lab-brief').getByRole('button',{name:'Nối dây cuối để bật LED'})
    await expect(primary).toHaveCount(1)
    await page.getByRole('button',{name:'Chân',exact:true}).click()
    await expect(page.locator('.lab-image img.lab-top')).toBeVisible()
    // The missing wire is now closed on the home page itself; the next action continues the lesson.
    await primary.click()
    await expect(page.locator('.led-hero')).toHaveAttribute('data-closed','true')
    await expect(page.locator('.led-hero [role=status]')).toContainText('LED nháy')
    await page.locator('.lab-brief').getByRole('link',{name:/Đo tín hiệu của LED/}).click()
    await expect(page).toHaveURL(/\/learn\/esp32-led/)
  })
}
