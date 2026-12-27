import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'

const { parts, overlayAssetPath } = JSON.parse(readFileSync('src/data/nanoEveryC190ReferenceR30.json'))
const storageKey = 'machmo-freestyle-v1'
const { overlayAssetPath: r32Path, topImagePath: r32Art } = JSON.parse(readFileSync('src/data/nanoEverySot363ReferenceR32.json'))

for (const width of [375, 1440]) test.describe(`${width}px`, () => {
  test.use({ viewport: { width, height: 950 }, hasTouch: width === 375 })
  test('all four C190 bodies match in 2D and 3D', async ({ page, context }) => {
    test.setTimeout(120_000)
    await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
    await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
    await page.goto('/build/freestyle?board=arduino-nano-every')
    await expect(page.locator(`[data-nanoevery-reference="${parts[0].meshName}"]`)).toHaveCount(1, { timeout: 30_000 })
    const draft = await page.evaluate(key => localStorage.getItem(key), storageKey)
    for (const part of parts) {
      const target = page.locator(`[data-board-feature-2d="${part.featureId}"]`).first()
      await expect(target).toBeVisible()
      if (width === 375) await target.tap()
      else { await target.focus(); await target.press('Enter') }
      await expect(page.locator('[data-board-feature-info]')).toHaveAttribute('data-board-feature-info', part.featureId)
      await expect(page.locator('[data-board-feature-info]')).toContainText(part.mpn)
    }
    await page.evaluate(async () => {
      const code = await fetch('/src/components/freestyle/FreestyleAssemblyView.tsx').then(response => response.text())
      const sceneUrl = [...code.matchAll(/from ["']([^"']+)["']/g)].map(match => match[1]).find(url => /\/AssemblyScene\.ts(?:\?|$)/.test(url))
      if (!sceneUrl) throw Error('The workbench AssemblyScene import was not found')
      const module = await import(sceneUrl)
      const create = module.AssemblyScene.create
      module.AssemblyScene.create = function (...args) { return (window.__r30Scene = create.apply(this, args)) }
    })
    await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
    const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    await expect(scene.locator('canvas')).toBeVisible()
    await scene.locator('.freestyle-feature-list summary').click()
    const picker = scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true })
    for (const part of parts) {
      await picker.selectOption(part.featureId)
      await scene.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
      await scene.getByRole('button', { name: 'Phóng gần linh kiện', exact: true }).click()
      await scene.getByRole('button', { name: 'Đóng thông tin linh kiện3D', exact: true }).click()
      await scene.locator('canvas').scrollIntoViewIfNeeded()
      const point = await page.evaluate(meshName => {
        const scene = window.__r30Scene
        const rect = scene.canvas.getBoundingClientRect()
        for (const x of [.5, .4, .6, .3, .7, .2, .8]) for (const y of [.5, .4, .6, .3, .7, .2, .8]) {
          const screen = { x: rect.x + x * rect.width, y: rect.y + y * rect.height }
          if (screen.y >= 0 && screen.y < innerHeight && scene.pick(screen.x, screen.y)?.nodeName === meshName) return screen
        }
      }, part.meshName)
      expect(point, part.meshName).toBeTruthy()
      if (width === 375) await page.touchscreen.tap(point.x, point.y)
      else {
        await page.mouse.move(point.x, point.y)
        await expect(scene.locator('[data-board-feature-3d]')).toHaveAttribute('data-board-feature-3d', part.featureId)
        await page.mouse.click(point.x, point.y)
      }
      await expect(picker).toHaveValue(part.featureId)
      await expect(scene.locator('[data-board-feature-3d]')).toContainText(part.mpn)
    }
    expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).toBe(draft)
  })
})

test('unavailable R30 retains lookup and never exposes invented targets', async ({ page, context }) => {
  await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  await page.route(`**${overlayAssetPath}*`, route => route.fulfill({ status: 404 }))
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  await page.goto('/build/freestyle?board=arduino-nano-every')
  await page.getByText('Tra cứu linh kiện trên board', { exact: true }).click({ timeout: 25_000 })
  const picker = page.getByRole('combobox', { name: /Chọn linh kiện hoặc nhóm CAD trong 2D/ })
  await picker.selectOption(parts[0].featureId)
  await expect(page.locator('[data-board-feature-info]')).not.toContainText('Chỉ tra cứu footprint')
  await expect(page.locator('[data-nanoevery-reference]')).toHaveCount(0)
  await expect(page.locator(`[data-board-feature-2d="${parts[0].featureId}"]`)).toHaveCount(0)
  await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  await expect(scene.getByRole('button', { name: 'Phóng gần linh kiện' })).toBeDisabled()
})

