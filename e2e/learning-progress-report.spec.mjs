import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const progressKey = 'machmo-learning-progress-v1'
const planKey = 'mach-mo-classroom-kit-plan-v1'
const startedAt = new Date(Date.now() - 60_000).toISOString()
const learner = { startedLessonIds: ['blink', 'button-led'], selfReportedCompletedLessonIds: ['blink'], simulationAttempts: [{ lessonId: 'blink', boardId: 'esp32-devkit', boardLabel: 'PRIVATE LABEL', mode: 'lesson-model', startedAt }], checklists: { blink: ['PRIVATE NOTE'] } }
const teacherProgress = JSON.stringify({ startedLessonIds: ['analog-ldr'], selfReportedCompletedLessonIds: [], simulationAttempts: [] })
const plan = { schemaVersion: 1, title: 'Kế hoạch riêng giáo viên', boardId: 'esp32-devkit', lessonIds: ['blink'], stationCount: 3, quantityOverrides: {}, configurationLicense: 'private' }

async function seed(page, progress) {
  await page.addInitScript(({ progressKey, planKey, progress, plan }) => {
    localStorage.setItem(progressKey, progress)
    localStorage.setItem(planKey, JSON.stringify(plan))
    localStorage.setItem('mm-tour-seen', JSON.stringify({ home: 1, freestyle: 1, lab: 1 }))
    const create = URL.createObjectURL.bind(URL)
    const revoke = URL.revokeObjectURL.bind(URL)
    window.__reportBlobs = []
    window.__revokedReportBlobs = []
    URL.createObjectURL = blob => { const url = create(blob); window.__reportBlobs.push(url); return url }
    URL.revokeObjectURL = url => { window.__revokedReportBlobs.push(url); return revoke(url) }
  }, { progressKey, planKey, progress, plan })
}

async function snapshot(page) {
  return page.evaluate(({ progressKey, planKey }) => ({ progress: localStorage.getItem(progressKey), plan: localStorage.getItem(planKey) }), { progressKey, planKey })
}

