import { expect, test } from '@playwright/test'

const draftKey = 'machmo-builder-session-v5'
const loadDraft = page => page.evaluate(key => sessionStorage.getItem(key), draftKey)
const createDraft = page => page.getByRole('button', { name: /^Tạo bản nháp (v5|để chỉnh sửa)$|^Tự nối dây$/ })

async function openLesson(page, id, boardId = 'esp32-devkit') {
  await page.goto('/build?lesson=' + id + '&guided=1&board=' + boardId)
  await page.getByRole('button', { name: 'Lắp mạch', exact: true }).click()
  return page.getByRole('button', { name: 'Lắp dây · breadboard', exact: true })
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ builder: 1 })))
})

for (const id of ['ultrasonic-distance', 'mosfet-switch', 'seven-segment-counter']) {
  test('a guided lesson never offers a Blink draft for ' + id, async ({ page }) => {
    const breadboard = await openLesson(page, id)
    // The lesson shows its own sample wiring, read-only: there is no editable copy to create.
    await expect(breadboard).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('region', { name: 'Lắp mạch trên breadboard', exact: true }).locator('[data-diagram-wire]').first()).toBeVisible()
    await expect(createDraft(page)).toHaveCount(0)
    const schematic = page.getByRole('button', { name: 'Sơ đồ nguyên lý', exact: true })
    await schematic.click()
    await expect(schematic).toHaveAttribute('aria-pressed', 'true')
    expect(await loadDraft(page)).toBeNull()
  })
}

for (const id of ['blink', 'button-led']) {
  test('a guided lesson creates only its own topology and survives an unsupported lesson: ' + id, async ({ page }) => {
    const breadboard = await openLesson(page, id)
    await breadboard.click()
    await createDraft(page).first().click()
    await expect.poll(() => readStandardDraft(page, id)).not.toBeNull()
    const saved = await readStandardDraft(page, id)
    const draft = JSON.parse(saved)
    expect([draft.lessonId, draft.circuit.lessonId]).toEqual([id, id])
    expect(draft.circuit.parts.some(p => p.type === 'button')).toBe(id === 'button-led')
    expect(draft.circuit.wires).toHaveLength(id === 'blink' ? 4 : 6)
    await expect(await openLesson(page, 'ultrasonic-distance')).toBeEnabled()
    expect(await readStandardDraft(page, id)).toBe(saved)
  })
}

// Each LED lesson keeps one draft per board; the analog and IR lessons keep one per lesson.
const readStandardDraft = (page, id) => page.evaluate(key => sessionStorage.getItem(key) ?? localStorage.getItem(key), 'machmo-guided-standard-v5-' + id + '-esp32-devkit')
const readNewDraft = (page, id) => page.evaluate(key => sessionStorage.getItem(key), 'machmo-guided-workspace-v5-' + id)
const step = (page, name) => page.getByRole('navigation', { name: 'Các bước thực hành' }).getByRole('button', { name, exact: true }).click()

