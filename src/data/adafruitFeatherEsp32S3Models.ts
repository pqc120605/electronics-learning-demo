import type { BoardFeature, BoardModelManifest } from '../components/board/boardSceneTypes'
import { cadComponentLabel } from '../lib/cadComponentLabel'
import { getBoardPrimitiveMapping, getBoardPrimitivePart } from '../lib/boardPrimitiveParts'
import inventory from './adafruit-feather-esp32-s3-5323.mesh-inventory.json'
import { adafruitFeatherEsp32S3Pins, adafruitFeatherEsp32S3PinoutEvidence } from './adafruitFeatherEsp32S3Pinout'

const id = 'adafruit-feather-esp32-s3-5323'
const primitiveMapping = getBoardPrimitiveMapping(id)!
const assetVersion = inventory.modelSha256.slice(0, 12)
const boardIdentity = 'Adafruit Feather ESP32-S3 #5323 · 8 MB flash · không PSRAM'
const mappedByReference = new Map(inventory.nodes.filter((node) => node.designator).map((node) => [node.designator!, node]))

function describe(reference: string | undefined, value: string, footprint: string, has3dBody: boolean): Pick<BoardFeature, 'name' | 'plainDescription' | 'technicalRole' | 'connection' | 'roleEvidence'> {
  if (!reference) return {
    name: 'Hình học CAD chưa định danh',
    plainDescription: 'Các mesh STEP này chưa ghép chắc chắn với designator Eagle; không suy đoán tên hoặc chức năng.',
    technicalRole: 'Hình học CAD tham khảo chưa được nhận dạng.',
    connection: 'Không gán chân, net hay chức năng điện cho mesh này.', roleEvidence: 'unverified',
  }
  const identity = [reference, value || 'chưa ghi trị số', footprint || 'chưa ghi package'].join(' · ')
  if (reference === 'U1') return { name: `ESP32-S3-MINI-1 · ${reference}`, plainDescription: `${identity}; tên module được lấy từ value trong Eagle CAD.`, technicalRole: 'Module vi điều khiển ESP32-S3-MINI-1 theo thiết kế board #5323.', connection: 'Chọn chân header để tra tên chân và net nguồn đã được khai báo. Chân nội bộ module chưa được tách thành đầu nối riêng trong lớp tra cứu này; tên chân không chứng minh trạng thái firmware.', roleEvidence: 'source-backed' }
  if (reference === 'U2') return { name: `Bộ ổn áp 3,3 V · ${reference}`, plainDescription: `${identity}; CAD ghi mã AP2112/RT9080-3.3.`, technicalRole: 'Khối ổn áp theo tên linh kiện trong CAD; không khẳng định mọi BOM/revision dùng cùng mã thay thế.', connection: 'Mesh ghép theo tọa độ CAD; net nguồn chưa được tô trong viewer này.', roleEvidence: 'source-backed' }
  if (reference === 'U3') return { name: `Bộ sạc LiPo · ${reference}`, plainDescription: `${identity}; CAD ghi MCP73831T-2ACI/OT.`, technicalRole: 'IC sạc pin LiPo theo tên trong CAD.', connection: 'Chức năng được nhận diện theo part value; viewer không mô phỏng quá trình sạc hoặc dòng pin.', roleEvidence: 'source-backed' }
  if (reference === 'U4') return {
    name: 'U4 · Vị trí dự phòng BME280',
    plainDescription: 'Theo Adafruit, bản #5323 tiêu chuẩn không lắp sẵn BME280. Các pad ở U4 là vị trí dự phòng cho cảm biến.',
    technicalRole: 'Thông tin này áp dụng cho bản tiêu chuẩn, chưa xác minh từng lô sản xuất hoặc board đã sửa đổi.',
    connection: 'Bảng chân mô tả thiết kế CAD. Không thể đọc nhiệt độ, độ ẩm hay áp suất từ vị trí trống.',
    roleEvidence: 'source-backed',
  }
  if (reference === 'IC1') return { name: `Fuel gauge LC709203F · ${reference}`, plainDescription: `${identity}; mã IC được lấy từ CAD.`, technicalRole: 'Mạch giám sát pin theo tên linh kiện trong CAD.', connection: 'Không mô phỏng đo pin hoặc giao tiếp I²C.', roleEvidence: 'source-backed' }
  if (reference === 'X3') return { name: `Đầu nối USB-C · ${reference}`, plainDescription: `${identity}; đầu nối nằm cạnh mép board theo CAD.`, technicalRole: 'Đầu nối USB-C trên board tham chiếu.', connection: 'Mesh STEP và vị trí ghép với thiết kế Eagle; không xác nhận khả năng cấp nguồn/dữ liệu cho mọi cáp.', roleEvidence: 'source-backed' }
  if (reference === 'LED1') return { name: `NeoPixel SK6805 · ${reference}`, plainDescription: `${identity}; mã LED được ghi trong CAD.`, technicalRole: 'LED RGB địa chỉ hóa theo thiết kế board.', connection: 'Không mô phỏng tín hiệu hay trạng thái LED trên board.', roleEvidence: 'source-backed' }
  if (/^SW\d+$/.test(reference)) return { name: `Nút nhấn · ${reference}`, plainDescription: `${identity}; CAD xác nhận nút nhấn nhưng viewer không gán chức năng BOOT/RESET nếu chưa đối chiếu net/schematic.`, technicalRole: 'Nút nhấn của board tham chiếu.', connection: 'Mesh/footprint theo CAD; không mô phỏng thao tác hoặc boot sequence.', roleEvidence: 'unverified' }
  if (reference === 'U$53' && footprint === 'STEMMAQT') return { name: `Dấu STEMMA QT · ${reference} · silkscreen`, plainDescription: `${identity}; package trong library silks chỉ có hình in layer21, không có pad hay tiếp điểm SMD.`, technicalRole: 'Chỉ là dấu in silkscreen, không có pad và không phải đầu nối. Đầu nối thật là CONN1.', connection: 'Dấu in không có kết nối điện, không dùng để nối dây. Đầu nối thực là CONN1.', roleEvidence: 'source-backed' }
  if ((reference === 'U$14' && footprint === 'PCBFEAT-REV-040') || (reference === 'U$15' && footprint === 'FEATHERLOGO_MED')) return {
    name: `${reference === 'U$14' ? 'Dấu in revision PCB' : 'Logo Feather'} · ${reference} · silkscreen`,
    plainDescription: `${identity}; package nguồn chỉ có hình in layer21, không có pad SMD, lỗ hàn hoặc lỗ cơ khí. Mặt hiển thị theo element CAD.`,
    technicalRole: 'Chỉ là dấu in nhận diện board, không phải linh kiện điện tử.',
    connection: 'Không có chân hoặc net điện; không dùng dấu in để nối dây.', roleEvidence: 'source-backed',
  }
  if (reference === 'CONN1') return { name: `Đầu nối ngoại vi · ${reference}`, plainDescription: `${identity}; tên connector lấy từ CAD.`, technicalRole: 'Đầu nối trên board; loại và pinout cần xem schematic/pinout nguồn.', connection: 'Chọn các pad hàn CONN1 để tra tên chân và net nguồn đã có. Đây là pad hàn PCB, không phải đầu tiếp xúc cáp. Lớp tra cứu này không mô phỏng I²C.', roleEvidence: 'source-backed' }
  return {
    name: `${cadComponentLabel(reference,value,footprint)}${has3dBody ? '' : ' · footprint không có mesh'}`,
    plainDescription: has3dBody ? `Mesh được ghép với footprint ${identity} theo tọa độ nguồn CAD.` : `Footprint ${identity} có trong Eagle CAD nhưng không có mesh STEP ghép được.`,
    technicalRole: has3dBody ? 'Hình học và danh tính hiển thị đúng theo CAD; chức năng cần đối chiếu schematic/BOM.' : 'Có vị trí footprint trong CAD nhưng chưa có hình khối 3D.',
    connection: 'Không suy luận net hoặc chức năng chỉ từ vị trí; xem schematic và BOM của đúng revision.', roleEvidence: 'unverified',
  }
}

