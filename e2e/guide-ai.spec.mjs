import { test, expect } from '@playwright/test'

const model = 'qwen3.5:2b'
const answer = 'Điện trở nối tiếp giúp giới hạn dòng qua LED.'
async function openGuide(page, path = '/app') {
  await page.addInitScript(() => {
    if (window === window.top) localStorage.setItem('mm-tour-seen', JSON.stringify({ 'app-home': 1, library: 1, lesson: 1 }))
  })
  await page.goto(path)
  await page.getByRole('button', { name: 'Trợ giúp', exact: true }).click()
  await page.locator('.help-menu-panel').getByRole('button', { name: /Hỏi Mở/ }).click()
  return page.getByRole('dialog', { name: 'Mở — bạn đồng hành học điện tử' })
}

test('mobile OpenAI is explicit and carries source-bound conversation without private context', async ({ page }, info) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const requests = []
  let statusChecks = 0
  await page.route('**/api/guide-ai/status', route => {
    statusChecks++
    return route.fulfill({ json: { state: 'ready', model: 'gpt-6-luna', provider: 'openai' } })
  })
  await page.route('**/api/guide-ai/chat', async route => {
    requests.push(route.request().postDataJSON())
    await route.fulfill({ json: { status: 'answered', model: 'gpt-6-luna', answer: answer + ' [S1]', sourceIds: ['S1'] } })
  })
  const panel = await openGuide(page, '/app/boards?board=arduino-uno-r3')
  await panel.getByRole('button', { name: 'Hỏi đáp', exact: true }).click()
  await panel.getByRole('textbox', { name: 'Câu hỏi của bạn' }).fill('Vì sao LED cần điện trở?')
  await panel.getByRole('button', { name: 'Tìm câu trả lời' }).click()
  await expect(panel.locator('.guide-results article').first()).toBeVisible()
  expect(statusChecks).toBe(0)
  await panel.getByRole('button', { name: 'Hỏi AI', exact: true }).click()
  await expect(panel.getByText('Hướng dẫn, tra cứu và hỏi AI', { exact: true })).toBeVisible()
  await expect(panel.getByText(/OpenAI xử lý câu hỏi/)).toBeVisible()
  const input = panel.getByRole('textbox', { name: 'Câu hỏi cho Mở AI' })
  const send = panel.getByRole('button', { name: 'Gửi câu hỏi tới AI' })
  await expect(panel.getByRole('checkbox', { name: 'Dùng ngữ cảnh bài đang mở' })).not.toBeChecked()
  await input.fill('Vì sao LED cần điện trở?')
  expect(requests).toHaveLength(0)
  await send.click()
  const conversation = panel.getByRole('log')
  await expect(conversation).toContainText(answer)
  await expect(conversation.locator('.guide-ai-answer').last()).toBeInViewport({ ratio: 0.95 })
  await expect(conversation.getByRole('link').first()).toHaveAttribute('href', /^(\/|https:\/\/)/)
  expect(requests[0].history).toEqual([])
  expect(requests[0].evidence[0]).toEqual({ id: 'S1', title: expect.any(String), text: expect.any(String) })
  await input.fill('Cho ví dụ')
  await send.click()
  await expect(conversation.locator('article')).toHaveCount(2)
  await expect(conversation.locator('.guide-ai-answer').last()).toBeInViewport({ ratio: 0.95 })
  expect(requests[1].history).toEqual([{ question: 'Vì sao LED cần điện trở?', answer: answer + ' [S1]' }])
  await input.fill('Arduino Uno R3 GPIO 999 nối như thế nào')
  await send.click()
  await expect(panel.getByText(/chưa xác minh yêu cầu chân cụ thể/)).toBeVisible()
  expect(requests).toHaveLength(2)
  await page.screenshot({ path: info.outputPath('ai-chat-375.png') })
})

test('provider unavailable keeps deterministic local troubleshooting available', async ({ page }) => {
  await page.route('**/api/guide-ai/status', route => route.fulfill({ json: { state: 'model-missing', model } }))
  const panel = await openGuide(page)
  await panel.getByRole('button', { name: 'Hỏi AI', exact: true }).click()
  await expect(panel.getByText(/Model được chọn chưa có trên máy/)).toBeVisible()
  await panel.getByRole('textbox', { name: 'Câu hỏi cho Mở AI' }).fill('Vì sao LED cần điện trở?')
  await expect(panel.getByRole('button', { name: 'Gửi tới AI trên máy' })).toBeDisabled()
  await panel.getByRole('button', { name: 'Tra cứu cục bộ' }).click()
  await expect(panel.locator('.guide-results article').first()).toBeVisible()
})

