import{test,expect}from'@playwright/test'
import{createServer}from'vite'
const fixtures={},signalPins={}
// Undo lives in the circuit menu, which closes after each action.
const undoWire=async bench=>{await bench.locator('.freestyle-extra-trigger').evaluateAll(menus=>menus.forEach(menu=>{menu.open=true}));await bench.getByRole('button',{name:'Hoàn tác dây',exact:true}).click()}
test.beforeAll(async()=>{const s=await createServer({configFile:false,envDir:false,logLevel:'silent',server:{middlewareMode:true,watch:null,hmr:false},optimizeDeps:{noDiscovery:true,include:[]}});try{const c=await s.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts'),{withBoardPinProfile}=await s.ssrLoadModule('/src/lib/boardCircuitPins.ts'),{freestylePresentation}=await s.ssrLoadModule('/src/lib/freestyle/freestylePresentation.ts'),{j5R21Scope}=await s.ssrLoadModule('/src/lib/j5MeasurementContactsR21.ts');for(const id of ['esp32-c6-devkitc-1','esp32-h2-devkitm-1','stm32-blue-pill-f103']){const w=c.workspaceWithFreestyleBoard(c.blankFreestyleWorkspace(),id);w.doc=withBoardPinProfile(w.doc,id,freestylePresentation(id,w.pinMap,w.doc).pinAnchors,id==='stm32-blue-pill-f103'?undefined:j5R21Scope);signalPins[id]=(await s.ssrLoadModule('/src/lib/boardCircuitPins.ts')).getBenchBoardProfile(id,w.doc.parts.find(p=>p.type==='board').boardProfile).pins.filter(p=>p.role==='signal').slice(0,3).map(p=>p.id);fixtures[id]=JSON.stringify(w)}}finally{await s.close()}})

for (const [board, width] of [['esp32-c6-devkitc-1', 375], ['esp32-h2-devkitm-1', 1440]]) {
  test(`2D keeps an ordinary wire start when J5 is retried on ${board}`, async ({ page }) => {
    test.setTimeout(90000)
    await page.setViewportSize({ width, height: 900 })
    let denyPatch = true
    await page.route('**/models/j5-contacts-r21/**', route => denyPatch ? route.fulfill({ status: 503, body: 'unavailable' }) : route.continue())
    await page.addInitScript(raw => {
      if (!sessionStorage.getItem('j5-test-seeded')) {
        localStorage.setItem('machmo-freestyle-v1', raw)
        sessionStorage.setItem('j5-test-seeded', '1')
      }
      localStorage.setItem('mm-tour-seen', JSON.stringify({ freestyle: 1 }))
    }, fixtures[board])
    await page.goto('/build/freestyle?resume=1')
    const status = page.locator('[data-j5-live-geometry]')
    const editor = page.getByRole('region', { name: 'Lắp mạch trên breadboard', exact: true })
    const pending = page.locator('.bench-next').filter({ hasText: 'Đang nối từ' })
    const pin = id => editor.locator(`[data-breadboard-control-endpoint="board:${id}"]`)
    const saved = () => page.evaluate(() => localStorage.getItem('machmo-freestyle-v1'))
    const [from, to, laterFrom] = signalPins[board]

    await expect(status).toHaveAttribute('data-j5-live-geometry', 'unavailable', { timeout: 25000 })
    await editor.getByText('Nối bằng danh sách chân', { exact: true }).click()
    await pin(from).press('Enter')
    await expect(pending).toBeVisible()
    const original = await saved()
    denyPatch = false
    await page.getByRole('button', { name: 'Thử tải lại tiếp điểm J5', exact: true }).click()
    await expect(status).toHaveAttribute('data-j5-live-geometry', 'ready', { timeout: 25000 })
    await expect(pending).toBeVisible()
    await expect(pin(from)).toHaveClass(/is-pending/)
    expect(await saved()).toBe(original)
    await pin(to).press('Enter')
    const ends = pins => pins.map(pinId => ({ kind: 'pin', partId: 'board', pinId }))
    const currentWires = async () => JSON.parse(await saved()).doc.wires.map(({ from, to }) => [from, to])
    await expect.poll(currentWires).toEqual([ends([from, to])])
    await expect(pending).toHaveCount(0)

    // After retry, an ordinary start can be connected to a J5 pad using the current source geometry.
    await pin(laterFrom).press('Enter')
    await editor.getByLabel('Mặt tiếp xúc J5 2D', { exact: true }).selectOption('bottom')
    await pin('aux-j5-2').press('Enter')
    await expect.poll(currentWires).toEqual([ends([from, to]), ends([laterFrom, 'aux-j5-2'])])
    const result = JSON.parse(await saved())
    expect(result.wireContactFaces.byWireId[result.doc.wires[0].id]).toBeUndefined()
    expect(result.wireContactFaces.byWireId[result.doc.wires[1].id]).toEqual({ to: 'bottom' })
    await page.goto('/build/freestyle?resume=1')
    await expect(editor.locator('[data-diagram-wire]')).toHaveCount(2, { timeout: 25000 })
    expect(JSON.parse(await saved())).toEqual(result)
  })
}

for(const board of ['esp32-c6-devkitc-1','esp32-h2-devkitm-1'])for(const width of [375,1440])test(`live source ownership fallback retry and view transitions ${board} ${width}`,async({page})=>{
 await page.setViewportSize({width,height:900});let denyPatch=true
 await page.route('**/*',r=>{const u=new URL(r.request().url());return u.hostname!=='127.0.0.1'?r.abort():denyPatch&&u.pathname.startsWith('/models/j5-contacts-r21/')?r.fulfill({status:503,body:'unavailable'}):r.continue()})
 const raw=fixtures[board];await page.addInitScript(raw=>{performance.setResourceTimingBufferSize(5000);if(!sessionStorage.getItem('j5-test-seeded')){localStorage.setItem('machmo-freestyle-v1',raw);sessionStorage.setItem('j5-test-seeded','1')}localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1}))},raw)
 await page.goto('/build/freestyle?resume=1');const bench=page.locator('.freestyle-bench'),status=bench.locator('[data-j5-live-geometry]')
 await expect(status).toHaveAttribute('data-j5-live-geometry','unavailable',{timeout:30000});await expect(bench.locator('[data-j5-copper]')).toHaveCount(2)
 denyPatch=false;await bench.getByRole('button',{name:'Thử tải lại tiếp điểm J5',exact:true}).click();await expect(status).toHaveAttribute('data-j5-live-geometry','ready',{timeout:30000})
 await bench.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click();const view=bench.getByRole('region',{name:'Lắp mạch 3D',exact:true});await expect(view.locator('canvas')).toBeVisible();await expect(status).toHaveAttribute('data-j5-live-geometry','ready',{timeout:30000})
 await page.evaluate(()=>{const canvas=document.querySelector('.freestyle-assembly-stage canvas');const gl=canvas.getContext('webgl2')||canvas.getContext('webgl');const extension=gl?.getExtension('WEBGL_lose_context');if(!extension)throw Error('Context loss extension unavailable');extension.loseContext()})
 await expect(status).toHaveAttribute('data-j5-live-geometry','unavailable',{timeout:10000})
 await bench.getByRole('button',{name:'Lắp mạch 2D',exact:true}).click();await expect(status).toHaveAttribute('data-j5-live-geometry','ready',{timeout:30000})
 await bench.getByRole('button',{name:'Sơ đồ (Schematic)',exact:true}).click();await expect(status).toHaveCount(0)
 await bench.getByRole('button',{name:'Lắp mạch 2D',exact:true}).click();await expect(status).toHaveAttribute('data-j5-live-geometry','ready',{timeout:30000})
 expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
})

