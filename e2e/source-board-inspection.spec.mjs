import { expect, test } from '@playwright/test'

const samples = [
  ['arduino-uno-r4-minima', 'cad-r26', 'WF04H1372BTL'],
  ['arduino-uno-r4-wifi', 'cad-r60', 'R60'],
  ['arduino-nano-esp32', 'cad-r22', 'R22'],
  ['adafruit-qtpy-esp32-c3-5405', 'cad-q2', 'Q2'],
  ['adafruit-feather-esp32-s3-5323', 'cad-chg', 'CHG'],
  ['adafruit-feather-esp32-s3-tft-5483', 'cad-chg', 'CHG', 'back'],
  ['arduino-nano-every', 'model-c1', '4n7-0805'],
  ['seeed-xiao-esp32-s3', 'source-usb-type-c-step', 'USB-C'],
]
test.beforeEach(async ({page, context}) => {
  await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  await page.route('**/api/local-tools/**', route => route.fulfill({ status: 404 }))
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
})

test('the workbench requests only the selected board source records', async ({ page }) => {
  const requests = []
  page.on('request', request => {
    if (request.resourceType() !== 'fetch') return
    const match = new URL(request.url()).pathname.match(/\/(arduinoSourceInspectionR23|arduinoPcbLookupR28|adafruitSourceInspectionR24|featherOnboardPadLookupR17|qtPyOnboardPadLookupR18|nanoEverySourceInspectionR25|xiaoS3SourceInspectionR27)(?:-[^/]+)?\.(?:json|js)$/)
    if (match) requests.push(match[1])
  })
  await page.goto('/build/freestyle?board=esp32-devkit')
  await expect(page.locator('[data-board-art="esp32-devkit"]')).toBeVisible({ timeout: 25_000 })
  await expect(page.getByText('Tra cứu linh kiện trên board', { exact: true })).toBeVisible()
  expect(requests).toEqual([])

  await page.goto('/build/freestyle?board=seeed-xiao-esp32-s3')
  await expect(page.locator('[data-board-feature-2d="source-usb-type-c-step"]').first()).toBeVisible({ timeout: 25_000 })
  expect([...new Set(requests)]).toEqual(['xiaoS3SourceInspectionR27'])
})

test('Arduino source data failure leaves pins usable and can be retried in both views', async ({page}) => {
  test.setTimeout(110_000)
  let offline = true
  await page.route(/\/arduinoSourceInspectionR23(?:-[^/]+)?\.(?:json|js)(?:\?.*)?$/, route => offline && route.request().resourceType() === 'fetch' ? route.fulfill({ status: 503 }) : route.continue())
  await page.goto('/build/freestyle?board=arduino-uno-r4-minima')
  await expect(page.locator('[data-board-art="arduino-uno-r4-minima"]')).toBeVisible({ timeout: 25_000 })
  const endpoint = page.locator('[data-diagram-endpoint="board:jdigital-3"]').first()
  await expect(endpoint).toBeVisible()
  await endpoint.focus()
  await expect(page.locator('[data-board-pin-info="jdigital-3"]')).toBeVisible()

  await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  await expect(scene.locator('canvas')).toBeVisible()
  await scene.getByText(/^Chọn chân trong 3D/).click()
  await scene.locator('button[data-pin-key="board:jdigital-3"]').click()
  await expect(scene.locator('button[data-pin-key="board:jdigital-3"]')).toHaveAttribute('aria-pressed', 'true')
  const stored = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  await expect(scene.getByRole('status').filter({ hasText: 'Phần tra cứu bổ sung chưa tải được' })).toBeVisible()
  offline = false
  await scene.getByRole('button', { name: 'Thử tải lại dữ liệu tra cứu' }).click()
  await scene.locator('.freestyle-feature-list summary').click()
  const select3d = scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true })
  await select3d.selectOption('cad-r26')
  await expect(scene.getByRole('button', { name: 'Phóng gần linh kiện' })).toBeEnabled()
  await page.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).click()
  await expect(page.locator('[data-board-feature-2d="cad-r26"]').first()).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(stored)

  // A different dataset needs its own transient failure and retry in the 2D surface.
  await page.route(/\/xiaoS3SourceInspectionR27(?:-[^/]+)?\.(?:json|js)(?:\?.*)?$/, route => offline && route.request().resourceType() === 'fetch' ? route.fulfill({ status: 503 }) : route.continue())
  offline = true
  await page.goto('/build/freestyle?board=seeed-xiao-esp32-s3')
  await page.getByText('Tra cứu linh kiện trên board', { exact: true }).click()
  await expect(page.getByText('Đang dùng dữ liệu có sẵn của board. Phần tra cứu bổ sung chưa tải được.', { exact: true })).toBeVisible()
  offline = false
  await page.getByRole('button', { name: 'Thử tải lại dữ liệu tra cứu' }).click()
  await expect(page.locator('[data-board-feature-2d="source-usb-type-c-step"]').first()).toBeVisible()
})