test('a completed AI answer is still visible after visiting the context tab', async ({ page }) => {
  await page.route('**/api/guide-ai/status', route => route.fulfill({ json: { state: 'ready', model, provider: 'ollama' } }))
  await page.route('**/api/guide-ai/chat', route => route.fulfill({
    json: { status: 'answered', model, answer, sourceIds: ['S1'] },
  }))
  const panel = await openGuide(page)
  await panel.getByRole('button', { name: 'Hỏi AI', exact: true }).click()
  await panel.getByRole('textbox', { name: 'Câu hỏi cho Mở AI' }).fill('Vì sao LED cần điện trở?')
  await panel.getByRole('button', { name: 'Gửi tới AI trên máy' }).click()
  await expect(panel.getByRole('log')).toContainText(answer)
  await panel.getByRole('button', { name: 'Đang làm', exact: true }).click()
  await expect(panel.getByRole('region', { name: 'Ngữ cảnh đang làm' })).toBeVisible()
  await panel.getByRole('button', { name: 'Hỏi AI', exact: true }).click()
  await expect(panel.getByRole('log')).toContainText(answer)
})

test('OpenAI mode discloses transfer and includes board context only after opt-in', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.route('**/api/guide-ai/status', route => route.fulfill({
    json: { state: 'ready', provider: 'openai', model: 'gpt-test' },
  }))
  const requests = []
  await page.route('**/api/guide-ai/chat', route => {
    requests.push(route.request().postDataJSON())
    return route.fulfill({
      json: { status: 'answered', model: 'gpt-test', answer: `${answer} [S1]`, sourceIds: ['S1'], followUps: ['Tính điện trở thế nào?'] },
    })
  })
  const panel = await openGuide(page, '/app/boards?board=arduino-uno-r3&view=top')
  await panel.getByRole('button', { name: 'Hỏi AI', exact: true }).click()
  await expect(panel.getByText(/OpenAI xử lý câu hỏi/)).toBeVisible()
  const input = panel.getByRole('textbox', { name: 'Câu hỏi cho Mở AI' })
  await panel.getByRole('checkbox', { name: 'Dùng ngữ cảnh bài đang mở' }).check()
  await input.fill('Vì sao LED cần điện trở?')
  await panel.getByRole('button', { name: 'Gửi câu hỏi tới AI' }).click()
  await expect(panel.getByRole('log')).toContainText('[S1]')
  expect(requests[0].evidence[0]).toMatchObject({ id: 'S0', text: expect.stringContaining('arduino-uno-r3') })
  await panel.getByRole('button', { name: 'Tính điện trở thế nào?' }).click()
  await expect(input).toHaveValue('Tính điện trở thế nào?')
})

test('asking about a selected pin opens Mở with a question and awaits confirmation', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ library: 1 })))
  await page.goto('/app/boards?board=arduino-uno-r3&view=top&pin=pin-1')
  await page.getByRole('button', { name: 'Hỏi Mở về chân này' }).click()
  const panel = page.getByRole('dialog', { name: 'Mở — bạn đồng hành học điện tử' })
  await expect(panel.getByRole('textbox', { name: 'Câu hỏi của bạn' })).toHaveValue(/D0\/RX.*Uno/i)
  await expect(panel.locator('.guide-results article')).toHaveCount(0)
})

test('canceling a response ignores late content and keeps the pending question for retry', async ({ page }) => {
  await page.route('**/api/guide-ai/status', route => route.fulfill({ json: { state: 'ready', model } }))
  let release, started
  const waiting = new Promise(resolve => { release = resolve })
  const requestStarted = new Promise(resolve => { started = resolve })
  let attempts = 0
  await page.route('**/api/guide-ai/chat', async route => {
    attempts++
    started()
    await waiting
    await route.fulfill({ json: { status: 'answered', model, answer, sourceIds: ['S1'] } }).catch(() => {})
  })
  const panel = await openGuide(page)
  await panel.getByRole('button', { name: 'Hỏi AI', exact: true }).click()
  const input = panel.getByRole('textbox', { name: 'Câu hỏi cho Mở AI' })
  await input.fill('Vì sao LED cần điện trở?')
  await panel.getByRole('button', { name: 'Gửi tới AI trên máy' }).click()
  await requestStarted
  await panel.getByRole('button', { name: 'Dừng trả lời' }).click()
  release()
  await expect(panel.getByText('Đã dừng lượt trả lời.')).toBeVisible()
  await expect(panel.getByRole('log')).toHaveCount(0)
  await expect(input).toHaveValue('Vì sao LED cần điện trở?')
  expect(attempts).toBe(1)
})

