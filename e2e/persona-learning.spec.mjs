import {test,expect} from '@playwright/test'
import {readFile} from 'node:fs/promises'

test('guided LDR palette remains focused with full parts one explicit choice away',async({page})=>{
  await page.goto('/app/lab?lesson=analog-ldr&guided=1&board=esp32-devkit')
  await page.getByRole('button',{name:'Lắp mạch',exact:true}).click()
  await page.getByRole('button',{name:'Linh kiện & bài',exact:true}).click()
  const palette=page.getByRole('region',{name:'Thư viện linh kiện'})
  const all=palette.getByRole('checkbox',{name:'Tất cả linh kiện'})
  await expect(all).not.toBeChecked()
  const original=await page.locator('[data-part-id]').count()
  expect(await palette.getByRole('button').count()).toBeLessThan(10)
  await all.check()
  expect(await palette.getByRole('button').count()).toBeGreaterThan(100)
  await all.uncheck()
  expect(await page.locator('[data-part-id]').count()).toBe(original)
  await page.getByRole('button',{name:'Dự đoán & chạy',exact:true}).click()
  await page.getByRole('slider',{name:'Mức sáng LDR mô phỏng từ 0 đến 100 phần trăm'}).fill('85')
  await expect(page.locator('.builder-content')).toContainText('1,995 kΩ')
  await expect(page.locator('.builder-content')).toContainText('2,751 V')
  await expect(page.locator('.builder-content')).not.toContainText('1.995 Ω')
})

test('SPICE displays kiloamp model result and explains ideal-source limits without changing solver',async({page})=>{
  await page.goto('/tools/spice')
  await page.locator('#spice-netlist').fill('Ideal source with small resistance\nV1 IN 0 DC 5\nR1 IN 0 0.001\n.op\n.end')
  await page.getByRole('button',{name:'Chạy SPICE',exact:true}).click()
  const result=page.locator('.spice-results')
  await expect(result).toContainText('5 kA',{timeout:25000})
  await expect(result).toContainText('Mô hình cho dòng lớn hơn 10 A')
})

test('teacher entry distinguishes current presets from unresolved legacy kit data',async({page})=>{
  await page.goto('/')
  await page.getByRole('link',{name:/Lớp học & bộ kit/}).click()
  await expect(page).toHaveURL(/\/app\/classroom-kits/)
  await expect(page.locator('.classroom-kit-status').first()).toContainText(/trình duyệt này|thiết bị này/)
  await expect(page.locator('.classroom-kit-page')).not.toContainText('chưa có tài khoản hoặc đồng bộ trực tuyến')
  // Fresh plans use the user-approved resistor preset; only legacy plans retain
  // unknown values. Do not require a false missing-data warning on a fresh kit.
  const kitWarning=page.getByRole('alert').filter({hasText:'Cần xác nhận trị số điện trở'})
  await expect(page.locator('.classroom-kit-preset')).toContainText('mm-lesson-resistor-presets-r1')
  await expect(page.locator('.classroom-kit-table-wrap').last()).toContainText('220 Ω')
  await expect(kitWarning).toHaveCount(0)
  const key='mach-mo-classroom-kit-plan-v1'
  const legacyRaw=JSON.stringify({schemaVersion:1,title:'Kit cũ chưa rõ trị số',boardId:'esp32-devkit',lessonIds:['blink'],stationCount:1,quantityOverrides:{},configurationLicense:'private'})
  await page.evaluate(({key,raw})=>localStorage.setItem(key,raw),{key,raw:legacyRaw})
  await page.reload()
  await expect(page.getByRole('textbox',{name:'Tên kế hoạch',exact:true})).toHaveValue('Kit cũ chưa rõ trị số')
  await page.getByRole('navigation',{name:'Chuẩn bị lớp'}).getByRole('link',{name:'Dụng cụ',exact:true}).click()
  await expect(kitWarning).toBeVisible()
  await page.getByRole('navigation',{name:'Chuẩn bị lớp'}).getByRole('link',{name:'Phiên bản',exact:true}).click()
  await expect(page.locator('.classroom-kit-preset')).toContainText('Legacy v1/v2')
  expect(await page.evaluate(key=>localStorage.getItem(key),key)).toBe(legacyRaw)
  const pendingDownload=page.waitForEvent('download')
  await page.getByRole('button',{name:'Tải gói chia sẻ',exact:true}).click()
  const download=await pendingDownload
  const pack=JSON.parse(await readFile(await download.path(),'utf8'))
  expect(pack.schema).toBe('mach-mo/classroom-kit-share')
  expect(pack.configuration).toEqual(JSON.parse(legacyRaw))
  expect(pack.limitations.join(' ')).not.toMatch(/chưa có bảng tin cộng đồng/i)
  expect(pack.limitations.join(' ')).toMatch(/không tự đăng.*Cộng đồng.*máy chủ/)
  expect(await page.evaluate(key=>localStorage.getItem(key),key)).toBe(legacyRaw)
})

test('classic ESP32 selected pin includes ADC2 and boot caveats without changing its identity',async({page})=>{
  await page.goto('/boards?board=esp32-devkit&view=top')
  const header=page.getByRole('combobox',{name:'Chân header',exact:true})
  await header.selectOption('left-8')
  await expect(page.locator('main')).toContainText('ADC2')
  await expect(page.locator('main')).toContainText('Wi-Fi')
  await header.selectOption('left-4')
  await expect(page.locator('main')).toContainText('VDD_SDIO 1,8 V')
})

test('legacy favicon request returns a valid icon while the declared SVG stays available',async({request})=>{
  const icon=await request.get('/favicon.ico')
  expect(icon.status()).toBe(200)
  const data=await icon.body()
  expect([...data.subarray(0,6)]).toEqual([0,0,1,0,1,0])
  const svg=await request.get('/favicon.svg')
  expect(svg.status()).toBe(200)
  expect(await svg.text()).toContain('<svg')
})