test('the catalog can retry source data without leaving the selected board pin', async ({ page }) => {
  test.setTimeout(90_000)
  let offline = true
  await page.route(/\/xiaoS3SourceInspectionR27(?:-[^/]+)?\.json(?:\?.*)?$/, route =>
    offline && route.request().resourceType() === 'fetch' ? route.fulfill({ status: 503 }) : route.continue())
  await page.goto('/boards?board=seeed-xiao-esp32-s3&view=top&pin=xiao-s3-gnd')
  const top = page.getByRole('region', { name: 'Mặt board 2D' })
  const pin = top.locator('[data-board-pad="xiao-s3-gnd"]')
  await expect(pin).toHaveAttribute('data-active', 'true')
  const feature = top.locator('[data-board-feature-id="source-usb-type-c-step"]').first()
  await expect(feature).toHaveCount(0)
  const retry = page.getByRole('button', { name: 'Thử tải lại dữ liệu tra cứu', exact: true })

  await Promise.all([
    page.waitForResponse(response => /\/xiaoS3SourceInspectionR27(?:-[^/]+)?\.json(?:\?.*)?$/.test(response.url()) && response.status() === 503),
    retry.click({ timeout: 8_000 }),
  ])
  await expect(retry).toBeEnabled()
  await expect(feature).toHaveCount(0)
  offline = false
  await retry.click()
  await expect(feature).toBeVisible({ timeout: 25_000 })
  await expect(retry).toHaveCount(0)
  await expect(pin).toHaveAttribute('data-active', 'true')
  expect(new URL(page.url()).searchParams.get('pin')).toBe('xiao-s3-gnd')
  await page.getByRole('button', { name: 'PCB 3D', exact: true }).click()
  const chosen = page.getByRole('button', { name: /USB-C/ }).filter({ hasText: 'USB-C' }).first()
  await expect(chosen).toBeVisible()
})

