import fs from 'node:fs'
import { test, expect } from '@playwright/test'

test('Pico source-body load failure preserves exact CAD pad lookup without approximate C1/C2 markers',async({page})=>{
 await page.route('**/models/raspberry-pi-pico.glb*',route=>route.fulfill({status:503,body:'unavailable'}))
 await page.goto('/boards?board=raspberry-pi-pico&view=top')
 const top=page.getByRole('region',{name:'Mặt board 2D'}),parts=top.getByRole('combobox',{name:'Linh kiện trên board',exact:true})
 await expect(parts).toBeVisible({timeout:20000});await parts.selectOption('C1')
 await expect(top.getByRole('note')).toContainText('Không tải được thân nguồn C1/C2')
 await expect(top.getByRole('table',{name:'Pad và net CAD'})).toContainText('VSYS')
 await expect(top.locator('[data-board-part-ref="C1"]')).toHaveCount(0)
 await expect(top.locator('[data-board-part-ref="C2"]')).toHaveCount(0)
})

for(const width of [375,1440])for(const [id,moduleRef,graphics]of [
 ['adafruit-feather-esp32-s3-5323','cad-u1',['cad-u-14','cad-u-15']],
 ['adafruit-feather-esp32-s3-tft-5483','cad-u6',['cad-u-54','cad-u-7','cad-u-9']],
])test(`Feather source lookup copy and drawing-only records ${id} at${width}`,async({page},info)=>{
 await page.setViewportSize({width,height:950});await page.goto(`/boards?board=${id}&view=top`)
 const top=page.getByRole('region',{name:'Mặt board 2D'}),parts=top.getByRole('combobox',{name:'Linh kiện trên board',exact:true}),details=top.locator('.top-board-inspector')
 await expect(parts).toBeVisible({timeout:25000});await parts.selectOption(moduleRef)
 await expect(details).toContainText('Module');await expect(details).toContainText('Pad và net CAD');await expect(details).toContainText('GND')
 await parts.selectOption('cad-conn1');await expect(details.getByRole('heading',{name:/CONN1/}).first()).toBeVisible();await expect(details).toContainText('Pad và net CAD');await expect(details).toContainText('SDA')
 for(const id of graphics){await parts.selectOption(id);await expect(details).toContainText('silkscreen');await expect(details).toContainText('không phải linh kiện điện tử');await expect(top.locator(`[data-board-feature-id="${id}"]`)).toHaveCount(0)}
 expect(await page.locator('body').evaluate(body=>body.scrollWidth>innerWidth+1)).toBe(false)
 await details.screenshot({path:info.outputPath('feather-drawing-lookup.png')})
})

test('board without detailed pad dataset exposes exact CAD features by hover, keyboard and touch selection', async ({ page }) => {
  await page.goto('/boards?board=adafruit-qtpy-esp32-c3-5405&view=top')
  const inspector = page.getByRole('region', { name: 'Mặt board 2D' })
  const capacitor = inspector.locator('[data-board-feature-id="cad-c8"]')
  await expect(capacitor).toBeVisible({ timeout: 15000 })
  await capacitor.hover()
  await expect(inspector.locator('.top-board-inspector')).toContainText('C8 · 22uF')
  await expect(inspector.locator('.top-board-inspector')).toContainText('Tụ điện')
  await capacitor.focus()
  await page.keyboard.press('Enter')
  await expect(inspector.getByRole('combobox', { name: 'Linh kiện trên board', exact: true })).toHaveValue('cad-c8')
  await page.mouse.move(0, 0)
  await expect(inspector.locator('.top-board-inspector')).toContainText('C8 · 22uF')
})

test('footprints lacking mesh stay available in text list without invented hit markers', async ({ page }) => {
  await page.goto('/boards?board=adafruit-feather-esp32-s3-tft-5483&view=top')
  const inspector = page.getByRole('region', { name: 'Mặt board 2D' })
  const features = inspector.getByRole('combobox', { name: 'Linh kiện trên board', exact: true })
  await expect(features).toBeVisible({ timeout: 15000 })
  await features.selectOption('cad-jp1')
  await expect(features.locator('option[value="cad-jp1"]')).toContainText('chỉ danh sách')
  await expect(inspector.locator('[data-board-feature-id="cad-jp1"]')).toHaveCount(0)
  await expect(inspector.locator('.top-board-inspector')).toContainText('JP1')
})