for(const board of ['esp32-c6-devkitc-1','esp32-h2-devkitm-1'])for(const width of [375,1440])test(`wire faces roundtrip and history across both views ${board} ${width}`,async({page})=>{
 await page.setViewportSize({width,height:900});await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await page.addInitScript(raw=>{performance.setResourceTimingBufferSize(5000);if(!sessionStorage.getItem('j5-test-seeded')){localStorage.setItem('machmo-freestyle-v1',raw);sessionStorage.setItem('j5-test-seeded','1')}localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1}))},fixtures[board]);await page.goto('/build/freestyle?resume=1')
 const bench=page.locator('.freestyle-bench'),state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1'))),wireCount=n=>expect.poll(async()=>(await state()).doc.wires.length).toBe(n)
 await expect(bench.locator('[data-j5-live-geometry]')).toHaveAttribute('data-j5-live-geometry','ready',{timeout:30000})
 const editor=bench.getByRole('region',{name:'Lắp mạch trên breadboard',exact:true});await editor.getByText('Nối bằng danh sách chân',{exact:true}).click()
 const pin=id=>editor.locator('[data-breadboard-control-endpoint="board:'+id+'"]')
 await editor.getByLabel('Mặt tiếp xúc J5 2D',{exact:true}).selectOption('bottom');await pin('aux-j5-1').press('Enter');await pin(signalPins[board][0]).press('Enter');await wireCount(1)
 let w=await state(),first=w.doc.wires[0].id;expect(w.wireContactFaces.byWireId[first].from).toBe('bottom');await expect(editor.locator('[data-diagram-wire]')).toHaveCount(1)
 await editor.getByLabel('Mặt tiếp xúc J5 2D',{exact:true}).selectOption('top');await pin('aux-j5-1').click();await pin(signalPins[board][1]).click();await wireCount(2)
 let second=(await state()).doc.wires[1].id;expect((await state()).wireContactFaces.byWireId[second].from).toBe('top');await expect(editor.locator('[data-diagram-wire]')).toHaveCount(2)
 await bench.getByText('Mạch & tệp', { exact: true }).click()
 await undoWire(bench);await wireCount(1);expect((await state()).wireContactFaces.byWireId[second]).toBeUndefined()
 await pin('aux-j5-1').click();await pin(signalPins[board][1]).click();await wireCount(2);second=(await state()).doc.wires[1].id
 await bench.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click();const view=bench.getByRole('region',{name:'Lắp mạch 3D',exact:true});await expect(bench.locator('[data-j5-live-geometry]')).toHaveAttribute('data-j5-live-geometry','ready',{timeout:30000});await view.locator('.freestyle-pin-list summary').click();await view.getByLabel('Mặt tiếp xúc J5 3D',{exact:true}).selectOption('bottom');await view.locator('[data-pin-key="board:aux-j5-2"]').click();await view.getByRole('button',{name:/^Nối dây tại /}).click();await view.locator('[data-pin-key="board:'+signalPins[board][2]+'"]').click();await view.getByRole('button',{name:/^Nối dây tại /}).click();await wireCount(3)
 w = await state()
 const third = w.doc.wires[2].id
 expect(w.wireContactFaces.byWireId[third].from).toBe('bottom')
 const wireDetails = view.getByRole('region', { name: 'Dây đang chọn' })
 await wireDetails.getByRole('button', { name: 'Đổi điểm bắt đầu', exact: true }).click()
 await view.getByLabel('Mặt tiếp xúc J5 3D', { exact: true }).selectOption('top')
 await view.locator('button[data-pin-key="board:aux-j5-2"]').click()
 await view.getByRole('button', { name: /^Chuyển đầu dây tới / }).click()
 await expect.poll(async () => (await state()).wireContactFaces.byWireId[third].from).toBe('top')
 expect((await state()).doc.wires).toEqual(w.doc.wires)
 await bench.getByText('Mạch & tệp', { exact: true }).click()
 await undoWire(bench)
 await expect.poll(async () => (await state()).wireContactFaces.byWireId[third].from).toBe('bottom')
 const saved = JSON.stringify(await state())
 await page.reload()
 await expect(bench.locator('[data-j5-live-geometry]')).toHaveAttribute('data-j5-live-geometry','ready',{timeout:30000})
 await wireCount(3)
 expect(JSON.stringify(await state())).toBe(saved)
 await expect(bench.locator('[data-diagram-wire]')).toHaveCount(3)
 await bench.locator('[data-diagram-wire="'+third+'"]').press('Enter');await bench.getByRole('button',{name:'Xóa dây '+third,exact:true}).click();await wireCount(2);expect((await state()).wireContactFaces.byWireId[third]).toBeUndefined();await undoWire(bench);await wireCount(3);expect((await state()).wireContactFaces.byWireId[third].from).toBe('bottom')
})