const meshFeatures: BoardFeature[] = inventory.nodes.map((node) => {
  const reference = node.designator
  const details = node.nodeName === 'PCB'
    ? { name: 'PCB · nền bo mạch', plainDescription: 'Hình học bo mạch lấy từ STEP chính hãng của Adafruit.', technicalRole: 'Bề mặt PCB của board #5323.', connection: 'Eagle CAD và schematic đi kèm nguồn; viewer không tô net.', roleEvidence: 'source-backed' as const }
    : describe(reference, node.value ?? '', node.footprint ?? '', true)
  return {
    id: `cad-${(reference ?? node.nodeName).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    ...details,
    ...(reference ? { designator: reference, cadFootprint: { reference, value: node.value ?? '', footprint: node.footprint ?? '', x: node.x ?? 0, y: node.y ?? 0, rotation: node.rotation ?? 0, side: (node.side ?? 'front') as 'front' | 'back', has3dBody: true } } : {}),
    placementReason: reference ? 'Designator và tọa độ lấy từ Eagle CAD; mesh STEP chỉ được gán khi tâm hình học khớp trong ngưỡng 0,015 mm.' : 'Mesh có trong STEP chính hãng nhưng chưa ghép chắc chắn với designator.',
    placementEvidence: 'cad',
    safetyNote: `${boardIdentity}. Logic I/O 3,3 V; đây là CAD tham chiếu, không thay pinout/datasheet và không mô phỏng điện.`,
    relatedLessonPartIds: [],
  }
})

const mappedReferences = new Set(inventory.nodes.flatMap((node) => node.designator ? [node.designator] : []))
const footprintOnlyFeatures: BoardFeature[] = inventory.elements.filter((element) => !mappedReferences.has(element.reference)).map((element) => {
  const sourceBody = getBoardPrimitivePart(id, element.reference)
  const details = describe(element.reference, element.value ?? '', element.footprint ?? '', Boolean(sourceBody))
  return {
    id: `cad-${element.reference.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    ...details,
    designator: element.reference,
    cadFootprint: { reference: element.reference, value: element.value ?? '', footprint: element.footprint ?? '', x: element.x, y: element.y, rotation: element.rotation, side: element.side as 'front' | 'back', has3dBody: Boolean(sourceBody) },
    placementReason: details.name.endsWith('· silkscreen') ? 'Vị trí và mặt của dấu in lấy từ element CAD; package không có pad hoặc thân linh kiện để ghép.' : sourceBody ? 'Thân có sẵn trong GLB được đối chiếu riêng với assembly STEP và vị trí Eagle; không tạo hình học mới.' : 'Vị trí và góc quay có trong Eagle CAD; model STEP không có mesh được ghép với footprint này.',
    placementEvidence: 'cad',
    safetyNote: details.name.endsWith('· silkscreen') ? `${boardIdentity}. Dấu in CAD không có kết nối điện và không cần dựng thân linh kiện 3D. Chưa xác minh hình in trên board thật.` : sourceBody ? `${boardIdentity}. Đã ghép thân CAD tham chiếu; chưa kiểm chứng board thật hoặc chức năng điện.` : `${boardIdentity}. Mục này chỉ có footprint CAD, chưa có model 3D tương ứng.`,
    relatedLessonPartIds: [],
  }
})
const features = [...meshFeatures, ...footprintOnlyFeatures]
const hotspots = features.map((feature) => ({
  id: `hotspot-${feature.id}`, featureId: feature.id, label: feature.name,
  nodeNames: feature.designator ? getBoardPrimitivePart(id, feature.designator) ? [getBoardPrimitivePart(id, feature.designator)!.nodeName] : mappedByReference.has(feature.designator) ? [feature.designator] : [] : feature.id.endsWith('pcb') ? ['PCB'] : ['CAD_GEOMETRY_UNIDENTIFIED'],
}))
const sceneUrl = `/models/${id}.glb?v=${assetVersion}`

export const adafruitFeatherEsp32S3BoardModel: BoardModelManifest = {
  id, assetUrl: sceneUrl, assetVersion, features, hotspots, pins: adafruitFeatherEsp32S3Pins, signalFlows: [], pinPicking: true, pinoutEvidence: adafruitFeatherEsp32S3PinoutEvidence,
  audit: {
    status: 'cad-reference', revision: inventory.revision,
    sourceRefs: [
      { path: inventory.sourceFile, sha256: inventory.sourceSha256, license: 'MIT · Adafruit CAD Parts repository; see bundled license', role: 'Official Adafruit product STEP model' },
      { path: inventory.boardCadFile, sha256: primitiveMapping.cadSource.rawSha256, license: 'CC BY-SA 3.0 · preserve README attribution and complete upstream description', role: 'Official Adafruit Eagle board placement · raw vendored CRLF bytes' },
      { path: inventory.boardCadFile, sha256: inventory.boardCadSha256, role: 'Eagle source normalized from CRLF to LF; this differs from the raw-byte checksum above' },
      { url: 'https://learn.adafruit.com/adafruit-esp32-s3-feather/pinouts', role: 'Manufacturer header labels, analog/digital functions, I²C and safety notes; BME280 footprint only on the standard product, not a lot-specific BOM' },
      { url: 'https://raw.githubusercontent.com/espressif/arduino-esp32/master/variants/adafruit_feather_esp32s3/pins_arduino.h', role: 'Official Arduino ESP32 core variant GPIO aliases for PID #5323' },
    ],
    unverifiedReferences: [...inventory.nodes.filter((node) => !node.designator).map((node) => node.nodeName), ...footprintOnlyFeatures.filter(feature => !getBoardPrimitivePart(id, feature.designator!)).map((feature) => feature.designator!)],
    auditNotes: [
      `${inventory.mappedComponentCount + primitiveMapping.parts.length}/${inventory.cadElementCount} Eagle designators have matched STEP geometry, including independently identified X1, CONN1 and U1. Unmatched footprints remain listed without invented bodies.`,
      'Remaining unidentified STEP geometry keeps its source group and is not assigned a BOM role, net or function. The new grouping changes labels only, not surfaces or materials.',
      'The official PID #5323 is the 8 MB flash/no-PSRAM variant; related boards with other PSRAM variants are not asserted to be identical products.',
      'Converted from vendor STEP to GLB; the conversion centers and rotates Z-up geometry to viewer Y-up without reflection. Twenty-eight JP1/JP3 header pads can be selected for static lookup; this does not expose IC pins, create a netlist, highlight copper, run firmware, or simulate electricity. No physical sample validation is claimed.',
    ],
  },
  scenes: [{ id: 'pcb', label: 'PCB · CAD tham chiếu', assetUrl: sceneUrl, assetVersion, hotspots, note: `Adafruit Feather ESP32-S3 #5323 theo CAD hãng. ${inventory.mappedComponentCount + primitiveMapping.parts.length}/${inventory.cadElementCount} designator có mesh ghép được; footprint thiếu mesh vẫn tra được trong danh sách. Chọn 28 pad JP1/JP3 để tra net CAD và alias GPIO theo đúng PID; đây không phải net highlighting, mô phỏng điện hoặc firmware.` }],
}
