import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { readFile } from 'node:fs/promises'

const guided = '/app/lab?lesson=blink&guided=1&board=esp32-devkit'
const lesson = '/app/learn/esp32-led?board=esp32-devkit&exercise=ground&step=wiring'
const wcag = ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']
const browserSize = { width: 1366, height: 768 }
const layout = (page) => page.evaluate(() => ({ horizontal: document.documentElement.scrollWidth-innerWidth, brokenAnchors:[...document.querySelectorAll('main a[href^="#"]')].filter(a=>a.hash.length>1 && a.getClientRects().length && !document.getElementById(a.hash.slice(1))).map(a=>a.hash) }))
const namedCard = (page,name) => page.locator('.saved-project-card').filter({has:page.getByText(name,{exact:true})})
const open = async (page, url, title) => {
  await page.goto(url)
  await expect(page.locator('main h1').first()).toContainText(title)
}
const ask = (page, name, exact = true) => page.getByRole('button',{name,exact})

test.beforeEach(async ({page, baseURL}) => {
  await page.setViewportSize(browserSize)
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.addInitScript(() => localStorage.setItem('mm-tour-seen', JSON.stringify(Object.fromEntries(['home','app-home','library','tools','lesson','lab','freestyle'].map(id => [id,1])))))
  await page.route('**/*', (route) => {
    const req=route.request(), url=new URL(req.url())
    if(!/^https?:$/.test(url.protocol)) return route.continue()
    if(url.origin !== new URL(baseURL).origin) return route.abort()
    if(url.pathname.startsWith('/api/') || !['GET','HEAD'].includes(req.method())) return route.fulfill({status:503,contentType:'application/json',body:'{}'})
    return route.continue()
  })
})

test('saved V4 searches name, title and tags accentlessly; portable file round-trips', async ({page}) => {
  const title='QA Đổi tên cục bộ'
  await page.goto(guided)
  await page.locator('.lesson-file-menu').evaluate(menu => { menu.open = true })
  await page.getByRole('textbox',{name:'Tên project cần lưu'}).fill(title)
  await ask(page,'Lưu project').click()
  await expect(page.locator('.lesson-file-menu')).toContainText('Đã lưu')
  await open(page,'/app/projects','Dự án thực hành')
  const card=namedCard(page,title), query=page.getByRole('searchbox',{name:'Tìm project'})
  await expect(card).toBeVisible()
  const tags=card.getByRole('button',{name:'Nhãn',exact:true})
  page.once('dialog', d=>d.accept('Đo điện'))
  await tags.click()
  for(const term of ['qa doi ten cuc bo','DO DIEN','led nhap nhay']){
    await query.fill(term)
    await expect(card).toBeVisible()
    await expect(page.locator('.saved-project-tools')).toContainText('1/1')
  }
  await query.fill('khong co project phu hop qa')
  await expect(card).toHaveCount(0)
  await expect(page.locator('.saved-project-tools')).toContainText('0/1')
  await query.fill(title)
  const [download]=await Promise.all([page.waitForEvent('download'), card.getByRole('button',{name:'Xuất tệp',exact:true}).click()])
  const bytes=await readFile(await download.path())
  const bundle=JSON.parse(bytes.toString())
  expect(bundle.workspace.schemaVersion).toBe(4)
  expect(bundle.workspace.lesson).toBe('blink')
  expect(bundle.workspace.code).toContain('digitalWrite')
  await page.locator('.saved-project-file-label input').setInputFiles({name:download.suggestedFilename(),mimeType:'application/json',buffer:bytes})
  const preview=page.locator('.saved-project-import-preview')
  await expect(preview).toContainText('Xem trước trước khi lưu')
  await preview.getByRole('textbox',{name:'Tên project'}).fill('Bản sao V4 thử nghiệm')
  await preview.getByRole('button',{name:'Lưu vào thư viện',exact:true}).click()
  await query.fill('')
  await expect(namedCard(page,'Bản sao V4 thử nghiệm')).toBeVisible()
  await expect(card).toBeVisible()
})

