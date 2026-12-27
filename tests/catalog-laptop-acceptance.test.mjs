import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync, readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import ts from 'typescript'
const lookup=registerHooks({
 resolve(specifier,context,next){
  if(specifier.startsWith('.')&&context.parentURL?.startsWith('file:')){
   if(specifier.includes('?url'))return {url:new URL(specifier,context.parentURL).href,shortCircuit:true}
   const resolved=new URL(specifier+'.ts',context.parentURL)
   if(existsSync(resolved)) return {url:resolved.href,shortCircuit:true}
  }
  return next(specifier,context)
 },
 load(url,context,next){
  if(url.includes('?url'))return {format:'module',source:'export default '+JSON.stringify(url),shortCircuit:true}
  if(url.endsWith('.json')&&!url.includes('/node_modules/'))return {format:'module',source:'export default '+readFileSync(new URL(url),'utf8'),shortCircuit:true}
  if(url.endsWith('.ts')&&!url.includes('/node_modules/')){
   const source=ts.transpileModule(readFileSync(new URL(url),'utf8'),{fileName:new URL(url).pathname,
     compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2023,verbatimModuleSyntax:true}}).outputText
   return {format:'module',source,shortCircuit:true}
  }
  return next(url,context)
 }
});
const [hit,evidence,gallery,ex]=await Promise.all([
 import('../src/lib/diagramPinTargets.ts'),import('../src/lib/catalogEvidence.ts'),
 import('../src/data/partsGallery.ts'),import('../src/lib/exportSchematic.ts')
]);
lookup.deregister();
const pos=(key,x,y)=>({key,x,y})
function inside(points,x,y){
 const polygon=points.split(' ').map(pair=>pair.split(',').map(Number))
 let sign=0
 for(const [i,[a,b]] of polygon.entries()){
  const [c,d]=polygon[(i+1)%polygon.length], side=(c-a)*(y-b)-(d-b)*(x-a)
  if(Math.abs(side)<1e-7)continue
  if(sign&&sign!==Math.sign(side))return false
  sign=Math.sign(side)
 }
 return sign!==0
}
test('dense pins remain centred and independently selectable despite a larger pointer area',()=>{
 const a=pos('u1:a',0,0),b=pos('u1:b',4,0),nc=pos('u1:NC',-4,0)
 const hitAreas=hit.buildPinHitAreas([a,b],[nc],13)
 assert.equal(hitAreas.get(a.key).radius,13)
 assert.ok(inside(hitAreas.get(a.key).points,0,10),'target extends perpendicular to the row, not into the neighbour')
 assert.ok(inside(hitAreas.get(b.key).points,4,-10))
 for(const x of [-4,2,4])assert.equal(inside(hitAreas.get(a.key).points,x,0),false)
 assert.deepEqual(a,{key:'u1:a',x:0,y:0})
})
test('a nearby free breadboard hole is never swallowed by an enlarged pin target',()=>{
 const pin=pos('ntc1:1',0,0)
 const shapes=hit.buildPinHitAreas([pin],[pos('bb1:1a',0,10)],26)
 assert.ok(inside(shapes.get(pin.key).points,0,-12))
 assert.equal(inside(shapes.get(pin.key).points,0,10),false)
})
test('exactly coincident pins require explicit selection rather than guessing an electrical endpoint',()=>{
 const hitAreas=hit.buildPinHitAreas([pos('u1:a',2,3),pos('u2:b',2,3)],[],15)
 assert.deepEqual([...hitAreas.values()],[{radius:0},{radius:0}])
})
test('catalog exposes runnable examples and reports what the same schematic renderer draws',()=>{
 const byId=id=>gallery.partsGallery.find(item=>item.part.id===id)
 for (const id of ['dht11','dht22-bare','keypad-4x4','seven-segment-anode']) {
  assert.ok(byId(id).hasPractice,id);assert.ok(byId(id).hasUnoFirmware,id)
 }
 assert.ok(byId('rotary-encoder').hasPractice)
 assert.ok(byId('rotary-encoder').hasMotion)
 assert.equal(byId('rotary-encoder').canBuild,false)
 assert.equal(evidence.catalogEvidence(byId('electrolytic')).symbol,'capacitor') // drawn with a polarity mark since the symbol was added
 assert.equal(evidence.catalogEvidence(byId('potentiometer')).symbol,'potentiometer')
 assert.equal(evidence.catalogEvidence(byId('dht11')).symbol,'kit-module')
 assert.equal(gallery.partsGallery.length,147)
 assert.equal(gallery.partsGallery.filter(x=>x.canBuild).length,110)
})

test('schematic SVG and PNG raster source preserve full sheet independent of interactive camera',()=>{
 const liveAttrs=new Map([['data-sheet-view-box','0 0 1100 760'],['viewBox','400 500 260 180']])
 const properties={length:0}
 const makeElement=(attrs)=>({ownerDocument:{defaultView:{getComputedStyle:()=>properties}}, children:[], style:{},
   querySelector:()=>null,
   getAttribute:key=>attrs.get(key),
   setAttribute:(key,value)=>attrs.set(key,value),
   get outerHTML(){return '<svg '+[...attrs].map(([k,v])=>k+'="'+v+'"').join(' ')+'><path d="M0 0l8 0"/></svg>'},
   cloneNode:()=>makeElement(new Map(attrs))
 })
 const live=makeElement(liveAttrs),wrapper={querySelector:selector=>selector==='svg[data-sheet-view-box]'?live:null}
 for(const run of [ex.createSchematicSvg,ex.createSchematicRasterSvg]){
  const out=run(wrapper,2)
  assert.match(out,/viewBox="0 0 1100 760"/)
  assert.doesNotMatch(out,/viewBox="400 500 260 180"/)
  assert.match(out,/M0 0l8 0/)
  assert.doesNotMatch(out,/foreignObject/)
 }
 assert.equal(liveAttrs.get('viewBox'),'400 500 260 180')
})
