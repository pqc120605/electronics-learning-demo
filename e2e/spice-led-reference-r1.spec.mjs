import {test,expect} from '@playwright/test'
import fs from 'node:fs'
const proposal=JSON.parse(fs.readFileSync(new URL('../docs/software/2026-12-01-spice-led-reference-r1-proposal.json',import.meta.url)))
const legacy='LED with series resistor · idealized model\nV1 VIN 0 DC 5\nR1 VIN ANODE 330\nD1 ANODE 0 DLED\n.model DLED D(IS=1e-14 N=2)\n.op\n.end'
const transientAmplifier = `* Discrete BJT educational amplifier; Gemini v3 large-signal fixture
Vcc vcc 0 DC 5
Vin in 0 SIN(1.0 0.5 1k)
R1 fb 0 10k
R2 out fb 20k
Itail vcc ve DC 0.4m
Q1 vc1 in ve PNP_STD
Q2 vc2 fb ve PNP_STD
Q3 vc2 vc2 0 NPN_STD
Q4 vc1 vc2 0 NPN_STD
Q5 vvas vc1 0 NPN_STD
Rvas vcc vvas 2.2k
Cc vvas vc1 100p
Q6 vcc vvas b7 NPN_STD
Q7 vcc b7 out NPN_STD
Rpd out 0 2.2k
.model NPN_STD NPN(IS=1e-14 BF=200 VAF=100)
.model PNP_STD PNP(IS=1e-14 BF=200 VAF=100)
.tran 10u 3m
.end`
async function observeWorkers(page){
 await page.addInitScript(()=>{
  window.__spiceObserved=[]
  const original=Worker.prototype.postMessage,observed=new WeakSet()
  Worker.prototype.postMessage=function(data,...args){
   if(data?.type==='run'&&!observed.has(this)){
    observed.add(this)
    this.addEventListener('message',event=>{if(event.data?.type==='result'||event.data?.type==='error')window.__spiceObserved.push(event.data)})
   }
   return original.call(this,data,...args)
  }
 })
}
async function solve(page,netlist){
 const netlistTab=page.getByRole('button',{name:'Netlist & bài đo',exact:true})
 if(await netlistTab.isVisible())await netlistTab.click()
 await page.getByRole('textbox',{name:'Netlist SPICE',exact:true}).fill(netlist)
 const count=await page.evaluate(()=>window.__spiceObserved.length)
 await page.getByRole('button',{name:'Chạy SPICE',exact:true}).click()
 await expect.poll(()=>page.evaluate(()=>window.__spiceObserved.length),{timeout:35000}).toBe(count+1)
 const result=await page.evaluate(()=>window.__spiceObserved.at(-1))
 expect(result.type,JSON.stringify(result)).toBe('result')
 await expect(page.getByRole('heading',{name:'Mô phỏng hoàn tất',exact:true})).toBeVisible()
 return result
}
const value=(result,name)=>{const s=result.series.find(s=>s.name.toLowerCase()===name);expect(s,JSON.stringify(result.series)).toBeTruthy();return s.values[0]}
for (const width of [375, 1440]) test('transient current observation preserves the nonlinear amplifier in the actual worker at ' + width, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: 900 })
  await observeWorkers(page)
  await page.goto('/tools/spice')
  const result = await solve(page, transientAmplifier)
  const time = result.series.find(series => series.name === 'time').values
  const output = result.series.find(series => series.name === 'v(out)').values.filter((_, i) => time[i] >= 0.001 && time[i] <= 0.003)
  expect(result.numPoints).toBe(311)
  expect(Math.min(...output)).toBeCloseTo(1.479944295923483, 5)
  expect(Math.max(...output)).toBeCloseTo(3.807568068477488, 5)
  expect(result.series.some(series => series.name === 'i(r1)')).toBe(true)
  const cap = result.series.find(series => series.name === 'i(cc)').values
  expect(cap.some(value => value < 0) && cap.some(value => value > 0)).toBe(true)
  const names = result.series.map(series => series.name)
  expect(new Set(names).size).toBe(names.length)
  expect(names.some(name => /@|vmmp_|__mmp_/.test(name))).toBe(false)
  if (width === 375) await page.getByRole('button', { name: 'Netlist & bài đo', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Netlist SPICE', exact: true })).toHaveValue(transientAmplifier)
  if (width === 375) await page.getByRole('button', { name: 'Kết quả & con trỏ đo', exact: true }).click()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Tải CSV', exact: true }).click()
  const csv = fs.readFileSync(await (await downloadPromise).path(), 'utf8')
  expect(csv).toContain('i(cc)')
  expect(csv).toContain('v(out)')
  expect(csv).not.toMatch(/__mmp_|vmmp_|@cc/)
  await testInfo.attach('local-transient-worker', { body: Buffer.from(JSON.stringify(result)), contentType: 'application/json' })
})

