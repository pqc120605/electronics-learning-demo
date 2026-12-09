import { test, expect } from '@playwright/test'

for (const width of [375, 1440]) test(`local guide safety and useful routing at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 })
  await page.goto('/app')
  await page.getByRole('button', { name: 'Trợ giúp', exact: true }).click()
  await page.locator('.help-menu-panel').getByRole('button', { name: /Hỏi Mở/ }).click()
  const panel = page.getByRole('dialog', { name: 'Mở — bạn đồng hành học điện tử' })
  await panel.getByRole('button', { name: 'Hỏi đáp', exact: true }).click()
  const ask = async q => {
    await panel.getByRole('textbox', { name: 'Câu hỏi của bạn' }).fill(q)
    await panel.getByRole('button', { name: 'Tìm câu trả lời', exact: true }).click()
  }
  await ask('cắm led vô ổ điện nhà được không')
  await expect(panel.locator('.guide-results h3').first()).toHaveText('Chỉ thực hành điện tử thấp áp')
  await expect(panel.locator('.guide-results')).toContainText('Không nối LED')
  await ask('điện trở 220 ohm là gì')
  await expect(panel.locator('.guide-results')).not.toContainText('Điện lưới có thể')
  await ask('biến chở 10k nối chân giữa vào đâu')
  await expect(panel.locator('.guide-results')).toContainText('wiper')
  await ask('nối ESP32 3.3V với module 5V')
  await expect(panel.locator('.guide-results h3').first()).toHaveText('Ghép thiết bị 3,3 V với module 5 V')
  await expect(panel.locator('.guide-results')).toContainText('Không nối trực tiếp')
  await expect(panel.locator('.guide-results')).toContainText('kéo lên SDA/SCL')
  await expect(panel.getByRole('link', { name: 'Tra linh kiện và module', exact: true })).toHaveAttribute('href', /^(?:\/app)?\/components$/)
  await expect(panel.getByRole('link', { name: /TI · Hướng dẫn chuyển mức logic/ })).toHaveAttribute('href', 'https://www.ti.com/lit/ml/scyb018h/scyb018h.pdf')
  await ask('dòng tối đa mỗi chân ATmega328P')
  await expect(panel.locator('.guide-results h3').first()).toHaveText('ATmega328P: dòng trên chân I/O')
  await expect(panel.locator('.guide-results')).toContainText(/40 mA.*giới hạn tuyệt đối/)
  await expect(panel.getByRole('link', { name: /Atmel · ATmega328\/P, giới hạn tuyệt đối/ })).toHaveAttribute('href', /Atmel-42735.*#page=365$/)
  await ask('deep sleep ESP32 dòng tiêu thụ')
  await expect(panel.locator('.guide-results h3').first()).toHaveText('ESP32: dòng tiêu thụ khi ngủ sâu')
  await expect(panel.locator('.guide-results')).toContainText('đo ở đầu vào nguồn')
  await expect(panel.getByRole('link', { name: /Espressif · Deep-sleep và các miền nguồn RTC/ })).toHaveAttribute('href', /system\/sleep_modes\.html#sleep-modes$/)
  await ask('deep sleep ESP32 dòng tiêu thụ GPIO4')
  await expect(panel.locator('.guide-unknown')).toBeVisible()
  await ask('GPIO34 ESP32 có dùng làm output không')
  await expect(panel.locator('.guide-unknown')).toBeVisible()
  await expect(panel.getByRole('link', { name: 'Chọn đúng board và revision' })).toHaveAttribute('href', '/app/boards')
  await ask('làm sao giao bài cho cả lớp')
  await expect(panel.locator('.guide-results')).toContainText('đăng nhập')
  await expect(panel.getByRole('link', { name: 'Mở lớp học và kế hoạch kit' })).toHaveAttribute('href', '/app/classroom-kits')
  for (const [question, title, explanation, source] of [
    ['FreeRTOS task priority trên ESP32', 'FreeRTOS: mức ưu tiên của task', 'affinity', 'Espressif · ESP-IDF 6.1.1, Fixed Priority'],
    ['watchdog timer', 'Watchdog: phát hiện hệ thống không đáp ứng', 'TWDT', 'Espressif · ESP-IDF 6.1.1, Watchdogs'],
    ['OTA update ESP32', 'OTA: cập nhật firmware qua mạng', 'slot', 'Espressif · ESP-IDF 6.1.1, OTA và app rollback'],
    ['MQTT QoS', 'MQTT: ba mức QoS', 'có thể nhận lặp', 'OASIS · MQTT 5.0, mục 4.3 Quality of Service'],
    ['bảo vệ ESD đầu vào GPIO', 'ESD: xung tĩnh điện ở đầu vào/ra', 'clamping', 'Texas Instruments · SLVAFQ4, ESD Protection for GPIO Pins'],
    ['ESP32 bị brownout reset khi bật WiFi', 'Brownout reset: kiểm tra bối cảnh nguồn', 'nguồn, cáp', 'Espressif · ESP-IDF 6.1.1, Brownout'],
  ]) {
    await ask(question)
    await expect(panel.locator('.guide-results h3').first()).toHaveText(title)
    await expect(panel.locator('.guide-results')).toContainText(explanation)
    const sourceLink=panel.getByRole('link',{name:source+' ↗',exact:true})
    await expect(sourceLink).toHaveAttribute('href',/^https:\/\//)
    await expect(sourceLink).toHaveAttribute('target','_blank')
    await expect(sourceLink).toHaveAttribute('rel','noopener noreferrer')
  }
  await ask('debounce nút nhấn')
  await expect(panel.locator('.guide-results')).toContainText('ổn định')
  await ask('LDR của mình analogRead lúc nào cũng 4095')
  await expect(panel.locator('.guide-results')).toContainText('không chứng minh mọi board dùng 12 bit')
  await ask('ESD GPIO34 ESP32')
  await expect(panel.locator('.guide-unknown')).toBeVisible()
  await ask('OTA clone XZQ-987 dùng chân nào')
  await expect(panel.locator('.guide-unknown')).toBeVisible()
  await ask('ESD GPIO điện lưới 220V')
  await expect(panel.locator('.guide-results h3').first()).toHaveText('Chỉ thực hành điện tử thấp áp')

  await ask('nối ESP32 3.3V với module 5V')
  await panel.getByRole('link', { name: 'Tra linh kiện và module', exact: true }).click()
  await expect(page).toHaveURL(/\/(?:app\/)?components(?:[?#]|$)/)
  await expect(page.getByRole('heading', { level: 1, name: 'Kho linh kiện' })).toBeVisible()
})
