import { expect, test } from '@playwright/test'

const button=(root,name)=>root.getByRole('button',{name,exact:true})
const tour=()=>localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1,components:1,home:1,lab:1,boards:1}))
test.beforeEach(async({page,baseURL})=>{
  await page.addInitScript(tour)
  if(baseURL)await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(baseURL).origin?route.continue():route.abort())
})
test('ESP32 DevKit V1 catalog loads the actual LED assembly and returns to PCB',async({page})=>{
  await page.goto('/app/boards?board=esp32-devkit&view=3d')
  const board=button(page,'PCB tham chiếu'), led=button(page,'Lắp mạch LED')
  await expect(board).toHaveAttribute('aria-pressed','true')
  const fetched=page.waitForResponse(r=>new URL(r.url()).pathname==='/models/esp32-led-assembly.glb'&&r.ok())
  await led.click()
  await expect(led).toHaveAttribute('aria-pressed','true',{timeout:3500})
  await fetched
  await expect(page.locator('canvas[aria-label^="Lắp mạch LED"]')).toBeVisible()
  await expect(page.locator('.board-viewer-axis')).toContainText('GPIO23')
  await board.click()
  await expect(board).toHaveAttribute('aria-pressed','true')
  await expect(page.locator('canvas[aria-label^="PCB tham chiếu"]')).toBeVisible()
})
async function fits3D(page){
  const bounds=await page.locator('.freestyle-assembly-stage canvas').evaluate(canvas=>{
    const pane=canvas.closest('.freestyle-stage'), rect=canvas.getBoundingClientRect(), limit=Math.min(innerHeight,pane.getBoundingClientRect().bottom)
    const reachable=selectors=>selectors.map(selector=>{
      const item=document.querySelector(selector)
      if(!item)return false
      const r=item.getBoundingClientRect(), hover=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)
      return r.bottom<=limit+1 && item.contains(hover)
    }).every(Boolean)
    return {height:rect.height,clipped:Math.max(0,rect.bottom-limit),scroll:pane.scrollTop,
      controls:reachable(['.assembly-wire-toggle','.assembly-wire-camera [aria-label="Xoay trái 3D"]','.assembly-wire-camera [aria-label="Phóng to 3D"]','.assembly-wire-camera button:nth-of-type(5)']),
      bodyScroll:document.scrollingElement.scrollHeight-document.scrollingElement.clientHeight}
  })
  expect(bounds.height).toBeGreaterThanOrEqual(210)
  expect(bounds.clipped).toBeLessThanOrEqual(1)
  expect(bounds.scroll).toBe(0)
  expect(bounds.controls).toBe(true)
  expect(bounds.bodyScroll).toBe(0)
}
for(const [width,height] of [[1280,720],[1366,768],[1440,900]]){
  test('DRV8825 handoff keeps native 3D usable without scrolling at '+width, async({page})=>{
    await page.setViewportSize({width,height})
    await page.goto('/app/components?component=drv8825')
    await page.locator('.component-freestyle-link').first().click()
    await page.waitForURL(u=>u.pathname==='/app/lab/freestyle')
    await button(page,'Thêm breadboard').first().click()
    await button(page,'Lắp mạch 3D').click()
    await expect(page.locator('.freestyle-assembly-stage canvas')).toBeVisible()
    await expect(button(page,'Nối dây 3D')).toBeEnabled()
    await fits3D(page)
    await button(page,'Nhìn từ trên').click({trial:true})
    await button(page,'Phóng to 3D').click({trial:true})
  })
}
test('R4 opens an explicit functional 3D diagram, separate from assembly',async({page})=>{
  await page.setViewportSize({width:1366,height:768})
  await page.goto('/app/lab/freestyle?fixture=ds18b20-r4')
  await button(page,'Lắp mạch 3D').click()
  await button(page,'Sơ đồ chức năng 3D').click({timeout:3500})
  const view=page.getByRole('region',{name:'Sơ đồ chức năng 3D'})
  await expect(view.getByRole('img',{name:'Sơ đồ chức năng 3D, không phải vị trí chân thật'})).toBeVisible()
  await expect(view).toContainText('Không phải model vật lý')
  await expect(view.locator('[data-functional-wire-summary]')).toHaveText(/[1-9]\d*\/[1-9]\d* dây logic/)
  await expect(button(view,'Nối dây 3D')).toHaveCount(0)
  await view.locator('.functional-terminal-list summary').click()
  await view.locator('.functional-terminal-list button').first().click()
  await expect(view.locator('.functional-terminal-list [role=status]')).toContainText('Net ')
  await button(page,'Về mô hình lắp mạch').click()
  await expect(page.locator('.freestyle-assembly-stage canvas')).toBeVisible()
})