import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'

const { bindings } = JSON.parse(readFileSync('docs/software/loose-mandatory-open-contacts-r29-proposal.json'))
const key = 'machmo-freestyle-v1'

test.beforeEach(async ({ page, context }) => {
  await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
})

for (const width of [375, 1440]) test.describe(`${width}px`, () => {
  test.use({ viewport: { width, height: 950 }, hasTouch: width === 375 })
  test('four mandatory-open pads stay inspectable and cannot begin a wire', async ({ page }) => {
    test.setTimeout(95_000)
    const { ids, raw } = await setup(page, false)
    for (const { type, pad, pinId } of bindings) {
      const target = page.locator(`[data-diagram-endpoint="${ids[type]}:${pinId}"]`)
      await expect(target).toBeVisible({ timeout: 20_000 })
      if (width === 375) await target.tap()
      else { await target.focus(); await target.press('Enter') }
      await expect(page.getByRole('status', { name: 'Thông tin chân linh kiện rời' })).toContainText(`pad ${pad} phải để hở`)
      await expect(page.getByText(/Đang nối từ/)).toHaveCount(0)
    }
    await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
    const scene = page.getByRole('region', { name: 'Lắp mạch 3D', exact: true })
    await scene.getByText(/^Chọn chân trong 3D/).click()
    for (const { type, pad, pinId } of bindings) {
      const target = scene.locator(`button[data-pin-key="${ids[type]}:${pinId}"]`)
      if (width === 375) await target.tap()
      else { await target.focus(); await target.press('Enter') }
      await expect(scene.getByRole('status', { name: 'Thông tin chân linh kiện rời' })).toContainText(`pad ${pad} phải để hở`)
      await expect(scene.getByRole('button', { name: /^Nối dây tại/ })).toBeDisabled()
    }
    expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe(raw)
  })
})

test('a previously saved violating wire opens with its exact endpoints and blocks Run', async ({ page }) => {
  const { raw, oldWire } = await setup(page, true)
  await expect(page.getByRole('button', { name: '▶ Chạy', exact: true })).toBeDisabled()
  await expect(page.locator('#freestyle-run-help')).toContainText(`Dây ${oldWire.id}`)
  await expect(page.locator('#freestyle-run-help')).toContainText('pad 1 phải để hở')
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe(raw)
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).doc.wires.at(-1), key)).toEqual(oldWire)
})

async function setup(page, withLegacyWire) {
  await page.goto('/build/freestyle')
  const fixture = await page.evaluate(async ({ key, types, withLegacyWire }) => {
    const f = await import('/src/lib/freestyle/freestyleCircuit.ts')
    const blank = f.blankFreestyleWorkspace()
    const state = withLegacyWire ? f.workspaceWithFreestyleBoard(blank, 'arduino-uno-r3') : blank
    let doc = { ...state.doc, breadboards: f.createEmptyFreestyleDoc().breadboards }
    const ids = {}
    for (const type of types) {
      const result = f.placePart(doc, type)
      if (!result.partId) throw Error('Could not place ' + type)
      ids[type] = result.partId
      doc = result.doc
    }
    let oldWire
    if (withLegacyWire) {
      const placed = f.placePart(doc, 'resistor')
      doc = f.addFreestyleWire(placed.doc, { kind: 'pin', partId: ids['ref5025-r3'], pinId: 'dnc1' }, { kind: 'pin', partId: placed.partId, pinId: 'a' })
      oldWire = doc.wires.at(-1)
    }
    const raw = JSON.stringify({ ...state, doc })
    if (!f.parseFreestyleWorkspace(raw)) throw Error('Invalid fixture')
    localStorage.setItem(key, raw)
    return { ids, raw, oldWire }
  }, { key, types: [...new Set(bindings.map(binding => binding.type))], withLegacyWire })
  await page.goto('/build/freestyle?resume=1')
  return fixture
}