for (const surface of ['Bàn lắp 3D', 'Thư viện']) {
  test('recovers when the board source records stall in ' + surface, async ({ page }) => {
    const catalog = surface === 'Thư viện'
    const records = catalog ? /\/xiaoS3SourceInspectionR27(?:-[^/]+)?\.json(?:\?.*)?$/
      : /\/arduinoSourceInspectionR23(?:-[^/]+)?\.json(?:\?.*)?$/
    let recovering = false
    let pendingRequests = 0
    let release
    const hold = new Promise(resolve => { release = resolve })
    await page.route(records, async route => {
      if (route.request().resourceType() === 'fetch' && !recovering) {
        pendingRequests++
        await hold
        await route.abort('failed').catch(() => undefined)
        return
      }
      await route.continue()
    })
    const started = page.waitForRequest(request => request.resourceType() === 'fetch' && records.test(request.url()))
    try {
      await page.goto(catalog ? '/boards?board=seeed-xiao-esp32-s3&view=top&pin=xiao-s3-gnd'
        : '/build/freestyle?board=arduino-uno-r4-minima')
      if (!catalog) await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
      await started
      const region = page.getByRole('region', { name: catalog ? 'Mặt board 2D' : 'Lắp mạch 3D', exact: true })
      const retry = (catalog ? page : region).getByRole('button', { name: 'Thử tải lại dữ liệu tra cứu', exact: true })
      await expect(retry).toBeVisible({ timeout: 9_000 })
      expect(pendingRequests).toBe(1)
      const snapshot = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
      if (catalog) await expect(region.locator('[data-board-pad="xiao-s3-gnd"]')).toHaveAttribute('data-active', 'true')
      else {
        await region.getByText(/^Chọn chân trong 3D/).click()
        const pin = region.locator('button[data-pin-key="board:jdigital-3"]')
        await pin.click()
        await expect(pin).toHaveAttribute('aria-pressed', 'true')
      }
      recovering = true
      release()
      await Promise.all([
        page.waitForResponse(response => records.test(response.url()) && response.status() === 200),
        retry.click(),
      ])
      await expect(retry).toHaveCount(0)
      if (catalog) {
        await expect(region.locator('[data-board-feature-id="source-usb-type-c-step"]').first()).toBeVisible()
        await expect(region.locator('[data-board-pad="xiao-s3-gnd"]')).toHaveAttribute('data-active', 'true')
      } else {
        await region.locator('.freestyle-feature-list summary').click()
        await region.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true }).selectOption('cad-r26')
        await expect(region.getByRole('button', { name: 'Phóng gần linh kiện', exact: true })).toBeEnabled()
      }
      expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(snapshot)
    } finally {
      release()
    }
  })
}



test('workbench keeps the last explicitly inspected pin or board component across 2D and 3D', async ({ page }) => {
  await page.goto('/build/freestyle?board=arduino-uno-r4-minima')
  const draft = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  await expect.poll(async () => JSON.parse(await draft())?.boardId).toBe('arduino-uno-r4-minima')
  const saved = await draft()
  const view3D = page.getByRole('button', { name: 'Lắp mạch 3D', exact: true })
  const view2D = page.getByRole('button', { name: 'Lắp mạch 2D', exact: true })
  await view3D.click()
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  await scene.locator('.freestyle-feature-list summary').click()
  const parts = scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true })
  await parts.selectOption('cad-r26')
  const feature = scene.locator('[data-board-feature-3d="cad-r26"]')
  await expect(feature).toBeVisible()
  await scene.getByText(/^Chọn chân trong 3D/).click()
  const pin = scene.locator('button[data-pin-key="board:jdigital-3"]')
  await pin.focus()
  await expect(feature).toBeVisible()
  await pin.press('Enter')
  await expect(pin).toHaveAttribute('aria-pressed', 'true')
  await expect(parts).toHaveValue('')
  await expect(feature).toHaveCount(0)
  await view2D.click()
  await expect(page.locator('[data-board-pin-info="jdigital-3"]')).toBeVisible()
  await expect(page.locator('[data-board-feature-info]')).toHaveCount(0)

  await page.getByText('Tra cứu linh kiện trên board', { exact: true }).click()
  const parts2D = page.getByRole('combobox', { name: /Chọn linh kiện hoặc nhóm CAD trong 2D/ })
  await parts2D.selectOption('cad-r26')
  await expect(page.locator('[data-board-feature-info="cad-r26"]')).toBeVisible()
  await expect(page.locator('[data-board-pin-info="jdigital-3"]')).toHaveCount(0)
  await view3D.click()
  await expect(feature).toBeVisible()
  await scene.getByText(/^Chọn chân trong 3D/).click()
  await expect(pin).toHaveAttribute('aria-pressed', 'false')
  expect(await draft()).toBe(saved)

  await page.getByRole('button', { name: 'Mở bảng thao tác', exact: true }).click()
  await page.getByRole('tab', { name: /Chọn board/ }).click()
  const boards = page.getByRole('radio')
  await boards.and(page.locator('[value="arduino-uno-r4-wifi"]')).click()
  await expect.poll(async () => JSON.parse(await draft())?.boardId).toBe('arduino-uno-r4-wifi')
  await expect(feature).toHaveCount(0)
  await scene.getByText(/^Chọn chân trong 3D/).click()
  await expect(pin).toHaveAttribute('aria-pressed', 'false')
})


