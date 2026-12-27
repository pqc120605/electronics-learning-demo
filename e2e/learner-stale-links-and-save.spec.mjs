import { expect, test } from '@playwright/test'

// The controlled model responses must be observed by the test, not a cached service worker.
test.use({ serviceWorkers: 'block' })

const stale = 'qa-link-khong-ton-tai-20261214'
const builderState = page => page.evaluate(() => {
  const keys = /^(machmo-builder|machmo-lesson-drafts|machmo-branch-session|machmo-guided)/
  return [localStorage, sessionStorage].map(storage => Object.fromEntries(
    Array.from({length:storage.length}, (_, i) => storage.key(i)).filter(key => key && keys.test(key)).sort()
      .map(key => [key, storage.getItem(key)]),
  ))
})

for (const { path, learn, generic } of [
  { path: '/build', learn: '/topics', generic: '/build' },
  { path: '/app/lab', learn: '/app/learn', generic: '/app/lab' },
]) {
  test('stale guided link preserves all learner drafts at '+path, async ({ page }) => {
    await page.goto(path+'?lesson=blink&guided=1&board=esp32-devkit')
    await expect(page.locator('.lesson-file-menu')).toBeVisible()
    const before = await builderState(page)
    await page.goto(path+'?lesson='+stale+'&guided=1&board=esp32-devkit')
    await expect(page.getByRole('heading', { name: 'Không tìm thấy bài này' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Xem lộ trình' })).toHaveAttribute('href', learn)
    await expect(page.getByRole('link', { name: 'Mở phòng thí nghiệm' })).toHaveAttribute('href', generic)
    await expect(page.locator('.lesson-file-menu')).toHaveCount(0)
    expect(await builderState(page)).toEqual(before)
  })
}

test('unknown pin and CAD feature are clearable without changing recognized board or view', async ({page}) => {
  await page.goto('/boards?board=arduino-uno-r3&view=pins&pin='+stale)
  await expect(page.getByRole('heading', {name:/Arduino Uno R3/})).toBeVisible()
  await expect(page.getByRole('status').filter({hasText:'Không tìm thấy chân trong liên kết này.'})).toBeVisible()
  await page.getByRole('button', {name:'Bỏ chân khỏi liên kết'}).click()
  await expect(page).toHaveURL(/\/boards\?board=arduino-uno-r3&view=pins$/)
  await expect(page.getByText('Không tìm thấy chân trong liên kết này.')).toHaveCount(0)
  await page.goto('/boards?board=arduino-uno-r3&view=pins&pin=pin-1')
  await expect(page.getByRole('heading', {name:/Arduino Uno R3/})).toBeVisible()
  await expect(page.getByText('Không tìm thấy chân trong liên kết này.')).toHaveCount(0)
  await expect(page).toHaveURL(/pin=pin-1$/)
  await page.goto('/boards?board=arduino-uno-r3&view=3d&feature='+stale)
  await expect(page.getByRole('status').filter({hasText:'Không tìm thấy linh kiện PCB trong liên kết này.'})).toBeVisible()
  await page.getByRole('button', {name:'Bỏ linh kiện khỏi liên kết'}).click()
  await expect(page).toHaveURL(/\/boards\?board=arduino-uno-r3&view=3d$/)
  await expect(page.getByRole('heading', {name:/Arduino Uno R3/})).toBeVisible()
})

test('guided project updates the open item only, while saving a copy preserves its exact previous revisions', async ({ page }) => {
  await page.goto('/build?lesson=blink&guided=1&board=esp32-devkit')
  const tools = page.locator('.lesson-file-menu')
  await page.locator('.lesson-file-menu').evaluate(menu => { menu.open = true })
  const name = tools.getByRole('textbox', { name: 'Tên project cần lưu' })
  const update = tools.getByRole('button', { name: 'Cập nhật bản đã lưu', exact: true })
  const copy = tools.getByRole('button', { name: 'Lưu bản sao', exact: true })
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-saved-projects') ?? '[]'))
  await name.fill('Dự án giả A')
  await page.locator('.lesson-file-menu').evaluate(menu => { menu.open = true })
  await tools.getByRole('button', { name:'Lưu project', exact:true }).click()
  await expect(update).toBeVisible()
  await expect(copy).toBeVisible()
  const created = (await saved())[0]
  await name.fill('Dự án giả A đã sửa')
  await update.click()
  const [original] = await saved()
  expect(original.id).toBe(created.id)
  expect(original.revisions).toHaveLength(1)
  await copy.click()
  const entries = await saved()
  expect(entries).toHaveLength(2)
  expect(entries.find(item => item.id === original.id)).toEqual(original)
  const cloned = entries.find(item => item.id !== original.id)
  expect(cloned.name).toBe('Dự án giả A đã sửa (bản sao)')
  expect(cloned.revisions).toEqual([])
  expect(cloned.bundle.workspace.projectId).toEqual(expect.any(String))
  expect(cloned.bundle.workspace.projectId).not.toBe(original.bundle.workspace.projectId)
  await name.fill('Dự án giả B')
  await update.click()
  expect((await saved()).find(item => item.id === original.id)).toEqual(original)
  expect((await saved()).find(item => item.id === cloned.id).name).toBe('Dự án giả B')
})

test.use({ serviceWorkers: 'block' })
// The ESP32 inspection data is still a request of its own in the production bundle. The
// module that loads it shares its name there, and the page cannot start without that one.
const boardDataModule = url => /\/esp32IndividualInspectionR19(?:-[\w-]+\.js|\.json)$/.test(url.pathname)
const isLoaderModule = async route => {
  if (new URL(route.request().url()).pathname.endsWith('.json')) return false
  return /import\(/.test(await (await route.fetch()).text())
}

test('do not mark a valid board link invalid while its model is still loading', async ({page}) => {
  let started = false
  let release
  const hold = new Promise(resolve => { release = resolve })
  await page.route(boardDataModule, async route => {
    if (await isLoaderModule(route)) return route.continue()
    started = true
    await hold
    await route.continue()
  })
  try {
    await page.goto('/boards?board=esp32-devkit&view=pins&pin=right-1', {waitUntil:'domcontentloaded'})
    await expect.poll(() => started).toBe(true)
    await expect(page.getByRole('status').filter({hasText:/Đang tải dữ liệu board/})).toBeVisible()
    await expect(page.getByText('Không tìm thấy chân trong liên kết này.')).toHaveCount(0)
    await expect(page.getByRole('button', {name:'Bỏ chân khỏi liên kết'})).toHaveCount(0)
  } finally { release() }
  await expect(page.locator('.board-selected-pin-details')).toContainText('3V3')
  await expect(page.getByText('Không tìm thấy chân trong liên kết này.')).toHaveCount(0)
  await expect(page).toHaveURL(/pin=right-1$/)
})

test('failed board inspection data keeps the linked pin and its query', async ({page}) => {
  let failed = false
  await page.route(boardDataModule, async route => {
    if (await isLoaderModule(route)) return route.continue()
    failed = true
    await route.abort('failed')
  })
  await page.goto('/boards?board=esp32-devkit&view=pins&pin=right-1')
  await expect.poll(() => failed).toBe(true)
  await expect(page.locator('.board-selected-pin-details')).toContainText('3V3')
  await expect(page.getByText('Không tìm thấy chân trong liên kết này.')).toHaveCount(0)
  await expect(page.getByRole('button', {name:'Bỏ chân khỏi liên kết'})).toHaveCount(0)
  await expect(page).toHaveURL(/pin=right-1$/)
})
