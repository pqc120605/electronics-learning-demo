import assert from 'node:assert/strict'
import {after,before,test} from 'node:test'
import {createServer} from 'vite'

let server,load,base,enrich
before(async()=>{
 server=await createServer({configFile:'vite.config.ts',envDir:false,logLevel:'silent',server:{middlewareMode:true}})
 load=(await server.ssrLoadModule('/src/lib/boardCatalogModels.ts')).loadBoardCatalogModel
 base=(await server.ssrLoadModule('/src/data/raspberryPiBoardModels.ts')).raspberryPiBoardModels
 enrich=(await server.ssrLoadModule('/src/lib/picoR3InspectionIdentity.ts')).withPicoR3InspectionIdentity
})
after(async()=>{await server?.close()})

// Reference, MPN: BOM R3 rows 8, 24, 26. Centers [x, y] in mm: RPI-PICO-R3a-PUBLIC.brd.
const parts=[
 ['component-pico-ref-microcontroller','U1','RP2040',[10.5,-25]],
 ['component-pico-ref-switch','SW1','TP-1221U-K9K5325',[7,-39]],
 ['component-pico-ref-led','D2','QSME-C194',[4.8,-46.2]],
]
// All fitted references of the R3 BOM; J0, J2, R4, R15 and TP1-TP6 are not fitted.
const range=(prefix,from,to)=>Array.from({length:to-from+1},(_,index)=>prefix+(from+index))
const fitted=[...range('C',1,18),'D1','D2','J1','L1','Q1',...range('R',1,14).filter(ref=>ref!=='R4'),'SW1','U1','U2','U3','X1']

test('RP2040, BOOTSEL and the user LED carry their BOM designator and part number',async()=>{
 const model=await load('raspberry-pi-pico')
 for(const [id,reference,mpn] of parts){
  const feature=model.features.find(f=>f.id===id)
  assert.equal(feature.designator,reference)
  assert.ok(feature.name.includes(reference)&&feature.name.includes(mpn),feature.name)
  assert.equal(feature.roleEvidence,'source-backed')
 }
})

test('every fitted reference of the Pico R3 BOM is selectable and no unfitted reference is claimed',async()=>{
 const model=await load('raspberry-pi-pico')
 const shown=new Set(model.features.flatMap(f=>f.designator?.split('/')??[]))
 assert.deepEqual([...shown].sort(),[...fitted].sort())
})

test('the new identities are not transferred to Pico W, Pico 2 or a changed asset',()=>{
 for(const model of base.filter(m=>m.id!=='raspberry-pi-pico'))assert.equal(enrich(model),model)
 const pico=base.find(m=>m.id==='raspberry-pi-pico')
 const changed={...pico,assetVersion:'different-source'}
 assert.equal(enrich(changed),changed)
})
