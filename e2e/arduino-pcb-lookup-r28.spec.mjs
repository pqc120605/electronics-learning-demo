import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'

const proposal = JSON.parse(readFileSync('docs/software/arduino-remaining-pcb-lookup-r28-proposal.json'))

for (const target of proposal.targets) test(`${target.boardId} keeps PCB-only lookup available through catalog, 2D and 3D`, async ({ page, context }) => {
  test.setTimeout(90_000)
  await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 })))
  const item = target.items.find(item => item.population === 'source-explicit-dnp') ?? target.items.find(item => item.pads.length)
  const id = item.featureId
  const padTable = '[data-cad-pad-lookup-additional]'
  const choose = async picker => {
    await expect(picker.locator(`option[value="${id}"]`)).toHaveCount(1, { timeout: 25_000 })
    await picker.selectOption(id)
    await expect(picker).toHaveValue(id)
  }
  const checkTable = async region => {
    const table = region.locator(padTable)
    await expect(table).toHaveAttribute('data-cad-pad-lookup-additional', item.reference)
    if (await table.getAttribute('open') === null) await table.locator('summary').click()
    await expect(table.locator('tbody tr')).toHaveCount(item.pads.length)
    await expect(table).toContainText(target.revision)
  }

  await page.goto(`/boards?board=${target.boardId}&view=top`)
  const top = page.getByRole('region', { name: 'Mặt board 2D' })
  await choose(top.getByRole('combobox', { name: 'Linh kiện trên board', exact: true }))
  await expect(top.locator(`[data-board-feature-id="${id}"]`)).toHaveCount(0)
  await checkTable(top)

  await page.goto(`/build/freestyle?board=${target.boardId}`)
  await page.getByText('Tra cứu linh kiện trên board', { exact: true }).click({ timeout: 25_000 })
  const picker2d = page.getByRole('combobox', { name: /Chọn linh kiện hoặc nhóm CAD trong 2D/ })
  await picker2d.locator('option').first().waitFor({ state: 'attached', timeout: 25_000 })
  const draft = await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
  await picker2d.focus()
  await choose(picker2d)
  await expect(page.locator(`[data-board-feature-2d="${id}"]`)).toHaveCount(0)
  await checkTable(page.locator('[data-board-feature-info]'))

  await page.getByRole('button', { name: 'Lắp mạch 3D', exact: true }).click()
  const scene = page.getByRole('region', { name: 'Lắp mạch 3D' })
  await expect(scene.locator('canvas')).toBeVisible()
  await scene.locator('.freestyle-feature-list summary').click()
  const picker3d = scene.getByRole('combobox', { name: 'Chọn linh kiện hoặc nhóm CAD3D', exact: true })
  await expect(picker3d).toHaveValue(id)
  await expect(scene.getByRole('button', { name: 'Phóng gần linh kiện', exact: true })).toBeDisabled()
  await checkTable(scene)
  expect(await page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))).toBe(draft)
})