test('reusing the inspector hides previous board data immediately and retains the detailed dataset path', async ({ page }) => {
  await page.goto('/boards?board=arduino-uno-r3&view=top')
  await expect(page.getByRole('combobox', { name: 'Linh kiện trên board', exact: true })).toBeVisible({ timeout: 15000 })
  // Reuse the component, as the bench does when its stable partId remains "board".
  // Catalog navigation remounts by board ID and would otherwise hide this regression.
  await page.evaluate(async () => {
    // The internal server intentionally uses a separate cache and disables env
    // loading. Reuse the app's actual React instances, never a second optimized
    // renderer from a hard-coded node_modules/.vite directory.
    const entry = await fetch('/src/main.tsx').then(response => response.text())
    const imports = [...entry.matchAll(/from ["']([^"']+)["']/g)].map(match => match[1])
    const reactUrl = imports.find(url => /\/react\.js\?/.test(url))
    const clientUrl = imports.find(url => /\/react-dom_client\.js\?/.test(url))
    if (!reactUrl || !clientUrl) throw new Error('Actual local React dependency URLs were not found')
    const [{ default: React }, { default: ReactDOMClient }, { default: ReactDOM }, { default: Inspector }, { getBoardTopView }, { getBoardHeaderPins }] = await Promise.all([
      import(reactUrl), import(clientUrl), import(clientUrl.replace('/react-dom_client.js','/react-dom.js')),
      import('/src/components/board/BoardTopInspector.tsx'), import('/src/lib/boardTopView.ts'), import('/src/lib/boardCatalogModels.ts'),
    ])
    const host = document.createElement('div')
    host.dataset.testid = 'reused-board-inspector'
    Object.assign(host.style, { position: 'fixed', inset: '0', overflow: 'auto', zIndex: '99999', background: '#fff' })
    document.body.append(host)
    const root = ReactDOMClient.createRoot(host)
    let props
    const render = () => ReactDOM.flushSync(() => root.render(React.createElement(Inspector, props)))
    window.renderInspectionBoard = async id => {
      props = { top: getBoardTopView(id), pins: await getBoardHeaderPins(id), selectedPinId: '', featureRef: '',
        onSelectPin: pin => { props.selectedPinId = pin; props.featureRef = ''; render() },
        onSelectComponent: ref => { props.featureRef = ref; props.selectedPinId = ''; render() } }
      render()
      return host.querySelectorAll('[data-board-part-ref]').length
    }
    await window.renderInspectionBoard('arduino-uno-r3')
  })
  const host = page.getByTestId('reused-board-inspector')
  const parts = host.getByRole('combobox', { name: 'Linh kiện trên board', exact: true })
  await expect(host.locator('[data-board-part-ref="C1"]')).toBeVisible()
  await parts.selectOption('C1')
  await expect(host.locator('.top-board-inspector')).toContainText('Pad và net CAD')
  const oldMarkersAfterSwitch = await page.evaluate(() => window.renderInspectionBoard('adafruit-qtpy-esp32-c3-5405'))
  expect(oldMarkersAfterSwitch).toBe(0)
  await expect(host.locator('[data-board-feature-id="cad-c8"]')).toBeVisible({ timeout: 15000 })
  await expect(host.locator('[data-board-part-ref]')).toHaveCount(0)
  await parts.selectOption('cad-c8')
  await expect(host.locator('.top-board-inspector')).toContainText('C8 · 22uF')
  // The Pico footprint branch loads a separate descriptive source record. It
  // must be cleared just as promptly when the stable inspector is reused.
  await page.evaluate(() => window.renderInspectionBoard('raspberry-pi-pico'))
  await expect(host.locator('[data-board-part-ref="D1"]')).toBeVisible()
  await parts.selectOption('D1')
  await expect(host.locator('[data-source-role-info]')).toContainText('MBR120VLSFT1G')
  await page.evaluate(() => window.renderInspectionBoard('adafruit-qtpy-esp32-c3-5405'))
  await expect(host.locator('[data-source-role-info]')).toHaveCount(0)
  await expect(host.locator('[data-board-feature-id="cad-c8"]')).toBeVisible()
  await parts.selectOption('cad-c8')
  await expect(host.locator('.top-board-inspector')).not.toContainText('MBR120VLSFT1G')
})

test.describe('touch inspection', () => {
test.use({ hasTouch: true })
test('mobile feature selection works by tap and preserves header inspection', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/boards?board=adafruit-qtpy-esp32-c3-5405&view=top')
  const inspector = page.getByRole('region', { name: 'Mặt board 2D' })
  // The chip sits on the underside of this board.
  await inspector.getByRole('button', { name: 'Mặt sau', exact: true }).tap({ timeout: 15000 })
  await expect(inspector.locator('[data-board-feature-id="cad-u2"]')).toBeVisible({ timeout: 15000 })
  const target = await inspector.locator('[data-board-feature-id="cad-u2"] rect').boundingBox()
  await page.touchscreen.tap(target.x + target.width / 2, target.y + target.height / 2)
  const nearby = inspector.getByRole('group', { name: 'Nhóm linh kiện gần điểm chạm', exact: true })
  if (await nearby.isVisible()) await nearby.getByRole('button', { name: 'Vi điều khiển ESP32-C3FH4 · U2', exact: true }).tap()
  await expect(inspector.locator('.top-board-inspector')).toContainText('ESP32-C3FH4')
  const headers = inspector.getByRole('combobox', { name: 'Chân header', exact: true })
  await headers.selectOption({ index: 1 })
  await expect(inspector.locator('.top-board-inspector')).toContainText('Chức năng phụ')
  expect(await page.locator('body').evaluate(body => body.scrollWidth > window.innerWidth + 1)).toBe(false)
})
})