test('V5 stays editable, exports four exact wires and imports a separate named snapshot', async ({page},testInfo) => {
  await page.goto(lesson)
  await ask(page,'1. Chọn GND').click()
  await ask(page,'2. Ray âm trên · lỗ 2').click()
  await expect(page.locator('.lesson-circuit-heading')).toContainText('4 dây')
  await page.getByRole('button',{name:/Tiếp: Chỉnh code/}).click()
  await ask(page,'Tự viết code C++').click()
  const editor=page.locator('#lesson-code textarea')
  const code=(await editor.inputValue()).replace('delay(500)','delay(750)')
  await editor.fill(code)
  await page.getByRole('tab',{name:/Đo xung/}).click()
  await ask(page,'Chạy và đo GPIO 23').click()
  await expect(page.locator('#lesson-measure .lab-scope')).toContainText('0,8 Hz')
  await page.getByRole('button',{name:/Tiếp tục mạch này trong phòng thử/}).click()
  await expect(page).toHaveURL(/ledHandoff=/)
  const name='QA 4 dây · Bản chụp'
  await page.locator('.lesson-file-menu').evaluate(menu => { menu.open = true })
  await page.getByRole('textbox',{name:'Tên project cần lưu'}).fill(name)
  await ask(page,'Lưu project').click()
  await expect(page.locator('.lesson-file-menu')).toContainText('Đã lưu bản sao')
  await open(page,'/app/projects','Dự án thực hành')
  await page.getByRole('searchbox',{name:'Tìm project'}).fill('ban chup')
  const card=namedCard(page,name)
  await expect(card).toContainText('4 dây')
  const [download]=await Promise.all([page.waitForEvent('download'),card.getByRole('button',{name:'Xuất tệp V5',exact:true}).click()])
  const bytes=await readFile(await download.path())
  const bundle=JSON.parse(bytes.toString())
  expect(download.suggestedFilename()).toMatch(/\.machmo-v5\.json$/)
  expect(bundle).toMatchObject({format:'mach-mo-project-v5',version:1,name,workspace:{
    schemaVersion:5,boardId:'esp32-devkit',lessonId:'blink',source:{key:'machmo-builder-session',schemaVersion:4},
    workspaceFields:{code},
  }})
  expect(bundle.workspace.circuit.wires).toHaveLength(4)
  expect(bundle.workspace.circuit.wires).toContainEqual(expect.objectContaining({
    from:{kind:'pin',partId:'board-1',pinId:'gnd'},to:{kind:'hole',holeId:'bb1:T-:2'},
  }))
  await page.locator('.saved-project-file-label input').setInputFiles({name:download.suggestedFilename(),mimeType:'application/json',buffer:bytes})
  const review=page.locator('.saved-project-import-preview')
  await expect(review).toContainText('4 dây')
  const importName='QA bản nhập giữ 4 dây'
  await review.getByRole('textbox',{name:'Tên project'}).fill(importName)
  await review.getByRole('button',{name:'Lưu vào thư viện',exact:true}).click()
  await page.getByRole('searchbox',{name:'Tìm project'}).fill('')
  await expect(namedCard(page,importName)).toContainText('4 dây')
  await expect(card).toContainText('4 dây')
  await card.getByRole('button',{name:'Mở bản sao',exact:true}).click()
  await page.locator('.lesson-file-menu').evaluate(menu => { menu.open = true })
  await expect(ask(page,'Xuất tệp')).toBeEnabled()
  await expect(page.locator('#builder-project-export-reason')).toHaveCount(0)
  await expect(page.locator('.builder-code textarea').first()).toHaveValue(code)
  await expect(page.locator('.builder-main .breadboard-wire-list summary')).toContainText('4 dây')
  expect(await page.evaluate(()=>localStorage.getItem('machmo-saved-projects'))).toBeNull()
  await page.screenshot({path:testInfo.outputPath('projects-v5-1366.png')})
})

