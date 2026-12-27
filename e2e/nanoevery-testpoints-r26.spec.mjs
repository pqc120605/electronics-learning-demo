import {expect,test} from '@playwright/test'

const key='machmo-freestyle-v1'
const patch=url=>url.pathname==='/models/nanoevery-testpoints-r26.glb'
test.use({serviceWorkers:'block'})
const original=JSON.stringify({
  version:1,boardId:'arduino-nano-every',code:'void setup() {}',language:'cpp',
  pinMap:{ledOut:8,input:2},
  doc:{schema:2,lessonId:'freestyle',breadboards:[],wires:[],
    parts:[{id:'board',type:'board',mount:{kind:'bench',lane:'left',order:0}}],
    expect:{partCount:1,wireCount:0,netCount:0}},
  updatedAt:'1970-01-01T00:00:00.000Z',
},null,2)

test.beforeEach(async({page})=>{
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort())
  await page.addInitScript(()=>localStorage.setItem('mm-tour-seen',JSON.stringify({freestyle:1})))
})

for(const width of [375,1440])test(`R26 underside selection, wire identity and reload at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900})
  await page.goto('/build/freestyle?board=arduino-nano-every')
  const bench=page.locator('.freestyle-bench')
  const pads=bench.locator('[data-nanoevery-r26-pad]')
  const state=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key)
  await expect(bench.locator('[data-nanoevery-r26-geometry]')).toHaveAttribute('data-nanoevery-r26-geometry','ready')
  await expect(pads).toHaveCount(0)
  await bench.getByRole('button',{name:'Mặt dưới Nano Every',exact:true}).click()
  await expect(pads).toHaveCount(8)
  const plus=pads.filter({has:page.locator('title',{hasText:'USB_P'})})
  const positions=await plus.evaluate(el=>{
    const board=el.ownerSVGElement.querySelector('[data-board-art="arduino-nano-every"]')
    const rect=board.querySelector('rect')
    const j2=el.ownerSVGElement.querySelector('[data-nanoevery-r26-pad="aux-j2-4"]')
    const center=Number(rect.getAttribute('x'))+Number(rect.getAttribute('width'))/2
    return {plus:Number(el.getAttribute('cx')),j2:Number(j2.getAttribute('cx')),center}
  })
  // D+ is left of centre in source coordinates, while J2.4 is right.
  expect(positions.plus).toBeGreaterThan(positions.center)
  expect(positions.j2).toBeLessThan(positions.center)
  await plus.press('Enter')
  await expect(plus).toHaveAttribute('aria-pressed','true')
  await bench.locator('[data-nanoevery-r26-pad="aux-usb-d-minus"]').click()
  await expect.poll(async()=>(await state())?.doc.wires.length).toBe(1)
  const saved=await state()
  const ends=[saved.doc.wires[0].from,saved.doc.wires[0].to]
  expect(ends.map(end=>[end.partId,end.pinId])).toEqual([['board','aux-usb-d-plus'],['board','aux-usb-d-minus']])
  await expect(bench.locator('#freestyle-run-help')).toContainText('USB Nano Every')
  await expect(bench.getByRole('button',{name:'▶ Chạy',exact:true})).toBeDisabled()
  await bench.press('Control+z')
  await expect.poll(async()=>(await state())?.doc.wires.length).toBe(0)
  await bench.press('Control+Shift+z')
  await expect.poll(async()=>(await state())?.doc.wires[0]).toEqual(saved.doc.wires[0])

  await bench.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click()
  const three=bench.getByRole('region',{name:'Lắp mạch 3D',exact:true})
  await three.getByRole('button', { name: 'Nhìn từ trên', exact: true }).click()
  const undersideNote = three.getByRole('note').filter({ hasText: 'Đang nhìn từ dưới' })
  await expect(undersideNote).toHaveCount(0)
  await three.getByText(/^Chọn chân trong 3D/).click()
  const j2=three.locator('button[data-pin-key="board:aux-j2-4"]')
  await j2.evaluate(button => button.addEventListener('click', () => { button.dataset.testClicked = 'true' }, { once: true }))
  await j2.click()
  await expect(j2).toHaveAttribute('data-test-clicked', 'true')
  await expect(undersideNote).toBeVisible()
  await expect(three.locator('.freestyle-assembly-pin')).toHaveAttribute('data-pin-key','board:aux-j2-4')
  await expect(three.getByRole('status').filter({hasText:'UPDI'})).toContainText('Giữ nguyên gán tín hiệu J2')
  await page.reload()
  await page.goto('/build/freestyle?resume=1')
  // On a phone the notes sit in the board pocket, away from the circuit.
  if(width===375)await bench.getByRole('tab',{name:'Chọn board'}).click()
  await bench.getByText('Chi tiết tiếp điểm board',{exact:true}).click()
  await expect(bench.getByRole('heading',{name:'Nano Every R26 · 38 chân',exact:true})).toBeVisible()
  await expect.poll(async()=>(await state()).doc.wires[0]).toEqual(saved.doc.wires[0])
})

test('R26 keeps the exact old draft until explicit adoption',async({page})=>{
  await page.addInitScript(({key,original})=>{if(!localStorage.getItem(key))localStorage.setItem(key,original)},{key,original})
  await page.goto('/build/freestyle?resume=1')
  const review=page.getByRole('region',{name:'Tiếp điểm Nano Every R26'})
  const raw=()=>page.evaluate(key=>localStorage.getItem(key),key)
  const notes=page.locator('.bench-board-notes')
  await notes.locator(':scope > summary').click()
  await expect(review.getByRole('heading')).toHaveText('Nano Every · bộ chân cũ')
  await review.getByRole('button',{name:'Tạo bản sao Nano Every R26'}).click()
  await expect(review.getByRole('heading')).toHaveText('Rà soát bản sao Nano Every R26')
  expect(await raw()).toBe(original)
  await expect(review.getByRole('button',{name:'Chấp nhận và lưu Nano Every R26'})).toBeDisabled()
  await review.getByRole('button',{name:'Hủy bản sao Nano Every R26'}).click()
  expect(await raw()).toBe(original)
  // Nothing needs action any more, so the notes fold up again.
  await expect(notes).not.toHaveAttribute('open','')
  await notes.locator(':scope > summary').click()
  await review.getByRole('button',{name:'Tạo bản sao Nano Every R26'}).click()
  await review.getByRole('checkbox').check()
  await review.getByRole('button',{name:'Chấp nhận và lưu Nano Every R26'}).click()
  await expect(notes).not.toHaveAttribute('open','')
  await notes.locator(':scope > summary').click()
  await expect(review.getByRole('heading')).toHaveText('Nano Every R26 · 38 chân')
  expect(JSON.parse(await raw()).nanoEveryR26Upgrade.originalRaw).toBe(original)
  expect(await page.evaluate(key=>Object.keys(localStorage).filter(k=>k.startsWith(key+':previous:')).map(k=>localStorage.getItem(k)),key)).toContain(original)
})

test('missing R26 geometry leaves source board visible and refuses new pad wiring',async({page})=>{
  let missing=true
  await page.route(patch,route=>missing?route.fulfill({status:404}):route.continue())
  await page.goto('/build/freestyle?board=arduino-nano-every')
  const bench=page.locator('.freestyle-bench')
  await expect(bench.locator('[data-nanoevery-r26-geometry]')).toHaveAttribute('data-nanoevery-r26-geometry','unavailable')
  await bench.getByRole('button',{name:'Mặt dưới Nano Every',exact:true}).click()
  await expect(bench.locator('[data-nanoevery-r26-pad]')).toHaveCount(0)
  await bench.getByText('Nối bằng danh sách chân',{exact:true}).click()
  await bench.locator('[data-breadboard-control-endpoint="board:aux-usb-d-plus"]').click()
  await expect(bench).toContainText('Pad mặt dưới chưa tiếp cận được')
  missing=false
  await bench.getByRole('button',{name:'Thử tải lại pad Nano Every'}).click()
  await expect(bench.locator('[data-nanoevery-r26-pad]')).toHaveCount(8)
})

test('stalled overlay expires and retries against the same current board',async({page})=>{
  await page.clock.install()
  let markFirst,releaseFirst,requests=0
  const firstRequest=new Promise(resolve=>{markFirst=resolve})
  const holdFirst=new Promise(resolve=>{releaseFirst=resolve})
  await page.route(patch,async route=>{
    if(++requests===1){
      markFirst()
      await holdFirst
      await route.fulfill({status:404}).catch(()=>{})
      return
    }
    await route.continue()
  })
  try{
    await page.goto('/build/freestyle?board=arduino-nano-every')
    await firstRequest
    const bench=page.locator('.freestyle-bench'),status=bench.locator('[data-nanoevery-r26-geometry]')
    await expect(status).toHaveAttribute('data-nanoevery-r26-geometry','loading')
    await page.clock.fastForward(31_000)
    await expect(status).toHaveAttribute('data-nanoevery-r26-geometry','unavailable')
    await bench.getByRole('button',{name:'Thử tải lại pad Nano Every'}).click()
    await expect(status).toHaveAttribute('data-nanoevery-r26-geometry','ready')
    releaseFirst()
    await bench.getByRole('button',{name:'Mặt dưới Nano Every',exact:true}).click()
    await expect(bench.locator('[data-nanoevery-r26-pad]')).toHaveCount(8)
    expect(requests).toBe(2)
  }finally{releaseFirst()}
})

test('catalog selects exact copper in 2D and 3D with the same pin identity',async({page})=>{
  await page.goto('/boards?board=arduino-nano-every&view=top')
  const inspector=page.getByRole('region',{name:'Mặt board 2D'})
  await expect(inspector.locator('[data-nanoevery-catalog-pad]')).toHaveCount(0)
  await inspector.getByRole('button',{name:'Mặt sau',exact:true}).click()
  await expect(inspector.locator('[data-nanoevery-catalog-pad]')).toHaveCount(8)
  await inspector.locator('[data-nanoevery-catalog-pad="aux-usb-d-plus"]').click()
  await expect(inspector.locator('[data-board-pad="aux-usb-d-plus"]')).toHaveAttribute('data-active','true')
  await page.getByRole('button',{name:'PCB 3D',exact:true}).click()
  const stage=page.locator('.board-viewer-stage')
  await stage.scrollIntoViewIfNeeded()
  const marker=stage.locator('.board-pin-target-marker')
  await expect(marker).toBeVisible()
  const point=await marker.evaluate(el=>({x:parseFloat(el.style.left),y:parseFloat(el.style.top)}))
  await stage.locator('canvas').click({position:point})
  await expect(page.locator('.board-selected-pin')).toContainText('USB_P')
})

test('3D creates a wire at a visible pad, while breadboard seating hides underside pad targets',async({page})=>{
  await page.goto('/build/freestyle?board=arduino-nano-every')
  const bench=page.locator('.freestyle-bench')
  await bench.getByRole('tab',{name:/Thêm linh kiện/}).click()
  await bench.getByLabel('Mẫu breadboard').selectOption('adafruit-239-r2c-1')
  await bench.getByRole('button',{name:'Cắm lên breadboard',exact:true}).click()
  await bench.getByRole('button',{name:'Xác nhận cắm Arduino Nano Every',exact:true}).click()
  await bench.getByRole('button',{name:'Mặt dưới Nano Every',exact:true}).click()
  await expect(bench.locator('[data-nanoevery-r26-pad]')).toHaveCount(0)
  await expect(bench).toContainText('Breadboard che các pad mặt dưới')
  await bench.getByRole('button',{name:'Lắp mạch 3D',exact:true}).click()
  const three=bench.getByRole('region',{name:'Lắp mạch 3D',exact:true})
  await three.locator('.freestyle-pin-list summary').click()
  const lookup=id=>three.locator('button[data-pin-key="board:'+id+'"]')
  await lookup('aux-usb-d-plus').click()
  await expect(three.locator('.freestyle-assembly-pin[data-pin-key="board:aux-usb-d-plus"]')).toHaveCount(0)
  await bench.getByRole('tab',{name:/Thêm linh kiện/}).click()
  await bench.getByRole('button',{name:'Tháo Arduino Nano Every khỏi breadboard',exact:true}).click()
  await expect(bench.getByRole('button',{name:'Cắm lên breadboard',exact:true})).toBeVisible()
  await expect(lookup('aux-usb-d-plus')).toHaveAttribute('aria-pressed','false')
  await lookup('aux-usb-d-plus').click()
  await expect(three.locator('.freestyle-assembly-pin[data-pin-key="board:aux-usb-d-plus"]')).toBeVisible()
  const marker=three.locator('.freestyle-assembly-pin[data-pin-key="board:aux-usb-d-plus"]')
  const point=await marker.evaluate(el=>({x:parseFloat(el.style.left),y:parseFloat(el.style.top)}))
  await three.locator('canvas').click({position:point})
  await expect(lookup('aux-usb-d-plus')).toHaveAttribute('aria-pressed','true')
  await three.getByRole('button',{name:/^Nối dây tại/}).click()
  await lookup('aux-usb-d-minus').click()
  await expect(three.locator('.freestyle-assembly-pin[data-pin-key="board:aux-usb-d-minus"]')).toBeVisible()
  await three.getByRole('button',{name:/^Nối dây tại/}).click()
  const state=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key)
  await expect.poll(async()=>(await state())?.doc.wires[0]?.from?.pinId).toBe('aux-usb-d-plus')
  expect((await state()).doc.wires[0].to.pinId).toBe('aux-usb-d-minus')
})

test('2D drag keeps the start on the mirrored copper and saves the actual endpoints',async({page})=>{
  await page.goto('/build/freestyle?board=arduino-nano-every')
  const bench=page.locator('.freestyle-bench')
  await bench.getByRole('button',{name:'Mặt dưới Nano Every',exact:true}).click()
  const start=bench.locator('[data-nanoevery-r26-pad="aux-usb-d-plus"]')
  const end=bench.locator('[data-nanoevery-r26-pad="aux-usb-d-minus"]')
  await start.scrollIntoViewIfNeeded()
  const a=await start.boundingBox(),b=await end.boundingBox()
  await page.mouse.move(a.x+a.width/2,a.y+a.height/2)
  await expect(bench.locator('[data-board-pin-info]')).toContainText('USB_P')
  await page.mouse.down()
  try{
    await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:8})
  }finally{
    await page.mouse.up()
  }
  const state=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key)
  await expect.poll(async()=>(await state())?.doc.wires[0]?.from.pinId).toBe('aux-usb-d-plus')
  expect((await state()).doc.wires[0].to.pinId).toBe('aux-usb-d-minus')
})

test.describe('R26 touch',()=>{
  test.use({hasTouch:true,viewport:{width:375,height:812}})
  test('touch selects both passive USB pads and retains their IDs',async({page})=>{
    await page.goto('/build/freestyle?board=arduino-nano-every')
    const bench=page.locator('.freestyle-bench')
    await bench.getByRole('button',{name:'Mặt dưới Nano Every',exact:true}).tap()
    await bench.locator('[data-nanoevery-r26-pad="aux-usb-d-plus"]').tap()
    await bench.locator('[data-nanoevery-r26-pad="aux-usb-d-minus"]').tap()
    const state=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key)
    await expect.poll(async()=>(await state())?.doc.wires[0]?.from.pinId).toBe('aux-usb-d-plus')
    expect((await state()).doc.wires[0].to.pinId).toBe('aux-usb-d-minus')
  })
})
