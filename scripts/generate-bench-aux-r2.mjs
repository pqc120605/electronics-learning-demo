import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
const digest = bytes => createHash('sha256').update(bytes).digest('hex').toUpperCase()
const file = 'docs/software/2026-11-29-bench-aux-pin-inspection-r2-proposal.json'
const bytes = await readFile(file)
const approvalSha256 = '076405582D8053C68D643FB71E557A8A261D08E069C1B128EF40F099D302FA39'
if (digest(bytes) !== approvalSha256) throw Error('Approved R2 configuration bytes differ')
const source = JSON.parse(bytes)
if (digest(await readFile(source.parent.snapshot)) !== source.parent.snapshotSha256) throw Error('R1 snapshot differs')
for (const evidence of source.evidence) if (digest(await readFile(evidence.path)) !== evidence.sha256) throw Error('R2 source differs: ' + evidence.path)
const snapshot = JSON.parse(await readFile(source.parent.snapshot))
const bindings=[]
for(const [path,sha256,boardId] of [
  ['docs/software/2026-11-29-pico2-swd-binding-r3-proposal.json','EF675D4E8EDD3C9CFA311812A02BCD1535BD773D2C3B40B33232067548550388','raspberry-pi-pico-2'],
  ['docs/software/2026-11-30-pico2h-swd-binding-r4-proposal.json','C72432315F7FB25F3CE104C8DC13B5F300872253E81DB0E137C772C7C108D646','raspberry-pi-pico-2-h'],
]) {
  const bytes=await readFile(path)
  if(digest(bytes)!==sha256)throw Error('Approved binding configuration differs: '+path)
  const plan=JSON.parse(bytes)
  if(plan.parent.sha256!==approvalSha256||plan.parent.path!==file||plan.board.id!==boardId)throw Error('Binding parent or board differs')
  for(const evidence of plan.evidence){
    const evidencePath=evidence.path??evidence.localReviewCopy
    if(evidencePath&&digest(await readFile(evidencePath))!==evidence.sha256)throw Error('Binding evidence differs: '+evidencePath)
  }
  const priorBoard=source.boards.find(board=>board.id===boardId)
  if(plan.bindings.length!==3||plan.board.assetSha256!==priorBoard.assetSha256)throw Error('Binding board/model differs')
  for(const pin of plan.bindings){
    const prior=priorBoard.pins.find(candidate=>candidate.id===pin.id)
    if(!prior||prior.connector!==pin.connector||JSON.stringify(prior.anchorMm)!==JSON.stringify(pin.anchorMm))throw Error('Binding must preserve source IDs and geometry')
  }
  bindings.push({...plan,approvalSha256:sha256})
}
const boards = []
for (const board of source.boards) {
  const base = snapshot.boards.find(item => item.id === board.id)
  if (base?.modelSha256 !== board.assetSha256) throw Error('R2 model differs: ' + board.id)
  if (digest(await readFile('public' + base.top.asset.split('?')[0])) !== board.assetSha256.toUpperCase()) throw Error('Current model bytes differ: ' + board.id)
  boards.push({ ...board, pins: board.pins.map(original => {
    const pin = bindings.find(plan=>plan.board.id===board.id)?.bindings.find(pin=>pin.id===original.id) ?? original
    const inspectionOnly = pin.functionalSignal === null || pin.connection.startsWith('inspection-only')
    const power = /^(?:\+?3V3(?:_ST_LINK)?|\+?5V|E5V|VSENSOR|VDD)$/.test(pin.cadNet ?? '') || board.id.startsWith('stm32-nucleo') && pin.connector === 'JP5'
    const role = inspectionOnly && pin.functionalSignal === null ? 'unresolved' : pin.cadNet === 'GND' ? 'ground' : power ? 'power' : /SWD|SWCLK|JTCK|JTMS|UPDI|RESET|JP1 pad2/.test(pin.functionalSignal ?? '') ? 'control' : 'signal'
    return { ...pin, inspectionOnly, status: pin.functionalSignal === null ? 'unresolved' : 'named', role }
  }) })
}
const output = JSON.stringify({ revision: source.revision, approvalSha256,
  bindingRevisions: bindings.map(binding=>({ revision: binding.revision, approvalSha256: binding.approvalSha256, boardId: binding.board.id,
    sourceUrl: binding.evidence.find(evidence=>evidence.url?.includes('debug-connector-specification'))?.url??binding.evidence[0].url })),
  boards, reused: source.reused }) + '\n'
if (process.argv.includes('--check')) { if (await readFile('src/data/benchBoardAuxPinsR2.json', 'utf8') !== output) throw Error('Generated R2 data differs') }
else await writeFile('src/data/benchBoardAuxPinsR2.json', output)
console.log(JSON.stringify({ boards: boards.length, positions: boards.reduce((n, board) => n + board.pins.length, 0), bytes: Buffer.byteLength(output) }))