async function expectUntouchedTeacherPlan(page) {
  await expect(page.getByRole('heading', { name: 'Lên kế hoạch lớp thực hành' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Tên kế hoạch', exact: true })).toHaveValue(plan.title)
  // Opening an unchanged legacy plan must preserve its exact bytes. A redundant
  // autosave is intentionally skipped, so no new "Đã lưu" announcement is expected.
  expect(await snapshot(page)).toEqual({ progress: teacherProgress, plan: JSON.stringify(plan) })
  await expect(page.locator('.classroom-kit-status[role="status"]')).toContainText('trình duyệt này')
}

function report(overrides = {}) {
  return { kind: 'mach-mo-learning-progress-report', schemaVersion: 1, evidenceKind: 'self-reported-local-history', exportedAt: new Date().toISOString(), startedLessonIds: ['blink', 'button-led'], selfReportedCompletedLessonIds: ['blink'], simulationAttempts: [{ lessonId: 'blink', boardId: 'esp32-devkit', mode: 'lesson-model', startedAt }], ...overrides }
}

const upload = (input, content, name = 'tien-do.json') => input.setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(content) })

for (const width of [375, 1440]) {
  test(`manual guest progress download and offline teacher preview preserve storage at ${width}px`, async ({ page, browser }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    await seed(page, JSON.stringify(learner))
    await page.goto('/app/learn')
    const downloadButton = page.getByRole('button', { name: 'Tải báo cáo tiến độ JSON', exact: true })
    await page.locator('summary', { hasText: 'Chia sẻ tiến độ với giáo viên' }).click()
    await expect(downloadButton).toBeVisible()
    const learnerBefore = await snapshot(page)
    await downloadButton.focus()
    const downloaded = page.waitForEvent('download')
    await page.keyboard.press('Enter')
    const file = await downloaded
    expect(file.suggestedFilename()).toMatch(/^mach-mo-tien-do-\d{4}-\d{2}-\d{2}\.json$/)
    const content = await readFile(await file.path(), 'utf8')
    expect(JSON.parse(content)).toMatchObject(report({ exportedAt: expect.any(String) }))
    expect(content).not.toMatch(/PRIVATE|checklists|boardLabel/)
    expect(await snapshot(page)).toEqual(learnerBefore)
    await expect.poll(() => page.evaluate(() => window.__reportBlobs.every(url => window.__revokedReportBlobs.includes(url)))).toBe(true)

    const teacherContext = await browser.newContext({ baseURL: new URL(page.url()).origin, viewport: { width, height: 900 }, serviceWorkers: 'block' })
    try {
      const teacherPage = await teacherContext.newPage()
      await seed(teacherPage, teacherProgress)
      await teacherPage.goto('/app/classroom-kits')
      await expectUntouchedTeacherPlan(teacherPage)
      const before = await snapshot(teacherPage)
      await teacherPage.getByRole('link', { name: 'Gói bài học', exact: true }).click()
      await teacherContext.setOffline(true)
      const input = teacherPage.getByLabel('Chọn báo cáo tiến độ JSON', { exact: true })
      await input.focus()
      await expect(input).toBeFocused()
      await upload(input, content)
      const preview = teacherPage.getByRole('region', { name: 'Bản xem báo cáo tiến độ' })
      await expect(preview).toBeVisible()
      await expect(preview.getByRole('row').filter({ hasText: 'LED nhấp nháy' })).toContainText('Tự đánh dấu hoàn thành')
      await expect(preview.getByRole('row').filter({ hasText: 'Nút nhấn' })).toContainText('Đã bắt đầu')
      await expect(preview).toContainText('Đã bắt đầu mô hình bài học')
      await expect(preview).toContainText('không xác minh chạy xong')
      expect(await snapshot(teacherPage)).toEqual(before)
      expect(await teacherPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
      await teacherPage.screenshot({ path: testInfo.outputPath(`progress-preview-${width}.png`), fullPage: true })
      await preview.getByRole('button', { name: 'Bỏ bản xem báo cáo' }).focus()
      await teacherPage.keyboard.press('Enter')
      await expect(preview).toHaveCount(0)
      await expect(input).toBeFocused()
      expect(await snapshot(teacherPage)).toEqual(before)
    } finally { await teacherContext.close() }
  })
}

test('teacher rejects malformed, malicious, future and oversized files; an old report is visibly dated and never persisted', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await seed(page, teacherProgress)
  await page.goto('/app/classroom-kits')
  await expectUntouchedTeacherPlan(page)
  const before = await snapshot(page)
  await page.getByRole('link', { name: 'Gói bài học', exact: true }).click()
  const input = page.getByLabel('Chọn báo cáo tiến độ JSON', { exact: true })
  for (const content of ['{', JSON.stringify(report({ schemaVersion: 999 })), JSON.stringify(report()).replace('"schemaVersion":1', '"schemaVersion":1,"__proto__":{"polluted":true}'), JSON.stringify(report({ exportedAt: '2099-01-01T00:00:00.000Z' })), ' '.repeat(32769)]) {
    await upload(input, content)
    await expect(page.getByRole('alert').filter({ hasText: 'Dữ liệu và kế hoạch đang có được giữ nguyên' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Bản xem báo cáo tiến độ' })).toHaveCount(0)
    expect(await snapshot(page)).toEqual(before)
  }
  expect(await page.evaluate(() => ({}).polluted)).toBeUndefined()
  await upload(input, JSON.stringify(report({ exportedAt: '2024-01-01T00:00:00.000Z', simulationAttempts: [] })))
  await expect(page.getByText('Báo cáo đã được xuất hơn 30 ngày trước;', { exact: false })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Bản xem báo cáo tiến độ' }).locator('time').first()).toHaveAttribute('datetime', '2024-01-01T00:00:00.000Z')
  // Failed replacement clears the old preview so a teacher cannot mistake it for the rejected file.
  await upload(input, '{')
  await expect(page.getByRole('region', { name: 'Bản xem báo cáo tiến độ' })).toHaveCount(0)
  expect(await snapshot(page)).toEqual(before)
  await page.reload()
  await page.getByRole('link', { name: 'Gói bài học', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Xem báo cáo tiến độ học viên' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Bản xem báo cáo tiến độ' })).toHaveCount(0)
  expect(await snapshot(page)).toEqual(before)
})
