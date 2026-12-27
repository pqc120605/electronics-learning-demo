import { expect, test } from '@playwright/test'
import { captureAssemblyScene, projectAssemblyPoint } from './helpers/assembly-projection.mjs'

const free='/app/lab/freestyle?board=esp32-devkit&sample=blink'
const guided='/app/lab?lesson=blink&guided=1&board=esp32-devkit'
const button=(page,name)=>page.getByRole('button',{name,exact:true})
test('3D workspace exposes its own wiring mode',async({page})=>{
  await page.setViewportSize({width:1366,height:768})
  await page.goto(free)
  await button(page,'Dựng mạch mẫu').click()
  await button(page,'Lắp mạch 3D').click()
  await expect(page.locator('.freestyle-assembly canvas')).toBeInViewport()
  const toggle=button(page,'Nối dây 3D')
  await expect(toggle).toBeInViewport()
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed','true')
  await expect(page.locator('.assembly-wire-status')).toContainText('Chọn điểm đầu')
  await page.keyboard.press('Escape')
  await expect(toggle).toHaveAttribute('aria-pressed','false')
})

async function enter3D(page,kind) {
  const work=kind==='free'?'.freestyle-stage':'.builder-main'
  const canvas=page.locator(kind==='free'?'.freestyle-assembly canvas':'.assembly-stage canvas')
  await page.setViewportSize({width:1366,height:768})
  await page.goto(kind==='free'?free:guided)
  await button(page,kind==='free'?'Dựng mạch mẫu':'Tự nối dây').click()
  const open3D=button(page,kind==='free'?'Lắp mạch 3D':'Lắp mạch · 3D')
  const open2D=button(page,kind==='free'?'Lắp mạch 2D':'Lắp dây · breadboard')
  await open3D.click()
  await captureAssemblyScene(page,canvas,open2D,open3D)
  const toggle=button(page,'Nối dây 3D')
  await expect(toggle).toBeInViewport()
  await button(page,kind==='free'?'Nhìn từ trên':'Góc nhìn từ trên xuống').click()
  await page.locator(work).evaluate(node=>node.scrollTop=0)
  await toggle.click()
  await expect(canvas).toBeInViewport({ratio:.95})
  expect(await page.evaluate(()=>[document.scrollingElement,document.querySelector('.site-scroll')].every(el=>!el.scrollTop && el.scrollHeight===el.clientHeight))).toBe(true)
  return canvas
}

async function hoverAt(page,point,key) {
  const hit=page.locator('[data-assembly-wire-target]')
  for (const [x,y] of [[0,0],[2,0],[-2,0],[0,2],[0,-2],[2,2],[-2,-2],[3,-3],[-3,3]]) {
    const at={x:point.x+x,y:point.y+y}
    await page.mouse.move(at.x,at.y)
    await page.waitForTimeout(130)
    const actual=await hit.count() ? await hit.getAttribute('data-assembly-wire-target') : null
    if(actual===key)return {...at,key:actual}
  }
  throw new Error('No canvas hit for '+String(key)+' around '+JSON.stringify(point))
}
const from3D=(page)=>page.locator('[data-assembly-wire-source]')
const circuitState=(page,kind)=>page.evaluate(lane=>lane==='free'
  ? JSON.parse(localStorage.getItem('machmo-freestyle-v1'))?.doc
  : Object.values(sessionStorage).map(text=>{
    try{return JSON.parse(text)}catch{return null}
  }).find(snapshot=>snapshot?.schemaVersion===5 && snapshot.circuit?.lessonId==='blink')?.circuit,kind)