for (const surface of ['2D', '3D', 'Thư viện']) {
  test('recovers Nano Every inspection layers independently in ' + surface, async ({ page, context }) => {
    let r30Offline = true
    let r32Offline = surface !== '2D'
    const ledId = parts[0].featureId
    await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
    await page.route('**' + overlayAssetPath + '*', route => r30Offline ? route.fulfill({ status: 503 }) : route.continue())
    await page.route('**' + r32Path + '*', route => r32Offline ? route.fulfill({ status: 503 }) : route.continue())
    await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
    const catalog = surface === 'Thư viện'
    await page.goto(catalog ? '/boards?board=arduino-nano-every&view=top' : '/build/freestyle?board=arduino-nano-every')
    if (surface === '3D') await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
    const region = page.getByRole('region', { name: catalog ? 'Mặt board 2D' : surface === '2D' ? 'Mạch lắp thử nhìn từ trên xuống' : 'Lắp mạch 3D', exact: true })
    if (!catalog) await region.locator('.freestyle-feature-list summary').click()
    const picker = region.getByRole('combobox', { name: catalog ? 'Linh kiện trên board' : surface === '2D' ? 'Chọn linh kiện hoặc nhóm CAD trong 2D' : 'Chọn linh kiện hoặc nhóm CAD3D', exact: true })
    const selected = catalog ? 'model-q1' : ledId
    await picker.selectOption(selected)
    const before = await page.evaluate(key => localStorage.getItem(key), storageKey)
    const retry = (catalog ? page : region).getByRole('button', { name: 'Thử tải lại dữ liệu tra cứu', exact: true })
    const leds = region.locator('[data-nanoevery-reference]')
    const art = region.locator('image[href="' + r32Art + '"]')
    const zoom = region.getByRole('button', { name: 'Phóng gần linh kiện', exact: true })
    if (surface === '3D') await expect(zoom).toBeDisabled()
    else {
      await expect(leds).toHaveCount(0)
      await expect(art).toHaveCount(catalog ? 0 : 1)
    }
    await expect(retry).toBeVisible({ timeout: 7000 })

    if (catalog) {
      r32Offline = false
      await retry.click()
      await expect(art).toBeVisible()
      await expect(leds).toHaveCount(0)
      await expect(retry).toBeEnabled()
      await expect(picker).toHaveValue(selected)
      await page.getByRole('button', { name: 'PCB 3D', exact: true }).click()
      const catalogFocus = page.getByRole('button', { name: 'Tập trung vào linh kiện đang chọn', exact: true })
      await page.locator('.board-viewer-stage').scrollIntoViewIfNeeded()
      await expect(catalogFocus).toBeEnabled()
      await page.getByRole('button', { name: /Hiện thêm \d+ footprint không có mesh/ }).click()
      const ledButton = page.locator('.board-feature-list').getByRole('button', { name: new RegExp('^' + parts[0].reference + ' ·') })
      await ledButton.click()
      await expect(ledButton).toHaveAttribute('aria-pressed', 'true')
      await expect(catalogFocus).toBeDisabled()
      r30Offline = false
      await retry.click()
      await expect(catalogFocus).toBeEnabled()
      await expect(ledButton).toHaveAttribute('aria-pressed', 'true')
      await catalogFocus.click()
      await page.getByRole('button', { name: 'Mặt board 2D', exact: true }).click()
      await expect(leds).toHaveCount(4)
    } else {
      r30Offline = false
      await retry.click()
      if (surface === '2D') await expect(leds).toHaveCount(4)
      else {
        await expect(zoom).toBeEnabled()
        await expect(retry).toBeEnabled()
        await expect(picker).toHaveValue(selected)
        await picker.selectOption('model-q1')
        await expect(zoom).toBeDisabled()
        r32Offline = false
        await retry.click()
        await expect(zoom).toBeEnabled()
        await expect(picker).toHaveValue('model-q1')
        await picker.selectOption(selected)
      }
    }
    await expect(retry).toHaveCount(0)
    await expect(picker).toHaveValue(ledId)
    expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).toBe(before)
  })
}