for(const board of ['esp32-c6-devkitc-1','esp32-h2-devkitm-1'])for(const width of [375,1440])test(`copper pointer face reconnect and lost proof rejection ${board} ${width}`,async({page})=>{
 await page.setViewportSize({width,height:900});await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await page.addInitScript(raw=>{performance.setResourceTimingBufferSize(5000);localStorage.setItem('machmo-freestyle-v1',raw);localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1}))},fixtures[board]);await page.goto('/build/freestyle?resume=1');const bench=page.locator('.freestyle-bench'),editor=bench.getByRole('region',{name:'Lắp mạch trên breadboard',exact:true}),status=bench.locator('[data-j5-live-geometry]'),state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1')))
 await expect(status).toHaveAttribute('data-j5-live-geometry','ready',{timeout:30000});await editor.getByText('Nối bằng danh sách chân',{exact:true}).click();const pin=id=>editor.locator('[data-breadboard-control-endpoint="board:'+id+'"]')
 // An actual SVG copper hit; clicking the empty bore does not select the pad.
 await editor.locator('[data-j5-copper="aux-j5-1"]').scrollIntoViewIfNeeded()
 const point=await editor.locator('[data-j5-copper="aux-j5-1"]').evaluate(path=>{const b=path.getBBox(),m=path.getScreenCTM(),p=new DOMPoint(b.x+b.width*.9,b.y+b.height/2).matrixTransform(m),hole=new DOMPoint(b.x+b.width/2,b.y+b.height/2).matrixTransform(m);return {x:p.x,y:p.y,holeX:hole.x,holeY:hole.y}})
 await page.mouse.click(point.holeX,point.holeY);await expect(pin('aux-j5-1')).toHaveAttribute('aria-pressed','false');const rim=await editor.locator('[data-j5-copper="aux-j5-1"]').boundingBox();await page.mouse.click(rim.x+rim.width*.9,rim.y+rim.height/2);await expect(pin('aux-j5-1')).toHaveAttribute('aria-pressed','true');await pin(signalPins[board][0]).click();await expect.poll(async()=>(await state()).doc.wires.length).toBe(1)
 const id=(await state()).doc.wires[0].id;expect((await state()).wireContactFaces.byWireId[id].from).toBe('top')
 await editor.locator('[data-diagram-wire="'+id+'"]').press('Enter');await editor.getByRole('button',{name:'Chỉnh đầu dây '+id,exact:true}).click();await editor.getByLabel('Mặt tiếp xúc J5 2D',{exact:true}).selectOption('bottom');await pin('aux-j5-1').click();await expect.poll(async()=>(await state()).wireContactFaces.byWireId[id].from).toBe('bottom');await undoWire(bench);await expect.poll(async()=>(await state()).wireContactFaces.byWireId[id].from).toBe('top')
 await bench.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click();const view=bench.getByRole('region',{name:'Lắp mạch 3D',exact:true});await expect(status).toHaveAttribute('data-j5-live-geometry','ready',{timeout:30000});await view.locator('.freestyle-pin-list summary').click();await view.locator('[data-pin-key="board:aux-j5-2"]').click();await view.getByRole('button',{name:/^Nối dây tại /}).click();const saved=JSON.stringify(await state())
 await page.evaluate(()=>{const c=document.querySelector('.freestyle-assembly-stage canvas'),gl=c.getContext('webgl2')||c.getContext('webgl');gl.getExtension('WEBGL_lose_context').loseContext()});await expect(status).toHaveAttribute('data-j5-live-geometry','unavailable');await view.locator('[data-pin-key="board:'+signalPins[board][1]+'"]').click();await view.getByRole('button',{name:/^Nối dây tại /}).click();await expect(bench.getByText('J5: tiếp điểm chưa sẵn sàng để nối dây. Giữ bản nháp và xác minh đúng board, nguồn hình học và mặt tiếp xúc hiện hành.',{exact:true})).toBeVisible();expect(JSON.stringify(await state())).toBe(saved);await expect(bench.getByText(/^Đã nối /)).toHaveCount(0)
 await bench.getByRole('button',{name:'Lắp mạch 2D',exact:true}).click();await expect(status).toHaveAttribute('data-j5-live-geometry','ready');expect((await state()).doc.wires.length).toBe(1)
 await page.screenshot({path:test.info().outputPath('copper-and-face.png'),fullPage:false})
})