test('workbench keeps a wire in progress while the user inspects an onboard component', async ({ page }) => {
  await page.goto('/build/freestyle?board=arduino-uno-r4-minima&part=resistor')
  const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1')))
  await expect.poll(async () => (await read())?.doc.parts.some(part => part.type === 'resistor')).toBe(true)
  const resistor = (await read()).doc.parts.find(part => part.type === 'resistor')
  const view2D = page.getByRole('button', { name: 'Lắp mạch 2D', exact: true })
  await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  await scene.getByText(/^Chọn chân trong 3D/).click()
  const pin = scene.locator('button[data-pin-key="board:jdigital-3"]')
  const connect = scene.getByRole('button', { name: /^Nối dây tại / })
  await pin.click()
  await connect.click()
  await expect(scene.getByText(/^Đang nối từ/)).toBeVisible()

  await scene.locator('.freestyle-feature-list summary').click()
  const parts = scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true })
  await parts.selectOption('cad-r26')
  await expect(scene.locator('[data-board-feature-3d="cad-r26"]')).toBeVisible()
  await expect(scene.getByText(/^Đang nối từ/)).toBeVisible()
  await expect(pin).toHaveAttribute('aria-pressed', 'false')
  await expect(connect).toHaveCount(0)
  await view2D.click()
  await expect(page.locator('[data-board-feature-info="cad-r26"]')).toBeVisible()
  await expect(page.getByText(/^Đang nối từ/)).toBeVisible()
  await page.locator(`[data-diagram-endpoint="${resistor.id}:a"]`).press('Enter')
  await expect.poll(async () => (await read()).doc.wires).toMatchObject([{
    from: { kind: 'pin', partId: 'board', pinId: 'jdigital-3' },
    to: { kind: 'pin', partId: resistor.id, pinId: 'a' },
  }])
  await expect(page.locator('[data-board-feature-info="cad-r26"]')).toHaveCount(0)
})

test('3D recovers from a real WebGL context loss with the same selected board component', async ({ page }) => {
  await page.goto('/build/freestyle?board=arduino-uno-r4-minima')
  await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  const canvas = scene.locator('canvas')
  await scene.locator('.freestyle-feature-list summary').click()
  const picker = scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true })
  await picker.selectOption('cad-r26')
  const focus = scene.getByRole('button', { name: 'Phóng gần linh kiện', exact: true })
  const top = scene.getByRole('button', { name: 'Nhìn từ trên', exact: true })
  await expect(focus).toBeEnabled()
  const draft = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  expect(JSON.parse(draft).boardId).toBe('arduino-uno-r4-minima')
  await canvas.evaluate(element => {
    const gl = element.getContext('webgl2')
    const extension = gl?.getExtension('WEBGL_lose_context')
    if (!extension || gl.isContextLost()) throw new Error('The Chrome fixture needs an active WebGL2 context')
    window.mmTestRestoreContext = () => extension.restoreContext()
    extension.loseContext()
  })
  await expect.poll(() => canvas.evaluate(element => element.getContext('webgl2').isContextLost())).toBe(true)
  await expect(scene.getByRole('alert')).toContainText('WebGL tạm bị mất')
  await expect(picker).toHaveValue('cad-r26')
  await expect(scene.locator('[data-board-feature-3d="cad-r26"]')).toBeVisible()
  await expect(top).toBeDisabled()
  await expect(focus).toBeDisabled()
  await expect(scene.getByRole('button', { name: 'Thử lại 3D', exact: true })).toHaveCount(0)
  await page.evaluate(() => window.mmTestRestoreContext())
  await expect(scene.getByRole('alert')).toHaveCount(0)
  await expect(top).toBeEnabled()
  await expect(focus).toBeEnabled()
  await focus.click()
  await expect(picker).toHaveValue('cad-r26')
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(draft)
})

