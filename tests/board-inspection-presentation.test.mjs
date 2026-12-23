import assert from'node:assert/strict'
import{readFileSync,existsSync}from'node:fs'
import{createHash}from'node:crypto'
import{before,after,test}from'node:test'
import{createServer}from'vite'
let server
before(async()=>{server=await createServer({configFile:'vite.config.ts',envDir:false,logLevel:'silent',server:{middlewareMode:true,hmr:false}})})
after(async()=>{await server?.close()})
async function formatter(){assert.ok(existsSync('src/lib/boardInspectionPresentation.ts'),'a display-only helper must replace duplicated inspection prose');return(await server.ssrLoadModule('/src/lib/boardInspectionPresentation.ts')).boardFeatureDisplayDescription}
const feature=(overrides={})=>({id:'model-j4',name:'J4 · micro-USB native ESP32-S2',designator:'J4',plainDescription:'J4 · micro-USB native ESP32-S2 trên ESP32-S2-DevKitC-1-N8R2.',technicalRole:'J4 · micro-USB native ESP32-S2',roleEvidence:'source-backed',safetyNote:'Đối chiếu đúng mã board và tài liệu hãng trước khi đấu mạch thật.',...overrides})
test('generated name/designator/role duplicates disappear while board revision and safety remain',async()=>{
 const format=await formatter(),f=feature(),before=JSON.stringify(f),out=format(f)
 assert.equal(out,'J4 · micro-USB native ESP32-S2 trên ESP32-S2-DevKitC-1-N8R2. · Vai trò có nguồn đối chiếu. · Đối chiếu đúng mã board và tài liệu hãng trước khi đấu mạch thật.')
 assert.equal(JSON.stringify(f),before)
})
test('distinct roles, MPNs, safety, substrings, source case and units are never removed',async()=>{
 const format=await formatter()
 for(const f of[
  feature({name:'Tụ điện',designator:'C1',cadFootprint:{value:'GRM21BR60J476ME01L'},plainDescription:'Tụ điện · 47 µF / 6,3 V',technicalRole:'Giữ nguồn VSYS',safetyNote:'Không suy định mức nguồn từ màu thân.',roleEvidence:'unverified'}),
  feature({name:'R1',designator:'R10',plainDescription:'R10 là mục khác; không đổi ID.',technicalRole:'r1',safetyNote:'R1 phải giữ đúng đơn vị Ω.'}),
  feature({name:'A',designator:'B',plainDescription:'A trêntest là chuỗi khác.',technicalRole:'A trên vùng khác.',safetyNote:'Không bỏ cảnh báo.'}),
  feature({name:'  Tụ  ',designator:' C2 ',plainDescription:'  Tụ  ',technicalRole:' Tụ ',safetyNote:'  47 µF không phải 47 mF.  '})
 ]){
  const before=JSON.stringify(f),out=format(f)
  for(const text of[f.name,f.designator,f.cadFootprint?.value,f.plainDescription,f.technicalRole,f.safetyNote].filter(Boolean))assert.ok(out.includes(text.trim()),JSON.stringify({text,out}))
  assert.equal(JSON.stringify(f),before)
 }
})
test('all28 current board feature fields survive display formatting without source metadata mutation',async()=>{
 const format=await formatter(),{boardCatalogModelIds,loadBoardCatalogModel}=await server.ssrLoadModule('/src/lib/boardCatalogModels.ts');let boards=0,features=0
 for(const id of boardCatalogModelIds){const model=await loadBoardCatalogModel(id),before=JSON.stringify(model.features)
  for(const f of model.features){const out=format(f);for(const text of[f.name,f.designator,f.cadFootprint?.value,f.plainDescription,f.technicalRole,f.safetyNote].filter(Boolean))assert.ok(out.includes(text.trim()),JSON.stringify({id,feature:f.id,text,out}));assert.ok(out.includes(f.roleEvidence==='source-backed'?'Vai trò có nguồn đối chiếu.':'Vai trò chưa được xác minh độc lập.'));features++}
  assert.equal(JSON.stringify(model.features),before,id);boards++
 }
 assert.equal(boards,28);assert.ok(features>=700,'covers the real catalog, not a single synthetic fixture')
})
test('original source asset registry stays byte-identical',()=>{
 const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
 assert.equal(sha('src/data/remaining-catalog-board-assets.json'),'1f327465cc38d753d2bf3052619cd6aedb751216792c92cdef7cebc3b5488d35')
})

test('bench inspection search matches Vietnamese without accents and exact CAD codes or source values', async () => {
  const { findBoardInspectionFeatures } = await server.ssrLoadModule('/src/lib/boardInspectionPresentation.ts')
  const features = [
    feature({ id: 'r1', name: 'Điện trở', designator: 'R1', cadFootprint: { reference: 'R1', value: '4,7 kΩ', footprint: '0402' } }),
    feature({ id: 'r10', name: 'Điện trở', designator: 'R10', cadFootprint: { reference: 'R10', value: '1 kΩ', footprint: '0402' } }),
    feature({ id: 'q1', name: 'MOSFET', designator: 'Q1', cadFootprint: { reference: 'Q1', value: 'BSS138PS,115', footprint: 'SOT-363' } }),
  ]
  const original = JSON.stringify(features)
  const matches = query => findBoardInspectionFeatures(features, query).map(item => item.id)
  assert.deepEqual(matches('dien tro'), ['r1', 'r10'])
  assert.deepEqual(matches('R1 dien tro'), ['r1'])
  assert.deepEqual(matches('BSS138PS 115'), ['q1'])
  assert.deepEqual(matches('SOT-363'), ['q1'])
  assert.deepEqual(matches('unknown'), [])
  assert.deepEqual(matches('  '), ['r1', 'r10', 'q1'])
  assert.equal(JSON.stringify(features), original)
})


test('point preference follows only an existing prioritized source region and invalidates identical overlap sets',async()=>{
 const {resolveBoardInspectionPreference}=await server.ssrLoadModule('/src/lib/boardInspectionPresentation.ts')
 const regions=Object.freeze([Object.freeze({id:'pad-group'}),Object.freeze({id:'mcu'}),Object.freeze({id:'usb'})])
 const original=JSON.stringify(regions)
 const mcu=resolveBoardInspectionPreference(regions,'mcu'),usb=resolveBoardInspectionPreference(regions,'usb')
 assert.equal(mcu.preferredId,'mcu');assert.equal(usb.preferredId,'usb')
 assert.notEqual(mcu.signature,usb.signature,'same candidate list must not suppress a different actual region')
 assert.equal(resolveBoardInspectionPreference(regions,'mcu').signature,mcu.signature,'stationary same-region motion is deduplicated')
 const none=resolveBoardInspectionPreference(regions)
 for(const missing of ['filtered-parent','mcu ',undefined]){
  const rejected=resolveBoardInspectionPreference(regions,missing)
  assert.equal(rejected.preferredId,undefined)
  assert.equal(rejected.signature,none.signature,'unknown or filtered parent cannot override children')
 }
 assert.equal(resolveBoardInspectionPreference([], 'mcu').preferredId,undefined)
 assert.equal(JSON.stringify(regions),original,'source region identity and priority stay unchanged')
})