test.describe('J5 touch interaction', () => {
test.use({ hasTouch: true })
for(const board of ['esp32-c6-devkitc-1','esp32-h2-devkitm-1'])test(`touch actual 3D copper both faces ${board}`,async({page})=>{
 await page.setViewportSize({width:375,height:900});await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await page.addInitScript(raw=>{performance.setResourceTimingBufferSize(5000);localStorage.setItem('machmo-freestyle-v1',raw);localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1}))},fixtures[board]);await page.goto('/build/freestyle?resume=1');const bench=page.locator('.freestyle-bench');await bench.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click();const view=bench.getByRole('region',{name:'Lắp mạch 3D',exact:true});await expect(bench.locator('[data-j5-live-geometry]')).toHaveAttribute('data-j5-live-geometry','ready',{timeout:30000});await page.evaluate(async()=>{const r=performance.getEntriesByType('resource').filter(r=>/\/src\/components\/builder\/AssemblyScene\.ts(?:\?|$)/.test(new URL(r.name).pathname+new URL(r.name).search)).at(-1);if(!r)throw Error('Actual scene module not observed');const{AssemblyScene}=await import(r.name),original=AssemblyScene.prototype.setPreset;AssemblyScene.prototype.setPreset=function(...args){window.__j5LiveScene=this;return original.apply(this,args)}});await view.getByRole('button',{name:'Nhìn từ trên',exact:true}).click();await view.locator('.freestyle-pin-list summary').click()
 for(const [i,face]of ['top','bottom'].entries()){
  const pinId='aux-j5-'+(i+1);await view.locator('canvas').scrollIntoViewIfNeeded();const point=await page.evaluate(async({board,pinId,face})=>{const{getJ5R21Target}=await import('/src/lib/j5MeasurementContactsR21.ts'),{localToWorld}=await import('/src/lib/assemblyLayout.ts'),s=window.__j5LiveScene,c=getJ5R21Target(board).contacts.find(c=>c.id===pinId),placement=s.plan.placements.find(p=>p.partId==='board'),p=localToWorld(placement,c.viewSurfaceContactPointsMm[face]).map(v=>v/1000);s.azimuth=0;s.elevation=face==='top'?Math.PI/2:-Math.PI/2;s.target=p;s.distance=.018;s.render();const r=s.canvas.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}},{board,pinId,face});await page.touchscreen.tap(point.x,point.y);await expect(view.locator('button[data-pin-key="board:'+pinId+'"]')).toHaveAttribute('aria-pressed','true');await expect(view.getByLabel('Mặt tiếp xúc J5 3D',{exact:true})).toHaveValue(face);await view.getByRole('button',{name:/^Nối dây tại /}).click();await view.locator('[data-pin-key="board:'+signalPins[board][i]+'"]').click();await view.getByRole('button',{name:/^Nối dây tại /}).click();await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1')).doc.wires.length)).toBe(i+1)
 }
 const w=await page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1')));expect(w.wireContactFaces.byWireId[w.doc.wires[0].id].from).toBe('top');expect(w.wireContactFaces.byWireId[w.doc.wires[1].id].from).toBe('bottom')
})
})