for(const width of [375,1440])test(`new LED DC reference uses actual worker and preserves legacy/custom at ${width}`,async({page},testInfo)=>{
 test.setTimeout(150000)
 await page.setViewportSize({width,height:900})
 await observeWorkers(page)
 await page.goto('/tools/spice')
 const select=page.getByRole('combobox',{name:'Bắt đầu từ ví dụ'})
 const editor=page.getByRole('textbox',{name:'Netlist SPICE',exact:true})
 await expect(select).toHaveValue('rc')
 await select.selectOption('red-led-dc-r1')
 await expect(editor).toHaveValue(proposal.newExample.netlistLines.join('\n'))
 await page.getByText('Nguồn tham chiếu LED đỏ',{exact:true}).click()
 await expect(page.getByText(/không phải model hãng/).first()).toBeVisible()
 await expect(page.getByRole('link',{name:'Datasheet WP7113ID · Kingbright V.14A, trang 2'})).toHaveAttribute('href',proposal.sourceEvidence[0].url)
 const netlist=await editor.inputValue()
 const observations=[]
 const result=await solve(page,netlist)
 const vf=value(result,'v(anode)'),current=value(result,'i(d1)')
 expect(Math.abs(vf-1.8911418273968035)).toBeLessThan(.002)
 expect(Math.abs(current-.00942078234122181)).toBeLessThan(.00001)
 await expect(page.getByRole('region',{name:'Bảng mẫu kết quả mô phỏng'})).toContainText('1,8911')
 await testInfo.attach('led-dc-result',{body:await page.screenshot({fullPage:true}),contentType:'image/png'})
 observations.push({circuit:'5V/330ohm',vf,current})
 for(const point of proposal.acceptanceAfterApproval.actualLocalSolver.slice(0,3)){
  const input=`Educational red LED R1 calibration at25C\nI1 0 ANODE DC ${point.currentA}\nD1 ANODE 0 MM_RED_LED_R1\n${proposal.model.modelLine}\n.temp 25\n.op\n.end`
  const r=await solve(page,input),voltage=value(r,'v(anode)')
  expect(Math.abs(voltage-point.expectedForwardVoltageV)).toBeLessThan(point.absoluteToleranceV)
  observations.push({currentA:point.currentA,vf:voltage})
 }
 await select.selectOption('led')
 await expect(editor).toHaveValue(legacy)
 const old=await solve(page,legacy)
 expect(value(old,'v(anode)')).toBeGreaterThan(1.3)
 expect(value(old,'v(anode)')).toBeLessThan(1.6)
 const custom=legacy.replace('DC 5','DC 4.2')+'\n* user-owned text'
 // A phone shows the results after a run; go back to the editor first.
 if(width===375)await page.getByRole('button',{name:'Netlist & bài đo',exact:true}).click()
 await editor.fill(custom)
 await page.getByRole('combobox',{name:'Bắt đầu từ ví dụ'}).focus()
 await page.getByRole('heading',{name:'Thiết lập mạch',exact:true}).click()
 await expect(editor).toHaveValue(custom)
 await expect(select).toHaveValue('custom')
 // Editing intentionally clears obsolete results; rerun the custom circuit for CSV.
 const saved=await solve(page,custom)
 const downloadPromise=page.waitForEvent('download')
 await page.getByRole('button',{name:'Tải CSV',exact:true}).click()
 const download=await downloadPromise
 const downloadPath=await download.path(),csv=fs.readFileSync(downloadPath,'utf8')
 expect(csv).toContain('v(anode)')
 expect(csv).toContain(String(value(saved,'v(anode)')))
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)
 await testInfo.attach('actual-local-ngspice-values',{body:Buffer.from(JSON.stringify({width,observations,legacyVf:value(old,'v(anode)')},null,2)),contentType:'application/json'})
})