test('3D retries startup on the same canvas when WebGL is temporarily unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    let blocked = true
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (name, ...options) {
      return blocked && name === 'webgl2' ? null : getContext.call(this, name, ...options)
    }
    window.mmTestEnableWebGL = () => { blocked = false }
  })
  await page.goto('/build/freestyle?board=arduino-uno-r4-minima')
  await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  const canvas = scene.locator('canvas')
  await expect(scene.getByRole('alert')).toContainText('WebGL')
  await scene.locator('.freestyle-feature-list summary').click()
  const picker = scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true })
  await picker.selectOption('cad-r26')
  await expect(scene.locator('[data-board-feature-3d="cad-r26"]')).toBeVisible()
  const draft = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  expect(JSON.parse(draft).boardId).toBe('arduino-uno-r4-minima')
  const retry = scene.getByRole('button', { name: 'Thử lại 3D', exact: true })
  await expect(retry).toBeVisible()
  await retry.click()
  await expect(scene.getByRole('alert')).toContainText('WebGL')
  await expect(retry).toBeEnabled()
  await expect(retry).toBeFocused()
  await page.evaluate(() => window.mmTestEnableWebGL())
  await retry.press('Enter')
  await expect.poll(() => canvas.evaluate(element => Boolean(element.getContext('webgl2')))).toBe(true)
  await expect(scene.getByRole('alert')).toHaveCount(0)
  await expect(picker).toHaveValue('cad-r26')
  await expect(scene.getByRole('button', { name: 'Phóng gần linh kiện', exact: true })).toBeEnabled()
  await expect(scene.locator('.freestyle-pin-list summary').first()).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(scene.getByRole('searchbox', { name: 'Tìm chân 3D' })).toBeFocused()
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(draft)
})


test('a stalled Arduino R28 lookup keeps verified R23 bodies usable in 3D', async ({ page }) => {
  const records = /\/arduinoPcbLookupR28(?:-[^/?]+)?\.json(?:\?.*)?$/
  const isData = request => records.test(request.url()) && !new URL(request.url()).searchParams.has('url')
  let recovering = false
  let release
  const hold = new Promise(resolve => { release = resolve })
  await page.route(records, async route => {
    if (isData(route.request()) && !recovering) {
      await hold
      await route.abort('failed').catch(() => undefined)
      return
    }
    await route.continue()
  })
  const first = page.waitForRequest(isData)
  try {
    await page.goto('/build/freestyle?board=arduino-uno-r4-minima')
    await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
    await first
    const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    const retry = scene.getByRole('button', { name: 'Thử tải lại dữ liệu tra cứu', exact: true })
    await expect(retry).toBeVisible({ timeout: 9_000 })
    await scene.locator('.freestyle-feature-list summary').click()
    const picker = scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true })
    const listOnly = 'cad-source-pcb-vin-5f-top1'
    await expect(picker.locator(`option[value="${listOnly}"]`)).toHaveCount(0)
    await picker.selectOption('cad-r26')
    const focus = scene.getByRole('button', { name: 'Phóng gần linh kiện', exact: true })
    await expect(focus).toBeEnabled()
    const draft = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
    expect(JSON.parse(draft).boardId).toBe('arduino-uno-r4-minima')
    recovering = true
    release()
    await Promise.all([
      page.waitForResponse(response => isData(response.request()) && response.status() === 200),
      retry.click(),
    ])
    await expect(retry).toHaveCount(0)
    await expect(picker).toHaveValue('cad-r26')
    await picker.selectOption(listOnly)
    await expect(scene.locator('[data-board-feature-3d]')).toContainText('VIN_TOP1')
    await expect(focus).toBeDisabled()
    expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(draft)
  } finally {
    release()
  }
})