for(const board of ['esp32-c6-devkitc-1','esp32-h2-devkitm-1'])test(`global history survives rejected J5 redo and includes face-only edits ${board}`,async({page})=>{
 await page.setViewportSize({width:1440,height:900});await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await page.addInitScript(raw=>{localStorage.setItem('machmo-freestyle-v1',raw);localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1}))},fixtures[board]);await page.goto('/build/freestyle?resume=1');const bench=page.locator('.freestyle-bench'),status=bench.locator('[data-j5-live-geometry]'),state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1'))),count=n=>expect.poll(async()=>(await state()).doc.wires.length).toBe(n)
 await expect(status).toHaveAttribute('data-j5-live-geometry','ready',{timeout:30000});let editor=bench.getByRole('region',{name:'Lắp mạch trên breadboard',exact:true});await editor.getByText('Nối bằng danh sách chân',{exact:true}).click();await editor.locator('[data-breadboard-control-endpoint="board:aux-j5-1"]').click();await editor.locator('[data-breadboard-control-endpoint="board:'+signalPins[board][0]+'"]').click();await count(1);const id=(await state()).doc.wires[0].id
 await bench.press('Control+z');await count(0);await bench.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click();await expect(status).toHaveAttribute('data-j5-live-geometry','ready',{timeout:30000});await page.evaluate(()=>{const c=document.querySelector('.freestyle-assembly-stage canvas'),gl=c.getContext('webgl2')||c.getContext('webgl');gl.getExtension('WEBGL_lose_context').loseContext()});await expect(status).toHaveAttribute('data-j5-live-geometry','unavailable');const saved=JSON.stringify(await state());await bench.press('Control+Shift+z');await expect(bench).toContainText('J5: tiếp điểm chưa sẵn sàng để nối dây');await expect(bench).not.toContainText('Đã làm lại thay đổi mạch.');expect(JSON.stringify(await state())).toBe(saved)
 await bench.getByRole('button',{name:'Lắp mạch 2D',exact:true}).click();await expect(status).toHaveAttribute('data-j5-live-geometry','ready');await bench.press('Control+Shift+z');await count(1);expect((await state()).wireContactFaces.byWireId[id].from).toBe('top')
 editor=bench.getByRole('region',{name:'Lắp mạch trên breadboard',exact:true});await editor.getByText('Nối bằng danh sách chân',{exact:true}).click();await editor.locator('[data-diagram-wire="'+id+'"]').press('Enter');await editor.getByRole('button',{name:'Chỉnh đầu dây '+id,exact:true}).click();await editor.getByLabel('Mặt tiếp xúc J5 2D',{exact:true}).selectOption('bottom');await editor.locator('[data-breadboard-control-endpoint="board:aux-j5-1"]').click();await expect.poll(async()=>(await state()).wireContactFaces.byWireId[id].from).toBe('bottom');await bench.press('Control+z');await count(1);expect((await state()).wireContactFaces.byWireId[id].from).toBe('top');await bench.press('Control+Shift+z');await count(1);expect((await state()).wireContactFaces.byWireId[id].from).toBe('bottom')
})

