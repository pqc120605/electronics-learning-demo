import type {BoardFeature,BoardModelManifest} from '../components/board/boardSceneTypes'

// Text-only source correction for existing groups. Never use this table as a pin,
// geometry, power-path or firmware configuration, or transfer it to another Pico.
const asset='/models/raspberry-pi-pico.glb'
const assetVersion='aa1b6f4bb7b9'
type Identity=Pick<BoardFeature,'name'|'designator'|'plainDescription'|'technicalRole'> & {limit?:string;sourceNote?:string}
const identities:Record<string,Identity>={
 'component-pico-ref-onsemi':{
  designator:'D1',name:'D1 · MBR120VLSFT1G · diode Schottky',
  plainDescription:'Diode Schottky OnSemi trong nhánh nguồn USB của Pico R3.',
  technicalRole:'Sơ đồ đặt D1 giữa VBUS và VSYS trong đường cấp nguồn từ USB; đây là mô tả mạch nguồn, không phải một nguồn điện được thêm vào bàn mô phỏng.',
  limit:'Bao kích thước trong BOM 4,2 × 1,65 × 0,95 mm khác thân CAD dài 3,6 mm. Không sửa hình học nguồn hoặc coi kích thước BOM là số đo của mesh.',
 },
 'component-pico-bourns':{
  designator:'L1',name:'L1 · SRN2512-2R2M · cuộn cảm nguồn',
  plainDescription:'Cuộn cảm 2,2 µH của Bourns trong bộ nguồn chuyển mạch Pico R3.',
  technicalRole:'L1 nối giữa hai nút chuyển mạch LX1/LX2 của U2 theo sơ đồ; trao đổi năng lượng trong bộ biến đổi buck-boost 3,3 V.',
 },
 'component-pico-murata':{
  designator:'C1/C2',name:'C1/C2 · GRM21BR60J476ME01L · hai tụ nguồn',
  plainDescription:'Hai tụ Murata nằm chung một nhóm CAD hiện có: C1 ở nhánh VSYS và C2 ở nhánh 3V3. Chọn nhóm này chưa chọn riêng từng tụ.',
  technicalRole:'Mỗi tụ 47 µF, 6,3 V, sai số 20% theo BOM R3. C1 lọc phía vào và C2 lọc phía ra của bộ nguồn theo schematic; không suy trị số cho các tụ khác trên board.',
 },
 'component-pico-richtek':{
  designator:'U2',name:'U2 · RT6150B-33GQW · nguồn buck-boost',
  plainDescription:'IC Richtek của bộ nguồn chuyển mạch 3,3 V trên Pico R3.',
  technicalRole:'Bộ biến đổi buck-boost tạo nhánh 3V3 từ VSYS; phối hợp với L1 và các tụ lọc. Sơ đồ có các tín hiệu EN và PS; thông tin này không thực thi đóng/ngắt nguồn hoặc chuyển chế độ trong mô phỏng.',
  limit:'BOM ghi chiều cao 0,8 mm, thân CAD hiện có cao 0,75 mm. Giữ nguyên nguồn; chưa xác minh kích thước lắp thực tế.',
 },
 'component-pico-diodes':{
  designator:'Q1',name:'Q1 · DMG1012T · MOSFET chống dòng rò',
  plainDescription:'MOSFET kênh N của Diodes Incorporated trong nhánh đo nguồn của Pico R3.',
  technicalRole:'Ghi chú schematic: ngăn dòng rò qua diode chân ADC3 vào nhánh 3V3 khi 3V3 tắt nhưng VSYS vẫn có nguồn. Không thêm mô hình đóng cắt MOSFET hoặc tự gán cực transistor.',
 },
 'component-pico-ael':{
  designator:'X1',name:'X1 · X12M000000S096 · thạch anh 12 MHz',
  plainDescription:'Thạch anh AEL 12 MHz trong mạch tạo dao động của RP2040.',
  technicalRole:'X1 cùng mạch tải tạo tham chiếu dao động ngoài cho RP2040 theo schematic. Đây là nhận diện phần cứng nguồn, không xác nhận thời gian chạy hoặc mô phỏng dao động analog.',
 },
 'component-pico-winbond':{
  designator:'U3',name:'U3 · W25Q16JVUXIQ · bộ nhớ flash QSPI',
  plainDescription:'Bộ nhớ flash ngoài của Winbond chứa chương trình trên Pico R3.',
  technicalRole:'Dung lượng 16 Mbit, tương đương 2 MiB; nối với cổng QSPI của RP2040 theo schematic. Tra cứu chip không đồng nghĩa đang thực thi flash, sửa nội dung bộ nhớ hoặc mô phỏng bus QSPI.',
 },
 'component-pico-ref-microcontroller':{
  designator:'U1',name:'U1 · RP2040 · vi điều khiển',
  plainDescription:'Vi điều khiển Raspberry Pi RP2040, chip chính chạy chương trình trên Pico R3.',
  technicalRole:'Hai lõi Arm Cortex-M0+, vỏ QFN 7 × 7 mm có 56 chân quanh thân và một pad GND ở đáy. Các chân GPIO của chip nối ra hai hàng chân của board; chương trình nằm trong bộ nhớ flash U3.',
 },
 'component-pico-ref-switch':{
  designator:'SW1',name:'SW1 · TP-1221U-K9K5325 · nút BOOTSEL',
  plainDescription:'Nút nhấn Toneparts. Giữ nút trong lúc cắm USB để Pico vào chế độ nạp chương trình.',
  technicalRole:'Khi nhấn, SW1 nối GND qua điện trở R11 vào đường QSPI_SS của flash U3. RP2040 đọc trạng thái này lúc khởi động. Đây không phải nút RESET.',
  limit:'BOM ghi thân 4,2 × 3,4 mm, thân CAD hiện có 4,25 × 3,2 mm. Giữ nguyên hình học nguồn.',
 },
 'component-pico-ref-led':{
  designator:'D2',name:'D2 · QSME-C194 · LED xanh lá trên board',
  plainDescription:'LED xanh lá Avago gắn sẵn trên Pico R3, sáng khi GPIO25 ở mức cao.',
  technicalRole:'GPIO25 nối qua điện trở R3 470 Ω tới anode của D2; cathode nối GND. Trên Pico W, LED lại do chip vô tuyến điều khiển.',
  limit:'BOM ghi thân 1,6 × 1,15 × 0,55 mm, thân CAD hiện có 1,6 × 0,8 × 0,6 mm. Giữ nguyên hình học nguồn.',
 },
}
for(let index=0;index<5;index++){
 const suffix=String(index+2).padStart(3,'0')
 identities['component-cad-geometry-'+suffix]={
  designator:'J1',name:`J1 · 690-005-298-486 · phần CAD USB ${index+1}/5`,
  plainDescription:`Phần hình học ${index+1}/5 cùng một đầu nối USB Micro-B J1; BOM R3 ghi EDAC 690-005-298-486. Định danh nhóm nguồn được giữ nguyên.`,
  technicalRole:'Năm solid CAD thuộc một đầu nối USB của Pico R3, không phải năm linh kiện điện tử riêng. J1 là cổng nguồn/giao tiếp USB theo schematic. Chưa xác minh vật liệu hoặc nhiệm vụ riêng của từng solid; không gán tên tín hiệu hoặc chân cho mỗi khối.',
  sourceNote:'STEP chính hãng: PRODUCT PICO_REF_USB.STEP → BREP representation #4967 → năm solid. Đã đối chiếu từng đỉnh BREP với đúng mesh GLB hiện có; BOM R3, J1, ô C10/P10. PCB R3a và STEP/BOM R3 chưa xác minh cùng revision sản xuất.',
  limit:'Hình học và vật liệu từng phần chỉ là dữ liệu tham chiếu; vật liệu thật chưa xác minh. Một số phần có thể bị che ở góc nhìn trên; đổi mặt xem thay vì chọn xuyên qua vật thể. Không thêm cổng USB, nguồn điện hay khả năng firmware.',
 }
}
const provenance='BOM và schematic R3 chính hãng, đối chiếu vị trí PCB R3a với đúng các thân trong STEP/GLB R3. Chỉ mô tả linh kiện nguồn; không thêm pad, net hoặc đầu nối cho bàn lắp.'
const limits='Nguồn PCB R3a và STEP/BOM/schematic R3 chưa xác minh cùng revision board thật. Tra cứu này không bổ sung mô phỏng điện hay firmware. Màu CAD tăng tương phản, chưa xác minh màu linh kiện thực tế.'
const auditNote='Pico R3 only: existing15 CAD groups now identify12 BOM references. Ten groups identify11 references by source centers; five formerly anonymous solids trace to one USB product/J1 by STEP BREP vertices. C1/C2 remain a shared selectable group. Group/solid counts are not physical part counts. No geometry, electrical binding or firmware changes. R3a PCB versus R3 mechanical/BOM correspondence is not verification of a manufactured revision.'
const sources=[
 {path:'assets/boards/vendor/raspberry-pi/official-allegro/RPI-PICO_PCB-R3_BOM-R3-PUBLIC.xlsx',sha256:'7ad41b0ef9d00272bda2e81b98c3dd109f5b01ca60f354378b7e4fbd3962a0f6',role:'Official R3 BOM: exact references/manufacturers/MPNs; not a fitted sample observation'},
 {path:'assets/boards/vendor/raspberry-pi/official-allegro/RPI-PICO-R3-PUBLIC-SCHEMATIC.pdf',sha256:'e953cefe8fea17870a45cd1937706e19b9689b2d75a1d3432783cf017b002300',role:'Official R3 schematic: descriptive component roles only'},
 {path:'docs/research/2026-11-30-pico-r3-onboard-identity-evidence.json',sha256:'9ecf0071855f8608b43e4057c21489d143bffd17641efddde6af5e051b811dd8',role:'8 references across7 existing groups; BOM cells and numeric source-center crosswalk; source revision/geometry discrepancies retained'},
 {path:'docs/software/2026-11-30-pico-usb-source-group-evidence.json',sha256:'9fe21810f40e77b7de87a6a0fa6c1c94c01ca3b6fef303df2f0f585775b7b87d',role:'Original STEP USB product and5 BREP solids matched to existing GLB groups by every source vertex; ONE USB connector, no material/individual-piece role or new endpoint inferred'},
]

