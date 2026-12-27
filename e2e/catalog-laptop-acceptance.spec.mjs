
import { test, expect } from '@playwright/test'
const stored=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1')??'null')?.doc)
const activeView=page=>page.locator('section.circuit-schematic-v2 svg.circuit-schematic-svg')
const sheet=page=>page.locator('.circuit-schematic-scroll')
const midpoint=el=>el.evaluate(node=>{
 const p=new DOMPoint(node.cx.baseVal.value,node.cy.baseVal.value).matrixTransform(node.getScreenCTM())
 return {x:p.x,y:p.y}
})
async function prepare(page,width,height,item){
 await page.setViewportSize({width,height})
 await page.addInitScript(()=>localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1,components:1})))
 await page.goto('/app/components?component='+item)
 await page.getByRole('link',{name:/Lắp thử trên bàn tự do/}).click()
 await expect(page.locator('.breadboard-diagram-svg')).toBeVisible()
 const hole=page.locator('[data-diagram-endpoint="bb1:1a"]')
 if (!await hole.count()) await page.getByRole('button',{name:'Thêm breadboard',exact:true}).click()
}
for (const [width,height] of [[1280,720],[1366,768],[1440,900]]) {
 test('fit real schematic objects without page scroll at '+width+'×'+height,async({page})=>{
   await prepare(page,width,height,'dht11')
   const doc=await stored(page),id=doc.parts.find(p=>p.type==='dht11').id
   const pin=page.locator('[data-diagram-endpoint="'+id+':vcc"]')
   const start=await midpoint(pin),end=await midpoint(page.locator('[data-diagram-endpoint="bb1:1a"]'))
   await page.mouse.click(start.x,start.y);await page.mouse.click(end.x,end.y)
   await expect.poll(async()=>(await stored(page))?.wires.length).toBe(1)
   const graph=await stored(page)
   await page.getByRole('button',{name:'Sơ đồ (Schematic)',exact:true}).click()
   await expect(activeView(page)).toBeVisible()
   const region=await sheet(page).boundingBox()
   const block=await page.locator('.schematic-part-v2').boundingBox()
   expect(block.y).toBeGreaterThanOrEqual(region.y-1)
   expect(block.y+block.height).toBeLessThanOrEqual(region.y+region.height+1)
   const full=await activeView(page).getAttribute('data-sheet-view-box')
   const fitted=await activeView(page).getAttribute('viewBox')
   await page.getByRole('button',{name:'Phóng to sơ đồ',exact:true}).click()
   await expect(activeView(page)).not.toHaveAttribute('viewBox',fitted)
   await expect(activeView(page)).toHaveAttribute('data-sheet-view-box',full)
   await page.getByRole('button',{name:'Vừa mạch',exact:true}).click()
   expect(await page.evaluate(()=>scrollY)).toBe(0)
   expect(await stored(page)).toEqual(graph)
 })
}
test('dense TMP102 pin has a reachable expanded region and the named path keeps the same identity',async({page})=>{
 await prepare(page,1366,768,'tmp102')
 const doc=await stored(page),piece=doc.parts.find(p=>p.type.startsWith('tmp102'))
 const pin=page.locator('[data-diagram-endpoint^="'+piece.id+':"]').first()
 const hit=await pin.evaluate(node=>{
   const center=new DOMPoint(node.cx.baseVal.value,node.cy.baseVal.value).matrixTransform(node.getScreenCTM())
   return [[0,6],[0,-6],[6,0],[-6,0],[4,5],[-4,5],[4,-5],[-4,-5]].map(([x,y])=>({x:x+center.x,y:y+center.y}))
     .find(({x,y})=>document.elementFromPoint(x,y)===node)
 })
 expect(hit,'at least one pointer offset well outside the former 2px target').toBeTruthy()
 const expected=await pin.getAttribute('data-diagram-endpoint')
 const hole=await midpoint(page.locator('[data-diagram-endpoint="bb1:1a"]'))
 await page.mouse.click(hit.x,hit.y);await page.mouse.click(hole.x,hole.y)
 await expect.poll(async()=>(await stored(page)).wires.length).toBe(1)
 const endpoint=(await stored(page)).wires[0].from
 expect(endpoint.partId+':'+endpoint.pinId).toBe(expected)
 await page.getByRole('button',{name:'Chọn chân theo tên',exact:true}).click()
 await expect(page.locator('.breadboard-pin-details')).toHaveAttribute('open','')
})
test('practice filter includes real firmware-only and motion-only links',async({page})=>{
 await page.goto('/app/components?practice=1')
 for(const id of ['dht11','dht22-bare','keypad-4x4','rotary-encoder'])await expect(page.locator('.parts-card[href*="component='+id+'"]')).toHaveCount(1)
})