for (const example of [
  { board: 'adafruit-qtpy-esp32-c3-5405', dataset: 'qtPyOnboardPadLookupR18', revision: 'R18', feature: 'cad-c8', reference: 'C8' },
  { board: 'adafruit-feather-esp32-s3-5323', dataset: 'featherOnboardPadLookupR17', revision: 'R17', feature: 'cad-chg', reference: 'CHG', catalog: true },
]) test(`recovers a stalled Adafruit pad lookup ${example.revision} while keeping R24 bodies`, async ({ page }) => {
  const records = new RegExp(`/${example.dataset}(?:-[^/?]+)?\\.json(?:\\?.*)?$`)
  const isData = request => records.test(request.url()) && !new URL(request.url()).searchParams.has('url')
  let recovering = false
  let release
  const hold = new Promise(resolve => { release = resolve })
  await page.route(records, async route => {
    if (isData(route.request()) && !recovering) {
      await hold
      await route.abort('failed').catch(() => undefined)
      return
    }
    await route.continue()
  })
  const started = page.waitForRequest(isData)
  try {
    await page.goto(example.catalog ? `/boards?board=${example.board}&view=top` : `/build/freestyle?board=${example.board}`)
    await started
    const top = example.catalog ? page.getByRole('region', { name: 'Mặt board 2D', exact: true }) : page
    const retry = page.getByRole('button', { name: 'Thử tải lại dữ liệu tra cứu', exact: true })
    if (!example.catalog) await page.getByText('Tra cứu linh kiện trên board', { exact: true }).click()
    await expect(retry).toBeVisible({ timeout: 9_000 })
    const marker = top.locator(`[${example.catalog ? 'data-board-feature-id' : 'data-board-feature-2d'}="${example.feature}"]`).first()
    await expect(marker).toBeVisible()
    if (example.catalog) {
      const pins = top.getByRole('combobox', { name: 'Chân header', exact: true })
      const firstPin = await pins.locator('option').nth(1).getAttribute('value')
      await pins.selectOption(firstPin)
      await expect(top.locator(`[data-board-pad="${firstPin}"]`)).toHaveAttribute('aria-pressed', 'true')
    } else {
      const endpoint = page.locator('[data-diagram-endpoint^="board:"]').first()
      await endpoint.focus()
      await expect(page.locator('[data-board-pin-info]')).toBeVisible()
    }
    const picker = top.getByRole('combobox', { name: example.catalog ? 'Linh kiện trên board' : /Chọn linh kiện hoặc nhóm CAD trong 2D/ })
    await picker.selectOption(example.feature)
    await expect(top.getByText(`Không tải được bảng pad/net ${example.revision}`, { exact: false })).toBeVisible()
    const draft = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
    recovering = true
    release()
    await Promise.all([
      page.waitForResponse(response => isData(response.request()) && response.status() === 200),
      retry.click(),
    ])
    await expect(retry).toHaveCount(0)
    await expect(picker).toHaveValue(example.feature)
    const table = top.locator(`[data-cad-pad-lookup-${example.revision.toLowerCase()}]`)
    await expect(table).toHaveAttribute('data-reference', example.reference)
    await table.locator('summary').click()
    await expect(table.locator('tbody tr')).not.toHaveCount(0)
    await expect(marker).toBeVisible()
    if (!example.catalog) {
      await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
      const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
      await expect(scene.locator(`[data-cad-pad-lookup-${example.revision.toLowerCase()}]`)).toHaveAttribute('data-reference', example.reference)
      await expect(scene.getByRole('button', { name: 'Phóng gần linh kiện', exact: true })).toBeEnabled()
      expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(draft)
    }
  } finally {
    release()
  }
})

