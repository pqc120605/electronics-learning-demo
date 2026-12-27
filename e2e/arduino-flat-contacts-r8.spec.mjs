import {test,expect} from '@playwright/test'
import {readFileSync} from 'node:fs'
// The contact panels sit in a collapsed section of the bench.
const openContactNotes=page=>page.locator('.bench-board-notes').first().evaluate(notes=>{notes.open=true})
const plan=JSON.parse(readFileSync('docs/software/2026-11-30-arduino-flat-contacts-r8-proposal.json'))
const alias=id=>id==='arduino-nano-classic'?'arduino-nano':id==='arduino-mega-2560-r3'?'arduino-mega-2560':id
test.beforeEach(async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1})))
 await page.route('**/api/local-tools/**',route=>route.fulfill({status:404}))
})
for(const width of [375,1440])for(const target of plan.targets){
 test(`${target.boardId} R8 all source contacts catalog2D3D at ${width}`,async({page},info)=>{
  test.setTimeout(180000);await page.setViewportSize({width,height:900})
  await page.goto('/boards?board='+target.boardId+'&view=top')
  const top=page.getByRole('region',{name:'Mặt board 2D',exact:true})
  await expect(top).toBeVisible()
  for(const c of target.contacts){
   const back=top.getByRole('button',{name:'Mặt sau',exact:true})
   if((await back.getAttribute('aria-pressed')==='true')!==(c.side==='back'))await back.click()
   const marker=top.locator('[data-board-pad="'+c.pinId+'"]')
   await expect(marker).toBeVisible()
   await marker.locator('circle').hover()
   await expect(top.locator('.top-board-inspector h3')).toContainText(c.sourceNet)
   await expect(top.locator('.top-board-inspector')).toContainText('Không tự')
   await marker.focus();await marker.press('Enter')
   await expect(page).toHaveURL(new RegExp('pin='+c.pinId))
   await expect(top.locator('.top-board-inspector h3')).toContainText(c.sourceNet)
  }
  await page.evaluate(async()=>{const{BoardScene}=await import('/src/components/board/BoardScene.ts'),create=BoardScene.create;BoardScene.create=function(...args){const s=create.apply(this,args);window.__r8Catalog=s;return s}})
  await page.getByRole('button',{name:'PCB 3D',exact:true}).click()
  const canvas=page.locator('.board-viewer-canvas');await canvas.scrollIntoViewIfNeeded()
  await expect(page.locator('.board-viewer-overlay')).toHaveCount(0,{timeout:40000})
  const aux=page.locator('summary').filter({hasText:'SWD, debug và đầu cắm phụ'});await aux.click()
  for(const c of target.contacts){
   await page.getByRole('button',{name:c.sourceReference+' · '+c.sourceNet,exact:true}).click()
   await canvas.scrollIntoViewIfNeeded()
   // Choosing a contact turns the board to its face after the click.
   await expect.poll(()=>page.evaluate(id=>window.__r8Catalog.projectPin(id)?.visible,c.pinId),c.sourceReference+' source surface visibility').toBe(true)
   const point=await page.evaluate(id=>window.__r8Catalog.projectPin(id),c.pinId)
   await page.mouse.move(point.x,point.y)
   await expect(page.locator('[data-board-contact-hover="'+c.pinId+'"]')).toContainText(c.sourceNet)
   await expect(page.locator('[data-board-contact-hover="'+c.pinId+'"]')).toContainText('Không tự')
   await page.mouse.click(point.x,point.y);await expect(page).toHaveURL(new RegExp('pin='+c.pinId))
  }
  await page.screenshot({path:info.outputPath('r8-catalog-'+target.boardId+'-'+width+'.png')})
 })
 test(`${target.boardId} R8 bench2D3D wiring and existingLED at ${width}`,async({page},info)=>{
  test.setTimeout(180000);await page.setViewportSize({width,height:900})
  await page.goto('/build/freestyle?board='+alias(target.boardId))
  await page.getByRole('button',{name:'Dựng mạch mẫu',exact:true}).click()
  const panel=page.getByRole('region',{name:'Tiếp điểm Arduino R8'}),svg=page.locator('.breadboard-diagram-svg')
  await openContactNotes(page);await expect(panel).toContainText('R8 · '+target.contacts.length)
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1')??'null')?.doc.wires.length??0)).toBeGreaterThan(0)
  const initial=await page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1')))
  const bottom=page.getByRole('button',{name:/Hiện \d+ tiếp điểm mặt dưới R8/})
  for(const c of target.contacts){
   if((await bottom.getAttribute('aria-pressed')==='true')!==(c.side==='back'))await bottom.click()
   const marker=svg.locator('[data-diagram-endpoint="board:'+c.pinId+'"]')
   await expect(marker).toBeVisible();await marker.focus();await marker.press('Enter')
   await expect(marker).toHaveAttribute('aria-pressed','true')
   await expect(page.locator('[data-board-pin-info="'+c.pinId+'"]')).toContainText(c.sourceNet)
   await expect(marker).not.toHaveAttribute('data-seated-hole',/.+/)
   await marker.press('Escape')
  }
  await page.getByRole('tab',{name:/Viết code & Chạy/}).click()
  const usable=await page.locator('.freestyle-work-actions').getByRole('button',{name:'▶ Chạy',exact:true}).evaluate(button=>{const r=button.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return hit===button||button.contains(hit)})
  expect(usable,'Circuit canvas must not cover the Run control').toBe(true)
  await page.locator('.freestyle-work-actions').getByRole('button',{name:'▶ Chạy',exact:true}).click()
  await expect(svg.locator('[data-diagram-part].is-lit')).not.toHaveCount(0)
  await page.locator('.freestyle-work-actions').getByRole('button',{name:'■ Dừng',exact:true}).click()
  await page.evaluate(async()=>{const{AssemblyScene}=await import('/src/components/builder/AssemblyScene.ts'),update=AssemblyScene.prototype.update;AssemblyScene.prototype.update=function(...args){window.__r8Bench=this;return update.apply(this,args)}})
  await page.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click()
  const scene=page.locator('.freestyle-assembly'),canvas=scene.locator('canvas');await expect(canvas).toBeVisible()
  await scene.locator('summary').filter({hasText:'Chọn chân trong 3D'}).click()
  const picker=scene.getByRole('group',{name:'Tất cả chân trong 3D',exact:true})
  for(const c of target.contacts){
   const button=picker.locator('[data-pin-key="board:'+c.pinId+'"]');await button.focus();await button.press('Enter');await canvas.scrollIntoViewIfNeeded()
   const hit=await page.evaluate(async c=>{
    const fs=await import('/src/lib/freestyle/freestyleCircuit.ts'),assembly=await import('/src/lib/freestyle/freestyleAssembly.ts'),rev=await import('/src/lib/arduinoFlatContactsR8.ts')
    const w=fs.parseFreestyleWorkspace(localStorage.getItem('machmo-freestyle-v1')),s=window.__r8Bench,point=assembly.freestyleAssembly(w.doc,w.boardId,w.pinMap).pinPoints['board:'+c.pinId],p=s.project(point.map(v=>v/1000)),r=s.canvas.getBoundingClientRect(),picked=s.pick(r.x+p.x,r.y+p.y)
    return {x:r.x+p.x,y:r.y+p.y,under:s.isUnderneath(),valid:picked?.partId==='board'&&rev.matchesR8ContactHit(w.boardId,c.pinId,picked.pointMm,point)}
   },c)
   expect(hit.under).toBe(c.side==='back');expect(hit.valid,c.sourceReference+' actual source ray').toBe(true)
   await page.mouse.move(hit.x,hit.y)
   await expect(scene.locator('.freestyle-inspection-info').filter({hasText:c.sourceReference})).toContainText(c.sourceNet)
   await page.mouse.click(hit.x,hit.y);await expect(button).toHaveAttribute('aria-pressed','true')
  }
  await page.getByRole('button',{name:'Lắp mạch 2D',exact:true}).click()
  const site=target.contacts.find(c=>c.side==='back')
  if(await bottom.getAttribute('aria-pressed')!=='true')await bottom.click()
  const start=svg.locator('[data-diagram-endpoint="board:'+site.pinId+'"]');await start.focus();await start.press('Enter')
  const end=svg.locator('.diagram-hole-hit-target[data-diagram-endpoint$="j"]:not([data-occupied="true"])').last();await end.focus();await end.press('Enter')
  await expect(svg.locator('[data-diagram-wire]')).toHaveCount(initial.doc.wires.length+1)
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1')))
  expect(saved.doc.parts.map(p=>p.id)).toEqual(initial.doc.parts.map(p=>p.id));expect(saved.code).toBe(initial.code)
  expect(saved.doc.wires.some(w=>[w.from,w.to].some(e=>e.pinId===site.pinId))).toBe(true)
  await page.goto('/build/freestyle?resume=1');await openContactNotes(page);await expect(panel).toContainText('R8 · '+target.contacts.length)
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1')).doc.wires.length)).toBe(saved.doc.wires.length)
  await page.screenshot({path:info.outputPath('r8-bench-'+target.boardId+'-'+width+'.png')})
 })
}
for(const width of [375,1440])test('R8 old draft review cancel/adopt/reload/raw recovery at '+width,async({page})=>{
 test.setTimeout(90000);await page.setViewportSize({width,height:900});await page.goto('/build/freestyle')
 const raw=await page.evaluate(async()=>{const fs=await import('/src/lib/freestyle/freestyleCircuit.ts'),w=fs.defaultFreestyleWorkspace('arduino-uno-r3');for(const p of w.doc.parts)if(p.boardProfile){delete p.boardProfile.sourceContactsRevision;delete p.boardProfile.sourceContactsSha256;delete p.boardProfile.annularContactsRevision;delete p.boardProfile.annularContactsSha256}w.code+='\n// user original';const raw=JSON.stringify(w,null,2);localStorage.setItem('machmo-freestyle-v1',raw);return raw})
 await page.goto('/build/freestyle?resume=1')
 const panel=page.getByRole('region',{name:'Tiếp điểm Arduino R8'}),begin=panel.getByRole('button',{name:'Tạo bản sao R8 để rà soát 18 tiếp điểm',exact:true})
 await openContactNotes(page);await begin.click();await expect(panel.locator('tbody tr')).toHaveCount(18)
 await expect(page.locator('.freestyle-work-actions').getByRole('button',{name:'▶ Chạy',exact:true})).toBeDisabled()
 expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
 await panel.getByRole('button',{name:'Hủy bản sao R8',exact:true}).click();expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
 await openContactNotes(page);await begin.click();await panel.getByRole('checkbox').check();await panel.getByRole('button',{name:'Chấp nhận và lưu bản sao R8',exact:true}).click()
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1')))
 expect(saved.arduinoR8Upgrade.originalRaw).toBe(raw);expect(saved.arduinoR8Upgrade.state).toBe('adopted');expect(saved.identity.revision).toBe(2)
 await page.goto('/build/freestyle?resume=1');await openContactNotes(page);await expect(panel).toContainText('R8 · 18')
 const download=page.waitForEvent('download');await panel.getByRole('button',{name:'Tải dữ liệu gốc R8',exact:true}).click();expect(readFileSync(await(await download).path(),'utf8')).toBe(raw)
})