for(const [theme, width, height] of [['light',1280,720],['light',1366,768],['dark',1440,900],['light',375,812]]) {
  test('community contrast and keyboard rules disclosure '+theme+' '+width, async ({page},testInfo) => {
    await page.setViewportSize({width,height})
    await page.addInitScript(value=>localStorage.setItem('mm-theme',value),theme)
    await open(page,'/app/community','Cộng đồng điện tử')
    const note=page.locator('.community-preview-banner')
    await expect(note).toContainText('chỉ lưu trên trình duyệt này')
    const ratio=await note.locator('strong').evaluate(el=>{
      const rgb=v=>v.match(/[\d.]+/g).map(Number)
      const composite=(foreground,background)=>foreground.slice(0,3).map((c,i)=>c*(foreground[3]??1)+background[i]*(1-(foreground[3]??1)))
      const stack=[];for(let node=el;node;node=node.parentElement)stack.push(rgb(getComputedStyle(node).backgroundColor))
      const bg=stack.reverse().reduce((parent,child)=>composite(child,parent),[255,255,255])
      const L=vals=>vals.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0)
      const a=L(composite(rgb(getComputedStyle(el).color),bg)),b=L(bg)
      return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)
    })
    console.log('community',theme,width,'ratio',ratio.toFixed(2))
    expect(ratio).toBeGreaterThanOrEqual(4.5)
    const axe=await new AxeBuilder({page}).include('.community-preview-banner').withTags(wcag).analyze()
    expect(axe.violations.map(v=>v.id)).toEqual([])
    const summary=page.locator('details.community-rules summary')
    const body=summary.locator('..').locator('ol')
    await expect(body).toBeHidden()
    await summary.press('Enter')
    await expect(body).toContainText('không đăng mật khẩu')
    expect(await layout(page)).toEqual({horizontal:0,brokenAnchors:[]})
    if(width===1366) await page.screenshot({path:testInfo.outputPath('community-1366.png')})
  })
}