for (const [board, id, label, face] of samples) test(`${board} catalog and bench share ${id} in 2D and 3D`, async ({page}) => {
  test.setTimeout(120_000)
  await page.goto(`/boards?board=${board}&view=top`)
  const top = page.getByRole('region', { name: 'Mặt board 2D' })
  if (face === 'back') await top.getByRole('button', { name: 'Mặt sau', exact: true }).click()
  const marker = top.locator(`[data-board-feature-id="${id}"]`).first()
  const padLookup = ['cad-r26', 'model-c1'].includes(id)
  await expect(marker).toBeVisible({timeout: 25_000})
  await marker.focus()
  await expect(top.locator('.top-board-inspector')).toContainText(label)
  await page.keyboard.press('Enter')
  await expect(top.getByRole('combobox', { name: 'Linh kiện trên board', exact: true })).toHaveValue(id)
  if (padLookup) await checkPadLookup(top)

  await page.goto(`/build/freestyle?board=${board}`)
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('machmo-freestyle-v1'))?.boardId), { timeout: 25_000 }).toBe(board)
  const draft = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  if (face === 'back') await page.getByRole('button', { name: 'Mặt dưới board', exact: true }).click()
  const feature = page.locator(`[data-board-feature-2d="${id}"]`).first()
  await expect(feature).toBeVisible({timeout: 25_000})
  await feature.focus()
  await expect(page.locator('[data-board-feature-info]')).toContainText(label)
  if (padLookup) {
    await feature.press('Enter')
    await checkPadLookup(page.locator('[data-board-feature-info]'))
  }
  await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D' }), canvas = scene.locator('canvas')
  await expect(canvas).toBeVisible()
  await expect(scene.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model', {timeout: 30_000})
  await scene.locator('.freestyle-feature-list summary').click()
  const picker = scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true })
  await picker.selectOption(id)
  await expect(scene.locator('[data-board-feature-3d]')).toHaveAttribute('data-board-feature-3d', id)
  await expect(scene.locator('[data-board-feature-3d]')).toContainText(label)
  await expect(scene.getByRole('button', { name: 'Phóng gần linh kiện', exact: true })).toBeEnabled()
  if (padLookup) await checkPadLookup(scene)
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(draft)
})

async function checkPadLookup(parent) {
  const table = parent.locator('[data-cad-pad-lookup-additional]')
  await expect(table.locator('summary')).toBeVisible()
  if (await table.getAttribute('open') === null) await table.locator('summary').click()
  await expect(table.locator('tbody tr')).toHaveCount(2)
  await expect(table.locator('tbody')).toContainText('GND')
}

test.describe('mobile board component inspection', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 812 } })

  test('touching the Uno IOH0 body beside D9 keeps the component selected across views', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
    await page.goto('/build/freestyle?board=arduino-uno-r3')
    const diagram = page.getByRole('region', { name: 'Mạch lắp thử nhìn từ trên xuống', exact: true })
    await diagram.getByRole('button', { name: 'Vừa khung 2D', exact: true }).tap()
    const art = diagram.locator('[data-board-art="arduino-uno-r3"]')
    const feature = art.locator('[data-board-feature-2d="component-IOH0"]').first()
    await expect(feature).toBeVisible({ timeout: 30000 })
    await art.evaluate(element => element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }))
    const point = await feature.evaluate(body => {
      const rect = body.getBoundingClientRect()
      const pinRect = body.closest('svg').querySelector('[data-circuit-endpoint="board:pin-10"]').getBoundingClientRect()
      const points = []
      for (const u of [.5, .25, .75, .1, .9]) for (const v of [.5, .25, .75, .1, .9]) {
        const x = Math.round(rect.left + rect.width * u), y = Math.round(rect.top + rect.height * v)
        if (document.elementFromPoint(x, y) !== body) continue
        points.push({ x, y, distance: Math.hypot(x - pinRect.left - pinRect.width / 2, y - pinRect.top - pinRect.height / 2) })
      }
      return points.sort((a, b) => a.distance - b.distance)[0]
    })
    expect(point).toBeTruthy()
    const draft = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
    await page.touchscreen.tap(point.x, point.y)
    await expect(diagram.locator('[data-board-feature-info]')).toHaveAttribute('data-board-feature-info', 'component-IOH0')
    await expect(page.getByText(/^Đang nối từ/)).toHaveCount(0)
    await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).tap()
    const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    await expect(scene.locator('[data-selected-feature-actions]')).toHaveAttribute('data-selected-feature-actions', 'component-IOH0')
    await page.getByRole('button', { name: 'Lắp mạch 2D', exact: true }).tap()
    await expect(diagram.locator('[data-board-feature-info]')).toHaveAttribute('data-board-feature-info', 'component-IOH0')
    expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(draft)
  })
})

