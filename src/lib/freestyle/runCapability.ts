import { a1BoardId, a1UnoFixtures, getA1UnoFirmware } from './a1UnoFixtures'
import { a2BoardId, a2FixtureId } from './a2C3Fixture'
import { getA3Board } from './a3EspProfiles'
import { getA4Board } from './a4EspProfiles'
import { getA5Board } from './a5PicoProfiles'
import { getA6Board } from './a6PicoProfiles'
import { getA7Board } from './a7Stm32Profiles'
import { getA8Board } from './a8Ra4m1Profiles'
import { getA9Board } from './a9Stm32Profiles'
import { getA10Board } from './a10AvrRuntime'
import { getA11Board } from './a11EspRuntime'
import { getA12Board } from './a12Profiles'
import type { chooseEngine } from './freestyleRuntime'
import { sketchBoards } from '../sketchInterpreter'
import type { SampleCompatibility } from './freestyleSampleCompatibility'

export type FirmwareChoice = { id: string; label: string }

// The catalog and the workbench must point at the same approved experiments.
// A link is not proof that a firmware image has been run or that arbitrary code works.
export function firmwareChoices(boardId: string, allowLocalFixtures: boolean): FirmwareChoice[] {
  if (boardId === a1BoardId) {
    const names = { dht11: 'DHT11', 'dht22-bare': 'DHT22', 'keypad-4x4': 'Bàn phím 4×4', 'seven-segment-anode': 'LED 7 đoạn' }
    return a1UnoFixtures.filter(f => getA1UnoFirmware(f.id)).map(f => ({ id: 'a1-' + f.id, label: 'A1 · ' + names[f.id] }))
  }
  if (boardId === a2BoardId) return [{ id: a2FixtureId, label: 'A2 · Nút và LED' }]
  if (!allowLocalFixtures) return []
  const profile = getA3Board(boardId) ?? getA4Board(boardId) ?? getA5Board(boardId) ?? getA6Board(boardId)
    ?? getA7Board(boardId) ?? getA8Board(boardId) ?? getA9Board(boardId) ?? getA10Board(boardId)
    ?? getA11Board(boardId) ?? getA12Board(boardId)
  return profile ? [{ id: profile.fixtureId, label: profile.fixtureId.split('-')[0].toUpperCase() + ' · Nút và LED' }] : []
}

/** The only five answers to "can I use this here?". Every screen takes its wording from this list. */
export type WebSupport = 'Chạy được trên web' | 'Chỉ xem sơ đồ' | 'Chưa tương thích' | 'Thiếu môi trường chạy' | 'Cần sửa'

/** Undefined freestyle id: the board has a catalog page but no place on the bench. */
export function boardWebSupport(freestyleBoardId: string | undefined): WebSupport {
  if (!freestyleBoardId) return 'Chưa tương thích'
  if (sketchBoards.some(board => board.id === freestyleBoardId)) return 'Chạy được trên web'
  return firmwareChoices(freestyleBoardId, true).length ? 'Thiếu môi trường chạy' : 'Chỉ xem sơ đồ'
}

export function sampleWebSupport(support: Pick<SampleCompatibility, 'canOpen' | 'canRun'>): WebSupport {
  return support.canRun ? 'Chạy được trên web' : support.canOpen ? 'Chỉ xem sơ đồ' : 'Chưa tương thích'
}

export type RunCapability = { label: string; detail: string }
export function runCapability(input: {
  engine: ReturnType<typeof chooseEngine>
  boardId: string
  fixedStage?: string
  coupled: boolean
  benchMode?: 'r3' | 'r4' | 'r5'
  blocked?: string
  interlock?: string
  needsCode: boolean
  hasUnoFixture: boolean
}): RunCapability {
  const { engine, fixedStage, benchMode } = input
  if (input.interlock) return { label: 'Đang khóa', detail: input.interlock }
  if (benchMode === 'r4') return { label: 'Logic R4', detail: 'Bộ điều khiển ảo gửi tín hiệu qua mạch R4, không chạy firmware.' }
  if (benchMode === 'r5') return { label: 'Tín hiệu R5', detail: 'Chọn kích thích rồi đo tín hiệu trên mạch R5. Không có vi điều khiển để chạy firmware.' }
  if (benchMode === 'r3') return { label: 'Đo DC R3', detail: 'Dùng Phân tích DC để đo điện áp và dòng điện trên mạch. Không chạy firmware.' }
  if (!input.boardId) return { label: 'Chọn board', detail: 'Thêm board để chạy code, hoặc thử một bài logic độc lập.' }
  if (fixedStage) return { label: 'Firmware ' + fixedStage, detail: 'Nếu dịch vụ và tệp mẫu sẵn sàng, dùng bảng điều khiển ' + fixedStage + ' để chạy firmware mẫu trên mạch tương ứng. Không biên dịch code tự viết.' + (fixedStage === 'A12' ? ' Đo DC dùng ngspice riêng.' : '') }
  if (input.coupled) return { label: 'HEX · AVR8js', detail: 'Lõi AVR giả lập chạy HEX và tương tác với các đường nối trong mạch.' }
  if (input.hasUnoFixture) return { label: 'HEX A1', detail: 'Trong Code, mở mục firmware HEX để chạy bản mẫu Uno bằng AVR8js. Nút Chạy thường dành cho code tự viết.' }
  if (input.blocked && !input.needsCode) {
    const label = input.blocked.startsWith('R1 ') ? 'Chỉ xem R1' : engine.engine === 'micropython' && input.blocked === engine.note ? 'Cần boot ROM' : 'Chưa hỗ trợ'
    return { label, detail: input.blocked }
  }
  if (engine.engine === 'avr') return { label: engine.label.includes('máy chủ') ? 'HEX · máy chủ' : 'AVR · HEX', detail: engine.note }
  if (engine.engine === 'micropython') return { label: 'MicroPython', detail: engine.note }
  return { label: 'C++ rút gọn', detail: 'Thông dịch một phần Arduino C++ trên mạch đang lắp. Không biên dịch hay chạy firmware MCU.' }
}
