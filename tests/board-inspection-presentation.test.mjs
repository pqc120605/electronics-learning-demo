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
test('generated name/designator/role duplicates and source remarks disappear without touching the data',async()=>{
 const format=await formatter(),f=feature(),before=JSON.stringify(f)
 assert.equal(format(f),'J4 · micro-USB native ESP32-S2')
 assert.equal(JSON.stringify(f),before)
})
test('the XIAO Q1 note reported by the user shows only the part and its code',async()=>{
 const format=await formatter()
 const out=format(feature({name:'Q1 · LP0404N3T5G · thân SOT883 tham chiếu R12.1',designator:'Q1',cadFootprint:{value:'LP0404N3T5G'},
  plainDescription:'MOSFET kênh P theo BOM LP0404N3T5G. Bổ sung thân danh định và ba vùng tiếp xúc theo bản vẽ package hãng.',
  technicalRole:'Tra cứu package SOT883; tên net CAD giữ nguyên: 1=VBAT, 2=USB_FUSED_5V, 3=VIN. Không thực thi power-path hoặc gán chức năng D/G/S theo suy đoán.',
  safetyNote:'R12.1 · Q1 SOT883: thân tham chiếu danh định 1,00 × 0,60 × 0,48 mm theo LRC. Hộp, màu, vùng kim loại và khe hàn giản lược; không phải STEP hay đo board thật.'}))
 assert.equal(out,'Q1 · LP0404N3T5G')
})
test('designators, values, purpose and voltage limits stay visible',async()=>{
 const format=await formatter()
 const cap=format(feature({name:'Tụ điện',designator:'C1',cadFootprint:{value:'GRM21BR60J476ME01L'},plainDescription:'Tụ điện · 47 µF / 6,3 V',technicalRole:'Giữ nguồn VSYS',safetyNote:'Không suy định mức nguồn từ màu thân.'}))
 for(const text of['Tụ điện','C1','GRM21BR60J476ME01L','47 µF / 6,3 V','Giữ nguồn VSYS'])assert.ok(cap.includes(text),cap)
 assert.match(format(feature({safetyNote:'GPIO dùng logic 3,3 V và không chịu 5 V. Chọn một chức năng ngoại vi phù hợp trong firmware.'})),/3,3 V và không chịu 5 V/)
 assert.match(format(feature({safetyNote:'Đây là CAD tham chiếu, không mô phỏng điện; GPIO mức 3,3 V, không đưa tín hiệu 5 V trực tiếp vào.'})),/không đưa tín hiệu 5 V/)
 assert.match(format(feature({safetyNote:'Board mẫu tham chiếu Arduino Uno R3. Mức logic tham chiếu 5 V.'})),/Mức logic 5 V/)
})
test('all28 current board features keep an identity and show no source remarks',async()=>{
 const format=await formatter(),{boardCatalogModelIds,loadBoardCatalogModel}=await server.ssrLoadModule('/src/lib/boardCatalogModels.ts');let boards=0,features=0
 for(const id of boardCatalogModelIds){const model=await loadBoardCatalogModel(id),before=JSON.stringify(model.features)
  for(const f of model.features){const out=format(f);assert.ok(out.trim(),id+' '+f.id);const value=f.cadFootprint?.value?.trim();if(value)assert.ok(out.includes(value),JSON.stringify({id,feature:f.id,out}))
   assert.doesNotMatch(out,/đối chiếu\.|chưa được xác minh|mô phỏng|không phải STEP|kiểm chứng board thật|theo BOM/i,JSON.stringify({id,feature:f.id,out}));features++}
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
