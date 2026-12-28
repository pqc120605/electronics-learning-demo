import { expect, test } from '@playwright/test'

const free = '/app/lab/freestyle?board=esp32-devkit&sample=blink'
const guided = '/app/lab?lesson=blink&guided=1&board=esp32-devkit'
const ground = '/app/learn/esp32-led?board=esp32-devkit&exercise=ground&step=wiring'
const button = (page, name) => page.getByRole('button', {name, exact:true})
const visibleBoard = page => page.locator('.breadboard-diagram-svg').first()

test.beforeEach(async ({page, baseURL}) => {
  test.setTimeout(120000)
  if (baseURL) await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin !== new URL(baseURL).origin) return route.abort()
    if (url.pathname.startsWith('/api/')) return route.fulfill({status:404, body:'offline'})
    return route.continue()
  })
})

async function centerHit(target) {
  await expect(target).toBeVisible()
  await expect.poll(() => target.evaluate(el => {
    const {left,top,width,height} = el.getBoundingClientRect()
    return el.contains(document.elementFromPoint(left+width/2,top+height/2))
  })).toBe(true)
}

async function aboveFold(page, stage) {
  await expect(visibleBoard(page)).toBeInViewport({ratio:.98})
  const dimensions = await visibleBoard(page).evaluate(svg => {
    const box = svg.getBoundingClientRect()
    return {top:box.top,width:box.width,height:box.height}
  })
  expect(dimensions.top).toBeLessThan(305)
  expect(dimensions.width).toBeGreaterThan(680)
  expect(dimensions.height).toBeGreaterThan(245)
  await centerHit(button(page,'Vừa khung 2D'))
  await centerHit(button(page,'Chọn chân theo tên'))
  expect(await page.evaluate(selector =>
    [document.scrollingElement,document.querySelector('.site-scroll'),document.querySelector(selector)]
      .map((node, i) => [node.scrollTop, node.scrollWidth-node.clientWidth, i === 2 ? 0 : node.scrollHeight-node.clientHeight]),stage)
  ).toEqual([[0,0,0],[0,0,0],[0,0,0]])
}

async function hints(page, copy) {
  const toggle = page.locator('.bench-guide-toggle')
  const ids = () => page.locator('[data-diagram-wire]').evaluateAll(nodes => nodes.map(n=>n.getAttribute('data-diagram-wire')))
  const original = await ids()
  expect(original.length).toBeGreaterThanOrEqual(3)
  await centerHit(toggle)
  await expect(toggle).toHaveAttribute('aria-expanded','false')
  await expect(copy).toBeHidden()
  await toggle.focus()
  await page.keyboard.press('Enter')
  await expect(toggle).toHaveAttribute('aria-expanded','true')
  await expect(copy).toBeVisible()
  await page.keyboard.press('Space')
  await expect(toggle).toHaveAttribute('aria-expanded','false')
  await expect(copy).toBeHidden()
  expect(await ids()).toEqual(original)
}

for (const [width,height] of [[1280,720],[1366,768],[1440,900]]) {
  test('laptop bench • hints keep code, wires and key actions at '+width+'×'+height,async({page})=>{
    await page.setViewportSize({width,height})
    await page.goto(free)
    await button(page,'Dựng mạch mẫu').click()
    const editor=page.getByRole('textbox',{name:'Mã nguồn Arduino C++'})
    const code = await editor.inputValue()
    await aboveFold(page,'.freestyle-stage')
    await centerHit(button(page,'▶ Chạy'))
    // The shelf folds away once a circuit is on the bench; one click brings it back.
    await button(page,'Mở kệ').click()
    await expect(page.locator('.freestyle-board-list a')).toBeVisible()
    await hints(page,page.locator('.freestyle-board-help').first())
    await expect(editor).toHaveValue(code)
    await page.getByRole('tab',{name:/Thêm linh kiện/}).click()
    await centerHit(page.getByRole('searchbox',{name:'Tìm linh kiện'}))
    await centerHit(button(page,'Thêm LED'))
    await page.goto(guided)
    await button(page,'Tự nối dây').click()
    await aboveFold(page,'.builder-main')
    for(const literal of ['Tự viết C++','▶ Chạy mô phỏng']) await centerHit(button(page,literal).first())
    await centerHit(page.getByText('Lưu & tệp',{exact:true}))
    const blocks=page.locator('.builder-code .block-canvas')
    await expect(blocks.locator('article')).toHaveCount(4)
    await centerHit(blocks.getByRole('spinbutton').last())
    await centerHit(blocks.getByRole('button',{name:'Xóa khối'}).last())
    await hints(page,page.locator('.builder-code .workspace-help'))
    await page.locator('.builder-main .diagram-source-details').first().evaluate(details => { details.open = true })
    await expect(page.locator('.builder-main .breadboard-diagram-assumption')).toBeVisible()
    await page.goto(ground)
    await aboveFold(page,'.lesson-stage')
    await centerHit(button(page,'1. Chọn GND'))
    await button(page,'1. Chọn GND').click()
    await centerHit(button(page,'2. Ray âm trên · lỗ 2'))
    await button(page,'2. Ray âm trên · lỗ 2').click()
    await expect(page.locator('.lesson-circuit-heading')).toContainText('4 dây')
  })
}

test('laptop bench • 2D → schematic → 3D → 2D keeps wiring and simulation controls',async({page})=>{
  await page.setViewportSize({width:1366,height:768})
  await page.goto(free)
  await button(page,'Dựng mạch mẫu').click()
  await button(page,'Sơ đồ (Schematic)').click()
  await expect(page.getByRole('group',{name:'Sơ đồ nguyên lý của mạch'})).toBeVisible()
  await button(page,'Lắp mạch 3D').click()
  await expect(page.locator('.freestyle-assembly canvas').first()).toBeInViewport()
  await button(page,'Lắp mạch 2D').click()
  await expect(page.locator('.freestyle-stage [data-diagram-wire]')).toHaveCount(4)
  await button(page,'▶ Chạy').click()
  await button(page,'Dạng sóng').click()
  await expect(page.locator('.tw-free-trace .freestyle-wave-channel svg').first()).toBeInViewport({ratio:.4,timeout:20000})
  await centerHit(button(page,'■ Dừng'))
  await button(page,'■ Dừng').click()
})