test('opaque PCB blocks the actual ESP32 C1 mesh from the opposite face',async({page},info)=>{
 test.setTimeout(90000);await page.setViewportSize({width:1440,height:1000});await page.context().route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await page.goto('/boards?board=esp32-devkit&view=top')
 await page.evaluate(async()=>{const text=await fetch('/src/components/board/BoardViewer.tsx').then(r=>r.text()),url=[...text.matchAll(/import\(["']([^"']+)["']\)/g)].map(m=>m[1]).find(u=>/\/BoardScene\.ts(?:\?|$)/.test(u));const {BoardScene}=await import(url),create=BoardScene.create;BoardScene.create=function(...args){const s=create.apply(this,args);window.__occlusionScene=s;return s}})
 await page.evaluate(()=>{history.pushState({},'','/boards?board=esp32-devkit&view=3d&feature=esp32-r19-source-c1');dispatchEvent(new PopStateEvent('popstate'))});const host=page.locator('.board-cad-interactive'),canvas=host.locator('canvas');await expect(canvas).toBeVisible();await canvas.scrollIntoViewIfNeeded();await expect.poll(()=>page.evaluate(()=>Boolean(window.__occlusionScene?.batches?.length))).toBe(true);await host.getByRole('button',{name:'Tập trung vào linh kiện đang chọn',exact:true}).click();await canvas.scrollIntoViewIfNeeded()
 const sample=()=>page.evaluate(()=>{const s=window.__occlusionScene,r=s.canvas.getBoundingClientRect();return{picked:s.pick(r.x+r.width/2,r.y+r.height/2),target:s.target,elevation:s.elevation,distance:s.distance}})
 const top=await sample();await host.getByRole('button',{name:'Lật sang mặt đối diện',exact:true}).click();await canvas.scrollIntoViewIfNeeded();const bottom=await sample();fs.writeFileSync(info.outputPath('real-camera-occlusion.json'),JSON.stringify({top,bottom},null,2));await canvas.screenshot({path:info.outputPath('opposite-face.png')});expect(top.picked).toBe('esp32-r19-source-c1');expect(bottom.picked).not.toBe('esp32-r19-source-c1')
})

test('catalog clears stale hover on opaque canvas surface while preserving pointer access to disclosure',async({page},info)=>{
 test.setTimeout(90000);await page.setViewportSize({width:1440,height:1000});await page.context().route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await page.goto('/boards?board=esp32-devkit&view=top')
 await page.evaluate(async()=>{const text=await fetch('/src/components/board/BoardViewer.tsx').then(r=>r.text()),url=[...text.matchAll(/import\(["']([^"']+)["']\)/g)].map(m=>m[1]).find(u=>/\/BoardScene\.ts(?:\?|$)/.test(u));const {BoardScene}=await import(url),create=BoardScene.create;BoardScene.create=function(...args){const s=create.apply(this,args);window.__hoverScene=s;return s}})
 await page.evaluate(()=>{history.pushState({},'','/boards?board=esp32-devkit&view=3d&feature=esp32-r19-source-c1');dispatchEvent(new PopStateEvent('popstate'))});const host=page.locator('.board-cad-interactive'),canvas=host.locator('canvas');await expect(canvas).toBeVisible();await canvas.scrollIntoViewIfNeeded();await expect.poll(()=>page.evaluate(()=>Boolean(window.__hoverScene?.batches?.length))).toBe(true);await host.getByRole('button',{name:'Tập trung vào linh kiện đang chọn',exact:true}).click()
 await page.evaluate(()=>{history.pushState({},'','/boards?board=esp32-devkit&view=3d&feature=wroom-module');dispatchEvent(new PopStateEvent('popstate'))});await expect.poll(()=>page.evaluate(()=>window.__hoverScene?.selectedFeatureId)).toBe('wroom-module');await canvas.scrollIntoViewIfNeeded()
 const center=()=>canvas.evaluate(el=>{const r=el.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})
 let p=await center();await page.mouse.move(p.x,p.y);const d=host.locator('[data-cad-pad-lookup-r19]');await expect(d).toHaveAttribute('data-reference','C1');await d.locator('summary').click();await expect(d).toHaveAttribute('data-reference','C1');await expect(d).toHaveAttribute('open','')
 await host.getByRole('button',{name:'Lật sang mặt đối diện',exact:true}).click();await canvas.scrollIntoViewIfNeeded();p=await center();expect(await page.evaluate(p=>window.__hoverScene.pick(p.x,p.y),p)).toBeNull();await page.mouse.move(p.x,p.y)
 fs.writeFileSync(info.outputPath('hover-state.json'),JSON.stringify(await host.evaluate(el=>({query:location.search,eyebrow:el.querySelector('.board-cad-details>.eyebrow')?.textContent,reference:el.querySelector('[data-cad-pad-lookup-r19]')?.getAttribute('data-reference')})),null,2));await expect(host.locator('.board-cad-details>.eyebrow')).toHaveText('LINH KIỆN ĐANG CHỌN');await expect(d).toHaveAttribute('data-reference','U1');await expect(d).not.toHaveAttribute('open','')
})