for(const width of [375,1440])test(`Blue Pill J5 lookup keeps all four pads distinct from R21 ${width}`,async({page})=>{
 await page.setViewportSize({width,height:900});await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());const raw=fixtures['stm32-blue-pill-f103'];await page.addInitScript(raw=>{localStorage.setItem('machmo-freestyle-v1',raw);localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1}))},raw);await page.goto('/build/freestyle?resume=1');const bench=page.locator('.freestyle-bench'),editor=bench.getByRole('region',{name:'Lắp mạch trên breadboard',exact:true});await expect(bench.locator('[data-j5-live-geometry]')).toHaveCount(0);await editor.getByText('Nối bằng danh sách chân',{exact:true}).click()
 for(const id of ['aux-j5-1','aux-j5-2','aux-j5-3','aux-j5-4']){await expect(editor.locator('[data-breadboard-control-endpoint="board:'+id+'"]')).toHaveCount(1);await expect(editor.locator('[data-circuit-endpoint="board:'+id+'"]')).toHaveCount(1)}
 await editor.locator('[data-breadboard-control-endpoint="board:aux-j5-1"]').click();await editor.locator('[data-breadboard-control-endpoint="board:aux-j5-2"]').click();await expect(bench).toContainText('chỉ để tra cứu');expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
 await bench.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click();const view=bench.getByRole('region',{name:'Lắp mạch 3D',exact:true});await view.locator('.freestyle-pin-list summary').click();for(const id of ['aux-j5-1','aux-j5-2','aux-j5-3','aux-j5-4']){const button=view.locator('button[data-pin-key="board:'+id+'"]');await expect(button).toHaveCount(1);await button.click();await expect(button).toHaveAttribute('aria-pressed','true');await expect(view).toContainText('Chân này chỉ để tra cứu vì tín hiệu chưa được xác minh.')};await expect(view.getByLabel('Mặt tiếp xúc J5 3D',{exact:true})).toHaveCount(0);expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
})

for(const board of ['esp32-c6-devkitc-1','esp32-h2-devkitm-1'])test(`drag real J5 copper in both endpoint directions ${board}`,async({page})=>{
 await page.setViewportSize({width:1440,height:1000});await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await page.addInitScript(raw=>{localStorage.setItem('machmo-freestyle-v1',raw);localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1}))},fixtures[board]);await page.goto('/build/freestyle?resume=1');const bench=page.locator('.freestyle-bench'),editor=bench.getByRole('region',{name:'Lắp mạch trên breadboard',exact:true}),state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1')));await expect(bench.locator('[data-j5-live-geometry]')).toHaveAttribute('data-j5-live-geometry','ready',{timeout:30000})
 const copper=async id=>{const path=editor.locator('[data-j5-copper="'+id+'"]');await path.scrollIntoViewIfNeeded();return path.evaluate(path=>{const b=path.getBBox(),p=new DOMPoint(b.x+b.width*.9,b.y+b.height/2).matrixTransform(path.getScreenCTM());return{x:p.x,y:p.y}})}
 const terminal=async id=>editor.locator('[data-circuit-endpoint="board:'+id+'"]').evaluate(c=>{const r=c.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}})
 const drag=async(a,b)=>{await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:12});await page.mouse.up()}
 await drag(await copper('aux-j5-1'),await terminal(signalPins[board][0]));await expect.poll(async()=>(await state()).doc.wires.length).toBe(1);let w=await state();expect(w.wireContactFaces.byWireId[w.doc.wires[0].id].from).toBe('top');await expect(editor.locator('[data-diagram-wire]')).toHaveCount(1)
 await editor.getByLabel('Mặt tiếp xúc J5 2D',{exact:true}).selectOption('bottom');const target=await copper('aux-j5-2');await drag(await terminal(signalPins[board][1]),target);await expect.poll(async()=>(await state()).doc.wires.length).toBe(2);w=await state();expect(w.wireContactFaces.byWireId[w.doc.wires[1].id].to).toBe('bottom');expect(w.doc.wires[1].to.pinId).toBe('aux-j5-2');await expect(editor.locator('[data-diagram-wire]')).toHaveCount(2)
})