for(const kind of ['free','guided']){
  test('3D '+kind+' workspace physically hits pins, previews, commits and shares one wire document',async({page},info)=>{
    test.setTimeout(120000)
    const canvas=await enter3D(page,kind)
    // A real projected CAD contact and an exact breadboard hole. The
    // hover assertion still requires the app to recognize each painted point.
    const pin=kind==='free'?'board:left-7':'board-1:left-7'
    const hole={col:23,row:2}
    const before=await circuitState(page,kind)
    expect(before.wires).toHaveLength(4)
    const wireList=kind==='free'?page.locator('.freestyle-assembly .breadboard-wire-list li'):page.locator('.circuit-v2-assembly-wires button')
    await expect(wireList).toHaveCount(4)
    const source=await hoverAt(page,await projectAssemblyPoint(page,{pin}),pin)
    await page.mouse.click(source.x,source.y)
    await expect(from3D(page)).toHaveAttribute('data-assembly-wire-source',source.key)
    let dest=await hoverAt(page,await projectAssemblyPoint(page,{hole}),'bb1:23c')
    await expect(page.locator('[data-assembly-wire-preview]')).toBeVisible()
    expect(await circuitState(page,kind)).toEqual(before)
    await page.screenshot({path:info.outputPath(kind+'-wire-preview.png')})

    const box=await canvas.boundingBox()
    await page.mouse.move(box.x+box.width*.1,box.y+box.height*.35)
    await page.mouse.down()
    await page.mouse.move(box.x+box.width*.15,box.y+box.height*.42,{steps:5})
    await page.mouse.up()
    await expect(wireList).toHaveCount(4)
    // Cancel from actual canvas focus. No wire is recorded.
    await page.keyboard.press('Escape')
    await expect(button(page,'Nối dây 3D')).toHaveAttribute('aria-pressed','false')
    await expect(from3D(page)).toHaveCount(0)
    expect(await circuitState(page,kind)).toEqual(before)
    await button(page,kind==='free'?'Nhìn từ trên':'Góc nhìn từ trên xuống').click()
    await page.locator(kind==='free'?'.freestyle-stage':'.builder-main').evaluate(node=>node.scrollTop=0)
    await button(page,'Nối dây 3D').click()
    const retry=await hoverAt(page,await projectAssemblyPoint(page,{pin}),source.key)
    await page.mouse.click(retry.x,retry.y)
    dest=await hoverAt(page,await projectAssemblyPoint(page,{hole}),dest.key)
    await page.mouse.click(dest.x,dest.y)
    await expect(from3D(page)).toHaveCount(0)

    await expect(wireList).toHaveCount(5)
    await button(page,kind==='free'?'Lắp mạch 2D':'Lắp dây · breadboard').click()
    const lines=page.locator('[data-diagram-wire]')
    await expect(lines).toHaveCount(5)
    await expect(lines.last()).toHaveAttribute('aria-label',new RegExp(source.key+' nối '+dest.key))
    if(kind==='guided'){
      await page.locator('.lesson-file-menu').evaluate(menu => { menu.open = true })
      await page.getByRole('textbox',{name:'Tên project cần lưu'}).fill('Dây 3D · 23c')
      await button(page,'Lưu project').click()
      await expect(page.locator('.lesson-file-menu')).toContainText('Đã lưu bản sao')
    }
    await button(page,kind==='free'?'Sơ đồ (Schematic)':'Sơ đồ nguyên lý').click()
    await expect(page.locator('.circuit-schematic-net-list')).toContainText(dest.key)
    await button(page,kind==='free'?'Lắp mạch 2D':'Lắp dây · breadboard').click()
    await page.locator('.freestyle-extra-trigger').evaluateAll(menus => menus.forEach(menu => { menu.open = true }))
    await button(page,'Hoàn tác dây').click()
    await expect(lines).toHaveCount(4)
    if(kind==='guided'){
      await page.goto('/app/projects')
      const saved=page.locator('.saved-project-card').filter({hasText:'Dây 3D · 23c'})
      await expect(saved).toContainText('5 dây')
      await saved.getByRole('button',{name:'Mở bản sao'}).click()
      await expect(page.locator('[data-diagram-wire]')).toHaveCount(5)
    }
  })
}