const syntheticContextMarker = 'ASTRA_SYNTHETIC_PREVIOUS_CIRCUIT'
async function loadGuideFixture(page, sample) {
  await page.getByRole('combobox', { name: 'Mạch mẫu', exact: true }).selectOption(sample)
  await page.getByRole('button', { name: 'Dựng mạch mẫu', exact: true }).click()
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1') ?? 'null')?.sampleId)).toBe(sample)
}
async function openCurrentCircuitAi(page) {
  const open = page.getByRole('button', { name: 'Hỏi Mở về mạch này', exact: true })
  if (!await open.isVisible()) await page.getByRole('button', { name: 'Thao tác', exact: true }).click()
  await open.click()
  const panel = page.getByRole('dialog', { name: 'Mở — bạn đồng hành học điện tử' })
  await panel.getByRole('button', { name: 'Hỏi AI', exact: true }).click()
  return panel
}
async function askCurrentCircuitAi(panel, question) {
  await panel.getByRole('textbox', { name: 'Câu hỏi cho Mở AI' }).fill(question)
  await panel.getByRole('button', { name: 'Gửi câu hỏi tới AI', exact: true }).click()
}
test('a different circuit clears consent without resending previous context-derived history', async ({ page }) => {
  test.setTimeout(85000)
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  await page.route('**/api/local-tools/**', route => route.fulfill({ status: 404 }))
  await page.route('**/api/guide-ai/status', route => route.fulfill({ json: { state: 'ready', model: 'gpt-test', provider: 'openai' } }))
  const requests = []
  await page.route('**/api/guide-ai/chat', (route) => {
    const payload = route.request().postDataJSON()
    requests.push(payload)
    const ref = payload.evidence[0].id
    const text = requests.length === 1 ? syntheticContextMarker : 'Điện trở giới hạn dòng qua LED.'
    return route.fulfill({ json: { status: 'answered', model: 'gpt-test', answer: text + ' [' + ref + ']', sourceIds: [ref] } })
  })
  await page.goto('/build/freestyle?board=esp32-devkit')
  await loadGuideFixture(page, 'servo-pulse')
  const first = await openCurrentCircuitAi(page)
  const consent = first.getByRole('checkbox', { name: 'Dùng ngữ cảnh bài đang mở' })
  await expect(consent).not.toBeChecked()
  await consent.check()
  await askCurrentCircuitAi(first, 'Tôi nên kiểm tra gì trong mạch đang lắp?')
  await expect(first.getByRole('log')).toContainText(syntheticContextMarker)
  expect(requests[0].evidence[0]).toMatchObject({ id: 'S0', text: expect.stringContaining('5 dây') })
  await first.getByRole('button', { name: 'Thu gọn Mở' }).click()
  await loadGuideFixture(page, 'button-led')
  const second = await openCurrentCircuitAi(page)
  await expect(second.getByRole('checkbox', { name: 'Dùng ngữ cảnh bài đang mở' })).not.toBeChecked()
  await expect(second.getByRole('log')).toContainText(syntheticContextMarker)
  await askCurrentCircuitAi(second, 'Vì sao LED cần điện trở?')
  await expect.poll(() => requests.length).toBe(2)
  expect(requests[1].history).toEqual([])
  expect(requests[1].evidence.some(e => e.id === 'S0')).toBe(false)
  await expect(second.locator('.guide-ai-answer')).toHaveCount(2)
  await askCurrentCircuitAi(second, 'Vì sao vậy?')
  await expect.poll(() => requests.length).toBe(3)
  expect(requests[2].history).toHaveLength(1)
  expect(requests[2].history[0].question).toBe('Vì sao LED cần điện trở?')
  expect(JSON.stringify(requests[2])).not.toContain(syntheticContextMarker)
})

test('changing the active circuit aborts a pending contextual answer and does not surface the prior pending answer', async ({ page }) => {
  test.setTimeout(85000)
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  await page.route('**/api/local-tools/**', route => route.fulfill({ status: 404 }))
  await page.route('**/api/guide-ai/status', route => route.fulfill({ json: { state: 'ready', model: 'gpt-test', provider: 'openai' } }))
  let release, began
  const waitForRelease = new Promise(resolve => { release = resolve })
  const waitForStart = new Promise(resolve => { began = resolve })
  await page.route('**/api/guide-ai/chat', async route => {
    const payload = route.request().postDataJSON()
    const ref = payload.evidence[0].id
    began(payload)
    await waitForRelease
    await route.fulfill({ json: { status: 'answered', model: 'gpt-test', answer: syntheticContextMarker+' ['+ref+']', sourceIds:[ref] } }).catch(() => {})
  })
  try {
    await page.goto('/build/freestyle?board=esp32-devkit')
    await loadGuideFixture(page, 'servo-pulse')
    const first = await openCurrentCircuitAi(page)
    await first.getByRole('checkbox', { name: 'Dùng ngữ cảnh bài đang mở' }).check()
    await askCurrentCircuitAi(first, 'Tôi nên kiểm tra gì trong mạch đang lắp?')
    expect((await waitForStart).evidence[0].id).toBe('S0')
    await first.getByRole('button', { name: 'Thu gọn Mở' }).click()
    await loadGuideFixture(page, 'button-led')
    const second = await openCurrentCircuitAi(page)
    await expect(second.getByRole('checkbox', { name: 'Dùng ngữ cảnh bài đang mở' })).not.toBeChecked()
    await expect(second.getByText('Đã dừng câu hỏi về mạch cũ vì ngữ cảnh thay đổi.')).toBeVisible()
    await expect(second.getByRole('button', { name: 'Dừng trả lời' })).toHaveCount(0)
    release()
    await expect(second.getByText(syntheticContextMarker, { exact: false })).toHaveCount(0)
  } finally { release() }
})