test('project model limits and route help remain available on demand, with local question and focus return', async ({page},testInfo) => {
  await open(page,'/app/projects','Dự án thực hành')
  const limit=page.locator('details.project-scope-note')
  await expect(limit.locator('p')).toBeHidden()
  await limit.locator('summary').press('Enter')
  await expect(limit.locator('p')).toBeVisible()
  await expect(limit.locator('p')).toContainText('không xác nhận mạch thật')
  const trigger=ask(page,'Trợ giúp')
  await trigger.click()
  await page.locator('.help-menu-panel').getByRole('button',{name:/Hỏi Mở/}).click()
  const dialog=page.getByRole('dialog',{name:'Mở — bạn đồng hành học điện tử'})
  await expect(dialog.getByText('Bước đầu:',{exact:true})).toBeVisible()
  const next=dialog.locator('summary',{hasText:'Các bước tiếp theo'})
  await expect(next).toBeVisible()
  await expect(dialog.locator('.guide-steps')).toBeHidden()
  await next.press('Enter')
  await expect(dialog.locator('.guide-steps')).toBeVisible()
  await page.screenshot({path:testInfo.outputPath('help-1366.png')})
  await dialog.getByRole('button',{name:'Hỏi đáp',exact:true}).click()
  await dialog.getByRole('textbox',{name:'Câu hỏi của bạn'}).fill('vi sao led can dien tro')
  await dialog.getByRole('button',{name:'Tìm câu trả lời',exact:true}).click()
  await expect(dialog.getByRole('heading',{name:'Vì sao LED cần điện trở?',exact:true})).toBeVisible()
  await dialog.getByRole('button',{name:'Đang làm',exact:true}).click()
  await expect(dialog.getByText('Mở đọc ngữ cảnh đã chia sẻ, không tự chạy code hay sửa mạch.')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(trigger).toBeFocused()
})


test('classroom file disclosure retains no-student-data and ordinary export; privacy qualifies V5', async ({page}) => {
  await open(page,'/app/classroom-kits','Lên kế hoạch lớp thực hành')
  const block=page.locator('.classroom-kit-privacy')
  await expect(block).toContainText('không chứa hồ sơ học sinh')
  await expect(block).toContainText('không tự tải lên máy chủ')
  await expect(block.locator('details p')).toBeHidden()
  await page.getByRole('link', { name: 'Phiên bản', exact: true }).click()
  await block.locator('summary').press('Enter')
  await expect(block.locator('details p')).toBeVisible()
  await expect(block.locator('details p')).toContainText('không có tên, email, điểm số hay mã học sinh')
  await expect(page.getByRole('button',{name:'Tải gói JSON',exact:true})).toBeVisible()
  await open(page,'/privacy','Quyền riêng tư')
  await expect(page.getByText(/Project V5 hiện chỉ lưu trên trình duyệt/)).toBeVisible()
})

const routes=[
  ['/',/Mạch Mở|phòng thực hành|tự tay|điện tử/i], ['/topics',/Chủ đề học/i],
  ['/learn/basics',/Nền tảng điện tử/], ['/learn/analog-potentiometer',/biến trở/i],
  ['/boards',/Thư viện board/], ['/components',/Kho linh kiện|Thư viện linh kiện/],
  ['/tools/electronics-calculators',/Tính nhanh/], ['/projects',/Dự án thực hành/],
  ['/community',/Cộng đồng điện tử/], ['/community/new',/Viết bài mới/],
  ['/community/esp32-gpio-34-khong-output',/GPIO 34/], ['/community/qa-missing-post',/Không tìm thấy bài viết/],
  ['/login',/Đăng nhập/], ['/auth/callback',/Đăng nhập/], ['/privacy',/Quyền riêng tư/],
  ['/feedback',/Góp ý & báo lỗi/], ['/admin',/Quản trị|chưa bật|không được cấu hình/i],
  ['/admin/login',/Quản trị|Đăng nhập|chưa bật/i], ['/s/qa-no-such-share',/Không tìm thấy|mạch chia sẻ|Chưa kết nối|không mở được/i],
  ['/qa-not-a-real-route',/Không tìm thấy trang/], ['/app','Tự tay làm LED sáng.'],
  ['/app/learn',/Chủ đề học/], ['/app/learn/basics',/Nền tảng điện tử/], ['/app/learn/analog-potentiometer',/biến trở/i],
  ['/app/learn/qa-unknown-lesson',/Không tìm thấy bài này/], ['/app/boards',/Thư viện board/],
  ['/app/components',/Kho linh kiện|Thư viện linh kiện/], ['/app/tools/calculators',/Tính nhanh/],
  ['/app/projects',/Dự án thực hành/], ['/app/classroom-kits',/Lên kế hoạch lớp thực hành/],
  ['/app/community',/Cộng đồng điện tử/], ['/app/community/new',/Viết bài mới/],
  ['/app/community/esp32-gpio-34-khong-output',/GPIO 34/], ['/app/community/qa-missing-post',/Không tìm thấy bài viết/],
  ['/app/login',/Đăng nhập/], ['/app/feedback',/Góp ý & báo lỗi/], ['/app/qa-not-a-real-route',/Không tìm thấy trang/],
]
for (const [n, scope] of [routes.slice(0,12),routes.slice(12,24),routes.slice(24)].entries()) {
  test('1366×768 general route and same-page navigation smoke '+(n+1),async({page})=>{
    test.setTimeout(115000)
    for(const [route,heading] of scope)await test.step(route,async()=>{
      await open(page,route,heading)
      expect(await layout(page)).toEqual({horizontal:0,brokenAnchors:[]})
    })
  })
}
