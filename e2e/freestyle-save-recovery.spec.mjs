import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const KEY = 'machmo-freestyle-v1'
const fixture = name => readFile(new URL(`../tests/fixtures/freestyle/${name}`, import.meta.url))
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY)
const openBench = async (page, board = 'esp32-devkit') => {
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  await page.goto(`/app/lab/freestyle?board=${board}`)
  await page.getByRole('button', { name: 'Dựng mạch mẫu' }).click()
  await expect(page.locator('[data-diagram-wire="w1"]')).toBeVisible()
}
const code = page => page.getByLabel('Mã nguồn Arduino C++')
const editCode = async (page, line) => {
  await page.getByRole('tab', { name: /code/i }).click()
  await code(page).focus()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(line)
}

test('edited ESP32 sample survives a reload, then exports and imports unchanged', async ({ page }) => {
  await openBench(page)
  await editCode(page, '\n// sua cua hoc vien')
  await expect.poll(async () => (await saved(page))?.code ?? '').toContain('// sua cua hoc vien')
  const before = await saved(page)
  expect(before.sampleId).toBeUndefined()
  await page.goto('/app/lab/freestyle?resume=1')
  await expect(page.locator('[data-diagram-wire="w1"]')).toBeVisible()
  await page.getByRole('tab', { name: /code/i }).click()
  await expect(code(page)).toHaveValue(before.code)
  await page.getByText('Mạch & tệp', { exact: true }).click()
  await page.getByRole('button', { name: 'Bản nháp', exact: true }).click()
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Xuất dự án .machmo.json' }).click()])
  const buffer = await readFile(await file.path())
  await page.getByRole('button', { name: 'Đóng bản nháp' }).click()
  await page.getByText('Mạch & tệp', { exact: true }).click()
  await page.getByRole('button', { name: 'Bàn trống', exact: true }).click()
  await page.getByLabel('Nhập bản nháp từ file').setInputFiles({ name: 'a.machmo.json', mimeType: 'application/json', buffer })
  await expect(page.locator('[data-diagram-wire="w1"]')).toBeVisible()
  await expect.poll(async () => (await saved(page)).code).toBe(before.code)
  expect((await saved(page)).doc).toEqual(before.doc)
})

test('the project file that the public site refused now opens', async ({ page }) => {
  await page.goto('/app/lab/freestyle')
  const buffer = await fixture('esp32-blink-edited.machmo.json')
  await page.getByLabel('Nhập bản nháp từ file').setInputFiles({ name: 'cu.machmo.json', mimeType: 'application/json', buffer })
  await expect.poll(async () => (await saved(page))?.code).toBe(JSON.parse(buffer).workspace.code)
})

test('a damaged file names the field, keeps the open circuit and rescues the code', async ({ page }) => {
  await openBench(page)
  const before = await page.evaluate(key => localStorage.getItem(key), KEY)
  const project = JSON.parse(await fixture('esp32-blink-edited.machmo.json'))
  project.workspace.boardId = 'board-la'
  await page.getByLabel('Nhập bản nháp từ file').setInputFiles({ name: 'hong.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) })
  const dialog = page.getByRole('dialog', { name: 'Chưa mở được bản nháp này' })
  await expect(dialog).toContainText('boardId')
  await expect(dialog).toContainText('board-la')
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(before)
  await dialog.getByRole('button', { name: 'Đưa code vào bàn đang mở' }).click()
  await expect.poll(async () => (await saved(page)).code).toBe(project.workspace.code)
  expect((await saved(page)).boardId).toBe('esp32-devkit')
})

test('changing a pin number moves the pad and is saved', async ({ page }) => {
  await openBench(page)
  const select = page.locator('.freestyle-pinmap select').first()
  await page.getByRole('tab', { name: /board/i }).click()
  await select.selectOption('22')
  await expect.poll(async () => (await saved(page)).pinMap.ledOut).toBe(22)
  await page.goto('/app/lab/freestyle?resume=1')
  await expect(page.locator('[data-diagram-wire="w1"]')).toBeVisible()
  expect((await saved(page)).pinMap.ledOut).toBe(22)
})

test('two tabs: the learner chooses, and both versions are kept', async ({ page, context }) => {
  await openBench(page)
  const other = JSON.stringify({ ...await saved(page), code: '// tab kia\n' })
  await page.evaluate(([key, raw]) => localStorage.setItem(key, raw), [KEY, other])
  await editCode(page, '\n// tab nay')
  const group = page.getByRole('group', { name: 'Bản nháp đã đổi ở tab khác' })
  await expect(group).toBeVisible()
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(other)
  await group.getByRole('button', { name: 'Lưu mạch của tab này' }).click()
  await expect.poll(async () => (await saved(page)).code).toContain('// tab nay')
  expect(await page.evaluate(raw => Object.values(localStorage).includes(raw), other)).toBe(true)
  await expect(group).toBeHidden()
})

test('storage quota errors keep the work in the session and saving resumes later', async ({ page }) => {
  await openBench(page)
  await page.evaluate(() => { window.__set = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') } })
  await editCode(page, '\n// day bo nho')
  await expect(page.locator('.freestyle-save-status')).toBeVisible()
  expect((await saved(page)).code).not.toContain('// day bo nho')
  await page.evaluate(() => { Storage.prototype.setItem = window.__set })
  await editCode(page, ' x')
  await expect.poll(async () => (await saved(page)).code).toContain('// day bo nho x')
  await expect(page.locator('.freestyle-save-status')).toBeHidden()
})
