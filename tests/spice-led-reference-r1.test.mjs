import assert from 'node:assert/strict'
import {readFileSync, existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {before,after,test} from 'node:test'
import {createServer} from 'vite'
let server, inspect
before(async()=>{server=await createServer({configFile:'vite.config.ts',envDir:false,logLevel:'silent',server:{middlewareMode:true,hmr:false}});inspect=(await server.ssrLoadModule('/src/simulation/spiceNetlist.ts')).inspectSpiceNetlist})
after(async()=>{await server?.close()})
const net=(value,family='D')=>`TNOM validation\nV1 A 0 DC 1\nD1 A 0 TEST\n.model TEST ${family}(IS=1e-14 N=2 TNOM=${value})\n.op\n.end`
test('diode TNOM accepts only bounded finite ordinary Celsius decimals',()=>{
 for(const value of ['-40','+25','25','25.0','125'])assert.deepEqual(inspect(net(value)).errors,[],value)
})
test('diode TNOM rejects overflow, nondecimal syntax, duplicate and out-of-range values',()=>{
 for(const value of ['-40.01','125.01','-273.15','-300','1e999','2.5e1','25k','25C','NaN','Infinity','25 TNOM=26'])assert.ok(inspect(net(value)).errors.length,value)
 assert.ok(inspect(net('25','NPN')).errors.length,'TNOM remains diode-only')
})
test('existing diode syntax and file/control/options rejection stay intact',()=>{
 assert.deepEqual(inspect(net('25').replace(' TNOM=25','')).errors,[])
 for(const line of ['.options tnom=25','.include file.lib','.control','shell anything'])assert.ok(inspect(net('25').replace('.op',line+'\n.op')).errors.length,line)
})
test('new educational reference exactly implements approved model and provenance, separate from legacy',async()=>{
 const proposalPath='docs/software/2026-12-01-spice-led-reference-r1-proposal.json'
 const bytes=readFileSync(proposalPath),proposal=JSON.parse(bytes)
 assert.equal(createHash('sha256').update(bytes).digest('hex'),'b645961ca255e548c1e385519fad858af2510568df62bf9882438226973332c5')
 assert.ok(existsSync('src/simulation/spiceLedReferenceR1.ts'),'new educational reference module must exist')
 const {spiceLedReferenceR1:example}=await server.ssrLoadModule('/src/simulation/spiceLedReferenceR1.ts')
 assert.equal(example.id,proposal.newExample.id)
 assert.equal(example.netlist,proposal.newExample.netlistLines.join('\n'))
 assert.equal(example.sourceUrl,proposal.sourceEvidence[0].url)
 for(const text of ['25 °C','1,9 V','10 mA','WP7113ID','N','RS','IS','không phải model hãng'])assert.ok(example.description.includes(text),text)
 assert.deepEqual(inspect(example.netlist).errors,[])
 // JS template literals normalize source CRLF to LF at runtime.
 const page=readFileSync('src/pages/SpiceWorkbenchPage.tsx','utf8').replace(/\r\n/g,'\n')
 assert.ok(page.includes('spiceLedReferenceR1,'),'new option wired to actual page')
 assert.ok(page.includes('V1 VIN 0 DC 5\nR1 VIN ANODE 330\nD1 ANODE 0 DLED\n.model DLED D(IS=1e-14 N=2)\n.op\n.end'),'legacy diode netlist preserved byte-for-byte')
})
test('Uno A1 electrical model is unchanged by the new example',()=>{
 assert.equal(createHash('sha256').update(readFileSync('src/simulation/unoA1Spice.ts')).digest('hex'),'ada1a0ed8ca849ce44c76d090703408b37051653db70c422d16c2f10943d72f5')
})