for (const [boardId, id, component, wires, input] of [
  ['esp32-devkit', 'analog-potentiometer', 'potentiometer', 6, 'Bản nháp C++ bài biến trở'],
  ['esp32-devkit', 'analog-ldr', 'ldr', 7, 'Bản nháp C++ bài LDR'],
  ['esp32-devkit', 'ir-alert', 'ir-sensor', 6, 'Bản nháp C++ bài cảm biến'],
  ['arduino-uno-r3', 'analog-potentiometer', 'potentiometer', 6, 'Bản nháp C++ bài biến trở'],
  ['arduino-uno-r3', 'analog-ldr', 'ldr', 7, 'Bản nháp C++ bài LDR'],
  ['arduino-nano-classic', 'analog-potentiometer', 'potentiometer', 6, 'Bản nháp C++ bài biến trở'],
  ['arduino-nano-classic', 'ir-alert', 'ir-sensor', 6, 'Bản nháp C++ bài cảm biến'],
  ['arduino-mega-2560-r3', 'analog-potentiometer', 'potentiometer', 6, 'Bản nháp C++ bài biến trở'],
  ['arduino-mega-2560-r3', 'analog-ldr', 'ldr', 7, 'Bản nháp C++ bài LDR'],
]) test('qualified guided V5 opt-in preserves ' + boardId + ' ' + id + ' and learner code', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: id === 'analog-potentiometer' ? 375 : 1440, height: 900 })
  const breadboard = await openLesson(page, id, boardId)
  await expect(breadboard).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Lắp dây · breadboard', exact: true })).toHaveAttribute('aria-pressed', 'true')
  const oldDraft = await loadDraft(page)
  expect(await readNewDraft(page, id)).toBeNull()
  await step(page, 'Viết code')
  if (id !== 'analog-ldr') await page.getByRole('button', { name: 'Tự viết C++', exact: true }).click()
  const editor = page.getByRole('textbox', { name: input, exact: true })
  const userCode = await editor.inputValue() + '\n// ghi chu rieng cua hoc vien'
  await editor.fill(userCode)
  await step(page, 'Lắp mạch')
  await breadboard.click()
  const diagram = page.getByRole('region', { name: 'Lắp mạch trên breadboard', exact: true })
  await expect(diagram.locator('[data-diagram-wire]').first()).toBeVisible()
  expect(await readNewDraft(page, id)).toBeNull()
  await breadboard.click()
  await createDraft(page).first().click()
  await expect.poll(() => readNewDraft(page, id)).not.toBeNull()
  const saved = JSON.parse(await readNewDraft(page, id))
  expect([saved.lessonId, saved.circuit.lessonId, saved.boardId]).toEqual([id, id, boardId])
  expect(saved.circuit.parts.some(p => p.type === component)).toBe(true)
  expect(saved.circuit.wires).toHaveLength(wires)
  if (id !== 'ir-alert')
    expect(saved.workspaceFields[id === 'analog-potentiometer' ? 'analogCppDraft' : 'code']).toBe(userCode)
  expect(await loadDraft(page)).toBe(oldDraft)
  await page.getByRole('button', { name: 'Sơ đồ nguyên lý', exact: true }).click()
  await expect(page.getByRole('group', { name: 'Sơ đồ nguyên lý của mạch' })).toBeVisible()
  await expect(page.getByText(/chưa có symbol nguyên lý được hỗ trợ/)).toHaveCount(0)
  await page.getByRole('button', { name: 'Lắp mạch · 3D', exact: true }).click()
  await expect(page.locator('.assembly-stage-view canvas')).toBeVisible()
  expect(JSON.parse(await readNewDraft(page, id)).circuit).toEqual(saved.circuit)
  if (id === 'analog-potentiometer' && boardId === 'esp32-devkit') {
    await expect(await openLesson(page, 'ultrasonic-distance')).toBeEnabled()
    expect(JSON.parse(await readNewDraft(page, id)).circuit).toEqual(saved.circuit)
    await openLesson(page, id)
  } else {
    await page.reload()
    await step(page, 'Lắp mạch')
  }
  await expect(diagram.locator('[data-diagram-wire]')).toHaveCount(wires)
  await expect(createDraft(page)).toHaveCount(0)
  expect(JSON.parse(await readNewDraft(page, id)).circuit).toEqual(saved.circuit)
  await step(page, 'Viết code')
  await expect(editor).toHaveValue(userCode)
})

test('unqualified Nano LDR shows the sample breadboard and the original guided logic but not V5', async ({ page }) => {
  await page.goto('/build?lesson=analog-ldr&guided=1&board=arduino-nano-classic')
  await step(page, 'Lắp mạch')
  await expect(page.getByRole('button', { name: 'Lắp dây · breadboard', exact: true })).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Mạch lắp thử · logic', exact: true })).toBeEnabled()
  await expect(createDraft(page)).toHaveCount(0)
  expect(await readNewDraft(page, 'analog-ldr')).toBeNull()
})

test('a link to another qualified board does not replace the saved V5 board and circuit', async ({ page }) => {
  const lesson = 'analog-potentiometer'
  const breadboard = await openLesson(page, lesson, 'esp32-devkit')
  await breadboard.click()
  await createDraft(page).first().click()
  await expect.poll(() => readNewDraft(page, lesson)).not.toBeNull()
  const saved = JSON.parse(await readNewDraft(page, lesson))
  expect(saved.boardId).toBe('esp32-devkit')
  await openLesson(page, lesson, 'arduino-uno-r3')
  await expect(page.getByRole('region', { name: 'Lắp mạch trên breadboard', exact: true }).locator('[data-diagram-wire]')).toHaveCount(saved.circuit.wires.length)
  const current = JSON.parse(await readNewDraft(page, lesson))
  expect(current.boardId).toBe('esp32-devkit')
  expect(current.circuit).toEqual(saved.circuit)
  await expect(createDraft(page)).toHaveCount(0)
})