test('canceling R8 review keeps a wire bend that only exists in the open tab', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/build/freestyle')
  const storageKey = 'machmo-freestyle-v1'
  const original = await page.evaluate(async key => {
    const { defaultFreestyleWorkspace } = await import('/src/lib/freestyle/freestyleCircuit.ts')
    const draft = defaultFreestyleWorkspace('arduino-uno-r3')
    for (const part of draft.doc.parts) {
      if (!part.boardProfile) continue
      delete part.boardProfile.sourceContactsRevision
      delete part.boardProfile.sourceContactsSha256
      delete part.boardProfile.annularContactsRevision
      delete part.boardProfile.annularContactsSha256
    }
    const raw = JSON.stringify(draft, null, 2)
    localStorage.setItem(key, raw)
    return raw
  }, storageKey)
  await page.goto('/build/freestyle?resume=1')
  const wire = page.locator('[data-diagram-wire="w1"]')
  await expect(wire).toBeVisible()
  const path = wire.locator('path').last()
  const originalPath = await path.getAttribute('d')
  const otherTabRaw = await page.evaluate(key => {
    const tabDraft = JSON.parse(localStorage.getItem(key))
    tabDraft.code += '\n// Saved in another tab'
    const raw = JSON.stringify(tabDraft)
    localStorage.setItem(key, raw)
    return raw
  }, storageKey)
  await wire.press('Enter')
  await page.getByRole('button', { name: /Chỉnh đường đi dây w1/ }).press('ArrowDown')
  await expect(path).not.toHaveAttribute('d', originalPath)
  await expect(page.getByText(/Chưa lưu vào trình duyệt/).first()).toBeVisible()
  const bentPath = await path.getAttribute('d')
  const panel = page.getByRole('region', { name: 'Tiếp điểm Arduino R8' })
  await openContactNotes(page)
  await panel.getByRole('button', { name: 'Tạo bản sao R8 để rà soát 18 tiếp điểm', exact: true }).click()
  const download = page.waitForEvent('download')
  await panel.getByRole('button', { name: 'Tải dữ liệu gốc R8', exact: true }).click()
  const recovered = JSON.parse(readFileSync(await (await download).path(), 'utf8'))
  expect.soft(recovered.wireLayout?.w1).toBeTruthy()
  expect(recovered.doc.wires).toEqual(JSON.parse(original).doc.wires)
  expect(recovered.code).toBe(JSON.parse(original).code)
  await panel.getByRole('button', { name: 'Hủy bản sao R8', exact: true }).click()
  await expect(path).toHaveAttribute('d', bentPath)
  expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).toBe(otherTabRaw)
})