/** Preserve stable source IDs and geometry; only correct the existing inspector text. */
export function withPicoR3InspectionIdentity(model:BoardModelManifest):BoardModelManifest{
 if(model.id!=='raspberry-pi-pico'||model.assetUrl.split(/[?#]/,1)[0]!==asset||model.assetVersion!==assetVersion)return model
 // A changed grouping must be re-researched, never silently matched by vendor name.
 const hotspots=model.scenes.find(scene=>scene.id==='pcb')?.hotspots??[]
 if(Object.keys(identities).some(id=>model.features.filter(f=>f.id===id).length!==1
  ||hotspots.filter(spot=>spot.featureId===id).length!==1
  ||hotspots.find(spot=>spot.featureId===id)?.nodeNames.join()!==id.slice('component-'.length).replaceAll('-','_').toUpperCase()))return model
 return {...model,features:model.features.map(feature=>{
  const identity=identities[feature.id];if(!identity)return feature
  const {limit,sourceNote,...description}=identity
  return {...feature,...description,roleEvidence:'source-backed',connection:sourceNote??provenance,safetyNote:[limits,limit].filter(Boolean).join(' ')}
 }),audit:model.audit?{...model.audit,sourceRefs:[...model.audit.sourceRefs.filter(ref=>!sources.some(s=>s.path===ref.path)),...sources],auditNotes:[...model.audit.auditNotes.filter(note=>!note.includes('Verified labels are limited to roles documented by Raspberry Pi; vendor-only')),
  auditNote,
 ].filter((note,index,notes)=>note!==auditNote||notes.indexOf(note)===index)}:model.audit}
}