async function installSceneProbe(page) {
  await page.evaluate(async () => {
    const code = await fetch('/src/components/freestyle/FreestyleAssemblyView.tsx').then(response => response.text())
    const url = [...code.matchAll(/from ["']([^"']+)["']/g)].map(match => match[1]).find(url => /\/AssemblyScene\.ts(?:\?|$)/.test(url))
    if (!url) throw Error('Actual AssemblyScene module was not found')
    const { AssemblyScene } = await import(url)
    const create = AssemblyScene.create
    AssemblyScene.create = function (...args) { return (window.__sourceInspectionScene = create.apply(this, args)) }
  })
}

test.describe('XIAO S3 R27 physical picking', () => {
  for (const width of [375, 1440]) test.describe(`${width}px`, () => {
    test.use({ hasTouch: width === 375, viewport: { width, height: 1000 } })
    test('both switches and USB-C have distinct nearest mesh hits', async ({page}) => {
      test.setTimeout(120_000)
      await page.goto('/build/freestyle?board=seeed-xiao-esp32-s3')
      const ids = ['source-usb-type-c-step', 'source-switch-step-149', 'source-switch-step-150']
      if (width === 375) {
        const target = page.locator('[data-board-feature-2d="source-switch-step-149"]').first()
        await expect(target).toBeVisible({timeout: 25_000})
        await target.tap()
        await expect(page.locator('[data-board-feature-info]')).toContainText('vị trí STEP 1')
      }
      await installSceneProbe(page)
      await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
      const scene = page.getByRole('region', { name: 'Lắp mạch 3D' }), canvas = scene.locator('canvas')
      await expect(canvas).toBeVisible()
      await expect(scene.locator('.freestyle-assembly-meta')).not.toContainText('Đang tải model', {timeout: 30_000})
      await scene.locator('.freestyle-feature-list summary').click()
      const picker = scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true })
      for (const id of ids) {
        await picker.selectOption(id)
        await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
        await scene.getByRole('button', { name: 'Phóng gần linh kiện', exact: true }).click()
        await scene.getByRole('button', { name: 'Đóng thông tin linh kiện3D', exact: true }).click()
        await canvas.scrollIntoViewIfNeeded()
        const hit = await page.evaluate(expected => {
          const scene = window.__sourceInspectionScene, rect = scene.canvas.getBoundingClientRect()
          for (const x of [.5, .4, .6, .3, .7, .2, .8]) for (const y of [.5, .4, .6, .3, .7, .2, .8]) {
            const clientX = rect.x + x * rect.width, clientY = rect.y + y * rect.height
            if (clientY >= 0 && clientY < innerHeight && scene.pick(clientX, clientY)?.nodeName === expected) return {x: clientX, y: clientY}
          }
          return null
        }, id)
        expect(hit, id).toBeTruthy()
        if (width === 375) await page.touchscreen.tap(hit.x, hit.y)
        else {
          await page.mouse.move(hit.x, hit.y)
          await expect(scene.locator('[data-board-feature-3d]')).toHaveAttribute('data-board-feature-3d', id)
          await page.mouse.click(hit.x, hit.y)
        }
        await expect(picker).toHaveValue(id)
      }
      await picker.selectOption('cad-cad-geometry-unidentified')
      await expect(scene.locator('[data-board-feature-3d]')).toContainText('Nhóm linh kiện CAD nguồn')
    })
  })
})