for(const board of ['esp32-c6-devkitc-1','esp32-h2-devkitm-1'])for(const width of [375,1440])test(`seated J5 retains scope faces and wire across views and reload ${board} ${width}`,async({page})=>{
 await page.setViewportSize({width,height:1000});await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await page.addInitScript(raw=>{if(!sessionStorage.getItem('j5-seat-seeded')){localStorage.setItem('machmo-freestyle-v1',raw);sessionStorage.setItem('j5-seat-seeded','1')}localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1}))},fixtures[board]);await page.goto('/build/freestyle?resume=1');const bench=page.locator('.freestyle-bench'),state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1'))),status=bench.locator('[data-j5-live-geometry]');await expect(status).toHaveAttribute('data-j5-live-geometry','ready',{timeout:30000});const code=(await state()).code
 await bench.getByRole('tab',{name:/Thêm linh kiện/}).click();await bench.getByRole('combobox',{name:'Mẫu breadboard',exact:true}).selectOption('adafruit-239-r2c-1');const seat=bench.locator('[aria-label^="Cắm "][aria-label$=" lên Adafruit #239"]');await seat.getByRole('button',{name:'Cắm lên breadboard',exact:true}).click();const column=await seat.getByLabel(/^Cột đầu của /).inputValue();await seat.getByRole('button',{name:/^Xác nhận cắm /}).press('Enter');await expect(bench.locator('[data-diagram-part="board"]')).toHaveAttribute('data-board-seated','true');await expect(status).toHaveAttribute('data-j5-live-geometry','ready',{timeout:30000});expect((await state()).doc.parts.find(p=>p.type==='board').boardProfile.measurementContactsRevision).toBe('MM-C6-H2-J5-SOLDER-CONTACTS-R21')
 const editor=bench.getByRole('region',{name:'Lắp mạch trên breadboard',exact:true});await editor.getByText('Nối bằng danh sách chân',{exact:true}).click();await editor.getByLabel('Mặt tiếp xúc J5 2D',{exact:true}).selectOption('bottom');await editor.locator('[data-breadboard-control-endpoint="board:aux-j5-1"]').press('Enter');await editor.locator('[data-circuit-endpoint="bb1:1a"]').click();await expect.poll(async()=>(await state()).doc.wires.length).toBe(1);const w=await state(),id=w.doc.wires[0].id;expect(w.wireContactFaces.byWireId[id].from).toBe('bottom');expect(w.code).toBe(code);await expect(editor.locator('[data-diagram-wire="'+id+'"]')).toHaveCount(1)
 await bench.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click();await expect(status).toHaveAttribute('data-j5-live-geometry','ready',{timeout:30000});const view=bench.getByRole('region',{name:'Lắp mạch 3D',exact:true});await expect(view.locator('[data-board-seat-3d]')).toHaveAttribute('data-board-seat-3d',column);await view.getByRole('button',{name:'Nhìn từ dưới',exact:true}).click();expect((await state()).wireContactFaces.byWireId[id].from).toBe('bottom');expect((await state()).code).toBe(code)
 await page.reload();await expect(status).toHaveAttribute('data-j5-live-geometry','ready',{timeout:30000});await expect(bench.locator('[data-diagram-part="board"]')).toHaveAttribute('data-board-seated','true');await expect(bench.locator('[data-diagram-wire="'+id+'"]')).toHaveCount(1);expect((await state()).wireContactFaces.byWireId[id].from).toBe('bottom');expect((await state()).code).toBe(code)
})


