import {test,expect} from '@playwright/test'
import fs from 'node:fs'
const proposal=JSON.parse(fs.readFileSync(new URL('../docs/software/2026-12-01-spice-led-reference-r1-proposal.json',import.meta.url)))
const legacy='LED with series resistor · idealized model\nV1 VIN 0 DC 5\nR1 VIN ANODE 330\nD1 ANODE 0 DLED\n.model DLED D(IS=1e-14 N=2)\n.op\n.end'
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
 await expect(page.locator('.spice-example-description').first()).toContainText('không phải model hãng')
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