test('recovers Nano Every inspection when the 3D scene is still loading', async ({ page, context }) => {
  let offline = true
  await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  await page.route('**' + overlayAssetPath + '*', route => offline ? route.fulfill({ status: 503 }) : route.continue())
  await page.addInitScript(path => {
    localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 }))
    const request = window.fetch
    window.fetch = (input, options) => {
      const url = String(input)
      if (window.__holdAssemblyBase && url.includes('mmNanoEveryR26Board=')) {
        return request(input, options).then(response => {
          // React development can abort the first scene mount before its fetch finishes.
          if (!window.__holdAssemblyBase || options?.signal?.aborted) return response
          window.__holdAssemblyBase = false
          return new Promise(resolve => {
            window.__releaseAssemblyBase = () => resolve(response)
          })
        })
      }
      if (window.__holdAssemblyModel && url.includes(path)) {
        window.__holdAssemblyModel = false
        return new Promise(resolve => {
          window.__releaseAssemblyModel = () => resolve(new Response('', { status: 503 }))
        })
      }
      return request(input, options)
    }
  }, overlayAssetPath)
  await page.goto('/build/freestyle?board=arduino-nano-every')
  await page.getByText('Tra cứu linh kiện trên board', { exact: true }).click()
  await expect(page.getByRole('button', { name: 'Thử tải lại dữ liệu tra cứu', exact: true })).toBeVisible()
  await expect(page.locator('[data-nanoevery-r26-geometry]')).toHaveAttribute('data-nanoevery-r26-geometry', 'ready')
  await page.evaluate(() => { window.__holdAssemblyBase = true })
  await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
  try {
    const retry = scene.getByRole('button', { name: 'Thử tải lại dữ liệu tra cứu', exact: true })
    await expect(retry).toBeVisible()
    await expect.poll(() => page.evaluate(() => typeof window.__releaseAssemblyBase)).toBe('function')
    await page.evaluate(() => {
      window.__holdAssemblyModel = true
      window.__releaseAssemblyBase()
    })
    await expect.poll(() => page.evaluate(() => typeof window.__releaseAssemblyModel)).toBe('function')
    await scene.locator('.freestyle-feature-list summary').click()
    const picker = scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true })
    await picker.selectOption(parts[0].featureId)
    const zoom = scene.getByRole('button', { name: 'Phóng gần linh kiện', exact: true })
    await expect(zoom).toBeDisabled()
    offline = false
    await retry.click()
    await expect(retry).toHaveCount(0)
    await page.evaluate(() => window.__releaseAssemblyModel?.())
    await expect(zoom).toBeEnabled({ timeout: 7000 })
    await expect(picker).toHaveValue(parts[0].featureId)
  } finally {
    await page.evaluate(() => {
      window.__releaseAssemblyBase?.()
      window.__releaseAssemblyModel?.()
    })
  }
})

for (const surface of ['Bàn lắp 3D', 'Thư viện']) {
  test('keeps a usable board when one Nano Every layer stalls in ' + surface, async ({ page, context }) => {
    const catalog = surface === 'Thư viện'
    let online = false
    let release
    const blocked = new Promise(resolve => { release = resolve })
    await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
    await page.route('**' + overlayAssetPath + '*', async route => {
      if (!online) await blocked
      await route.continue().catch(() => undefined)
    })
    await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
    const started = page.waitForRequest(request => request.url().includes(overlayAssetPath))
    try {
      await page.goto(catalog ? '/boards?board=arduino-nano-every&view=top' : '/build/freestyle?board=arduino-nano-every')
      if (!catalog) await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
      await started
      const region = page.getByRole('region', { name: catalog ? 'Mặt board 2D' : 'Lắp mạch 3D', exact: true })
      const retry = (catalog ? page : region).getByRole('button', { name: 'Thử tải lại dữ liệu tra cứu', exact: true })
      await expect(retry).toBeVisible({ timeout: 11_000 })
      if (catalog) {
        await expect(region.locator('image[href="' + r32Art + '"]')).toBeVisible()
        await expect(region.locator('[data-nanoevery-reference]')).toHaveCount(0)
      } else {
        await region.locator('.freestyle-feature-list summary').click()
        const picker = region.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true })
        await picker.selectOption('model-q1')
        await expect(region.getByRole('button', { name: 'Phóng gần linh kiện', exact: true })).toBeEnabled()
      }
      online = true
      await retry.click()
      await expect(retry).toHaveCount(0)
      if (catalog) await expect(region.locator('[data-nanoevery-reference]')).toHaveCount(4)
      else {
        await region.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true }).selectOption(parts[0].featureId)
        await expect(region.getByRole('button', { name: 'Phóng gần linh kiện', exact: true })).toBeEnabled()
      }
    } finally {
      release()
    }
  })
}
