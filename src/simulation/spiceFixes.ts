import { inspectSpiceNetlist, spiceNumberValue } from './spiceNetlist'

export type SpiceFix = {
  id: string
  /** 1-based line in the learner's text. Undefined when a line is missing. */
  line?: number
  title: string
  why: string
  before: string
  after: string
  /** same: only the spelling changes. choice: the circuit may behave differently, so the learner decides. */
  meaning: 'same' | 'choice'
  source: string
}

const NUMBER = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?(?:meg|[tgkmunpf])?[a-z]*$/i

/** Explains common netlist mistakes and offers a corrected text. It never edits by itself. */
export function suggestSpiceFixes(source: string): SpiceFix[] {
  const newline = source.includes('\r\n') ? '\r\n' : '\n', lines = source.split(/\r?\n/), fixes: SpiceFix[] = []
  const swap = (index: number, after: string) => lines.map((line, at) => at === index ? after : line).join(newline)
  const add = (fix: Omit<SpiceFix, 'before' | 'after' | 'source'> & { index: number; after: string }) => {
    const { index, after, ...rest } = fix
    fixes.push({ ...rest, line: index + 1, before: lines[index], after, source: swap(index, after) })
  }
  const errors = inspectSpiceNetlist(source).errors
  const stop = lines.map(line => /^\s*\.tran\s+\S+\s+(\S+)/i.exec(line)?.[1]).map(value => value && spiceNumberValue(value)).find(Boolean)

  if (errors.some(error => error.startsWith('Dòng 1 luôn là tiêu đề'))) fixes.push({
    id: 'title', line: 1, title: 'Dòng 1 bị coi là tiêu đề', why: 'SPICE luôn bỏ qua dòng đầu tiên. Linh kiện viết ở đó sẽ biến mất khỏi mạch.',
    before: lines[0], after: `Mach thu${newline}${lines[0]}`, meaning: 'same', source: ['Mach thu', ...lines].join(newline),
  })
  lines.forEach((line, index) => {
    const text = line.trim()
    if (!index || !text || text.startsWith('*')) return
    const tokens = text.split(/\s+/), kind = text[0].toUpperCase()
    const plain = text.replace(/\u00a0/g, ' ').replace(/[µμ]/g, 'u').replace(/[ΩΩ]/g, '').replace(/[–—−]/g, '-')
    if (plain !== text) { add({ id: `symbol:${index}`, index, after: plain, meaning: 'same', title: 'Ký hiệu đặc biệt trong trị số', why: 'SPICE chỉ đọc chữ không dấu. Viết u thay cho µ và bỏ ký hiệu Ω.' }); return }
    const decimal = tokens.map(token => /^\d+,\d+[a-z]*$/i.test(token) ? token.replace(',', '.') : token).join(' ')
    if (decimal !== tokens.join(' ')) { add({ id: `comma:${index}`, index, after: decimal, meaning: 'same', title: 'Dấu phẩy thập phân', why: 'SPICE dùng dấu chấm cho phần thập phân. Dấu phẩy làm trị số bị đọc sai.' }); return }
    if ('VI'.includes(kind) && tokens.length === 4 && NUMBER.test(tokens[3])) {
      add({ id: `bare-source:${index}`, index, after: [...tokens.slice(0, 3), 'DC', tokens[3]].join(' '), meaning: 'same', title: `${tokens[0]} thiếu loại nguồn`,
        why: 'Trị số đứng một mình là nguồn một chiều. Trang này yêu cầu ghi rõ DC để không nhầm với AC hay PULSE.' })
      return
    }
    if ('CL'.includes(kind) && tokens.some(token => /^ic=/i.test(token)) || /^\.tran\b.*\buic$/i.test(text)) {
      const after = tokens.filter(token => !/^(?:uic|ic=.*)$/i.test(token)).join(' ')
      const zero = tokens.every(token => !/^ic=/i.test(token) || spiceNumberValue(token.slice(3)) === 0)
      add({ id: `initial:${index}`, index, after, meaning: 'choice', title: `${/^\./.test(text) ? 'UIC' : 'IC='} chưa được hỗ trợ`,
        why: zero ? 'Trang này không đặt điều kiện ban đầu. Bỏ phần đó thì solver bắt đầu từ trạng thái ổn định, nên tụ có thể đã nạp sẵn. Muốn thấy tụ nạp từ 0 V, đổi nguồn DC thành PULSE bắt đầu từ 0.'
          : 'Trang này không đặt điều kiện ban đầu khác 0. Bỏ phần đó sẽ đổi kết quả; hãy tạo điện áp ban đầu bằng nguồn PULSE.' })
      return
    }
    if (kind === 'R' && tokens.length === 4 && /^\d+(?:\.\d+)?M(?:ohm)?$/i.test(tokens[3])) {
      add({ id: `milli:${index}`, index, after: [...tokens.slice(0, 3), tokens[3].replace(/M(?:ohm)?$/i, 'Meg')].join(' '), meaning: 'choice', title: `${tokens[0]} đang là ${tokens[3]} = phần nghìn ôm`,
        why: 'Trong SPICE, M và m đều là một phần nghìn. Nếu bạn muốn mega ôm, viết Meg.' })
    }
  })
  // The step source that shows a capacitor charging from zero, offered only beside an initial-condition problem.
  if (stop && fixes.some(fix => fix.id.startsWith('initial:'))) {
    const sources = lines.flatMap((line, index) => { const match = /^\s*(V\S*\s+\S+\s+\S+)\s+(?:DC\s+)?([-+]?[\d.]+[a-z]*)\s*$/i.exec(line); return index && match ? [{ index, match }] : [] })
    if (sources.length === 1) {
      const [{ index, match }] = sources, cleaned = lines.map((line, at) => at === index ? `${match[1]} PULSE(0 ${match[2]} 0 1n 1n ${stop * 2} ${stop * 4})` : line.trim().split(/\s+/).filter(token => !/^(?:uic|ic=0[a-z]*)$/i.test(token)).join(' '))
      fixes.push({ id: 'step-source', line: index + 1, title: 'Cho nguồn bật lên từ 0 V', why: 'Nguồn bắt đầu ở 0 V rồi nhảy lên trong 1 ns, nên tụ và cuộn cảm bắt đầu từ 0. Cách này thay cho UIC hoặc IC=0.',
        before: lines[index], after: cleaned[index], meaning: 'choice', source: [lines[0], ...cleaned.slice(1)].join(newline) })
    }
  }
  const end = lines.filter(line => /^\s*\.end\s*$/i.test(line)).length
  const trimmed = source.replace(/\s+$/, '')
  if (!lines.some(line => /^\s*\.(?:op|tran|ac|dc)\b/i.test(line)) && inspectSpiceNetlist(source).elementCount) {
    const at = lines.findIndex(line => /^\s*\.end\s*$/i.test(line)), next = [...lines]
    next.splice(at < 0 ? next.length : at, 0, '.op')
    fixes.push({ id: 'analysis', title: 'Chưa có phép phân tích', why: 'Solver cần biết tính gì. .op tính điện áp ổn định; chọn .tran nếu muốn xem theo thời gian.', before: '(chưa có)', after: '.op', meaning: 'choice', source: next.join(newline) })
  }
  if (!end && trimmed) fixes.push({ id: 'end', title: 'Thiếu dòng .end', why: 'Netlist phải kết thúc bằng đúng một dòng .end.', before: '(chưa có)', after: '.end', meaning: 'same', source: `${trimmed}${newline}.end` })
  return fixes.filter(fix => fix.source !== source)
}