for(const [board,lookup]of [['stm32-blue-pill-f103','aux-j5-1'],['esp32-c6-devkitc-1','j1-16']])for(const width of [375,1440])test.describe(()=>{test.use({hasTouch:width===375});test(`lookup-only selection does not start a connection ${board} ${width}`,async({page})=>{
 await page.setViewportSize({width,height:900});await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());const raw=fixtures[board];await page.addInitScript(raw=>{if(!sessionStorage.getItem('lookup-only-seeded')){localStorage.setItem('machmo-freestyle-v1',raw);sessionStorage.setItem('lookup-only-seeded','1')}localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1}))},raw);await page.goto('/build/freestyle?resume=1');const bench=page.locator('.freestyle-bench'),editor=bench.getByRole('region',{name:'Lắp mạch trên breadboard',exact:true});await editor.getByText('Nối bằng danh sách chân',{exact:true})[width===375?'tap':'click']();
 const control=editor.locator('[data-breadboard-control-endpoint="board:'+lookup+'"]');if(width===1440){await control.focus();await page.keyboard.press('Enter')}else await control.tap();await expect(control).not.toHaveClass(/is-pending/);await expect(bench).toContainText('chỉ để tra cứu');
 const good=editor.locator('[data-breadboard-control-endpoint="board:'+signalPins[board][0]+'"]');await good[width===375?'tap':'click']();await expect(good).toHaveClass(/is-pending/);await control[width===375?'tap':'click']();await expect(good).not.toHaveClass(/is-pending/);await expect(control).not.toHaveClass(/is-pending/);expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw);
 if(width===1440){
  const from=editor.locator('[data-circuit-endpoint="board:'+lookup+'"]'),to=editor.locator('[data-circuit-endpoint="board:'+signalPins[board][0]+'"]');await from.scrollIntoViewIfNeeded();const a=await from.boundingBox(),b=await to.boundingBox();if(!a||!b)throw Error('Missing actual diagram pin target');
  for(const [start,end]of [[a,b],[b,a]]){await page.mouse.move(start.x+start.width/2,start.y+start.height/2);await page.mouse.down();await page.mouse.move(end.x+end.width/2,end.y+end.height/2,{steps:8});await page.mouse.up();await expect(control).not.toHaveClass(/is-pending/);await expect(good).not.toHaveClass(/is-pending/);expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)}
 }
 await bench.getByRole('button',{name:'Lắp mạch 3D',exact:true})[width===375?'tap':'click']();const view=bench.getByRole('region',{name:'Lắp mạch 3D',exact:true});await view.locator('.freestyle-pin-list summary')[width===375?'tap':'click']();const pin=view.locator('button[data-pin-key="board:'+lookup+'"]');await pin[width===375?'tap':'click']();await expect(pin).toHaveAttribute('aria-pressed','true');await expect(view.getByRole('button',{name:/^Nối dây tại /})).toBeDisabled();await expect(view).toContainText('chỉ để tra cứu');
 await view.locator('button[data-pin-key="board:'+signalPins[board][0]+'"]')[width===375?'tap':'click']();await expect(view.getByRole('button',{name:/^Nối dây tại /})).toBeEnabled();await view.getByRole('button',{name:/^Nối dây tại /})[width===375?'tap':'click']();await view.locator('button[data-pin-key="board:'+signalPins[board][1]+'"]')[width===375?'tap':'click']();await view.getByRole('button',{name:/^Nối dây tại /})[width===375?'tap':'click']();await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('machmo-freestyle-v1')).doc.wires.length)).toBe(1);await bench.getByRole('button',{name:'Lắp mạch 2D',exact:true})[width===375?'tap':'click']();await expect(editor.locator('[data-diagram-wire]')).toHaveCount(1);await page.goto('/build/freestyle?resume=1');await expect(page.locator('[data-diagram-wire]')).toHaveCount(1);
})})


for(const board of ['esp32-c6-devkitc-1','esp32-h2-devkitm-1'])test('scoped J5 pin information agrees in2D and3D '+board,async({page})=>{
 await page.setViewportSize({width:1440,height:1400});await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());const raw=fixtures[board];await page.addInitScript(raw=>{localStorage.setItem('machmo-freestyle-v1',raw);localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1}))},raw);await page.goto('/build/freestyle?resume=1');const bench=page.locator('.freestyle-bench'),editor=bench.getByRole('region',{name:'Lắp mạch trên breadboard',exact:true});await expect(bench.locator('[data-j5-live-geometry]')).toHaveAttribute('data-j5-live-geometry','ready');await editor.getByText('Nối bằng danh sách chân',{exact:true}).click();
 for(const id of ['aux-j5-1','aux-j5-2']){const choice=editor.locator('button[data-breadboard-control-endpoint="board:'+id+'"]');await choice.focus();await choice.press('Enter');const info=editor.locator('[data-board-pin-info="'+id+'"]');await expect(info).toContainText('không phải GPIO');await expect(info).toContainText('không tự nối hai tiếp điểm J5');await choice.press('Escape')}
 const copper=editor.locator('[data-j5-copper="aux-j5-1"]');await copper.scrollIntoViewIfNeeded();const point=await copper.evaluate(path=>{const box=path.getBBox(),p=new DOMPoint(box.x+box.width*.9,box.y+box.height/2).matrixTransform(path.getScreenCTM());return{x:p.x,y:p.y}});await page.mouse.click(point.x,point.y);await expect(editor.locator('[data-board-pin-info]')).toHaveAttribute('data-board-pin-info','aux-j5-1');await page.keyboard.press('Escape');
 expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw);await bench.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click();const view=bench.getByRole('region',{name:'Lắp mạch 3D',exact:true});await view.locator('.freestyle-pin-list summary').click();for(const id of ['aux-j5-1','aux-j5-2']){await view.locator('button[data-pin-key="board:'+id+'"]').click();await expect(view).toContainText('không phải GPIO');await expect(view).toContainText('không tự nối hai tiếp điểm J5')}expect(await page.evaluate(()=>localStorage.getItem('machmo-freestyle-v1'))).toBe(raw)
})
