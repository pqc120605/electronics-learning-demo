import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'

const stem = 'docs/research/2026-11-29-bench-full-pin-inspection-r1'
const digest = bytes => createHash('sha256').update(bytes).digest('hex').toUpperCase()
const proposalBytes = await readFile(stem + '-proposal.json')
if (digest(proposalBytes) !== '39188D078174C39247B80673F2AD4CA17EAB3648623AB7133AF006C352591433') throw Error('Approved proposal bytes differ')
const proposal = JSON.parse(proposalBytes)
const snapshotBytes = await readFile(proposal.sourceSnapshot.file)
if (digest(snapshotBytes) !== proposal.sourceSnapshot.sha256.toUpperCase()) throw Error('Approved snapshot bytes differ')
const snapshot = JSON.parse(snapshotBytes)
const boards = snapshot.boards.map(board => ({
  id: board.id, name: board.name, revision: board.revision, assetPath: board.top.asset.split('?')[0], assetSha256: board.modelSha256,
  geometrySource: board.scenes.some(scene => scene.note.includes('tái dựng giáo dục')) ? 'parametric' : 'cad',
  pins: [...board.pins, ...board.auxPins].filter((pin, i, all) => all.findIndex(p => p.id === pin.id) === i).map(pin => ({
    id: pin.id, label: pin.label, header: pin.headerReference, pad: pin.padNumber,
    net: pin.netName, gpio: pin.gpio, anchorMm: pin.anchor.map(x => x * 1000),
    status: pin.catalog?.status ?? 'named', role: pin.catalog?.role ?? 'control',
    auxiliary: board.auxPins.some(aux => aux.id === pin.id),
  })),
}))
const output = JSON.stringify({ version: 1, approvalSha256: digest(proposalBytes), boards }) + '\n'
if (!process.argv.includes('--check')) await writeFile('src/data/benchBoardPins.json', output)
else if (await readFile('src/data/benchBoardPins.json', 'utf8') !== output) throw Error('Generated pins differ')
console.log(JSON.stringify({ boards: boards.length, pads: boards.reduce((n, b) => n + b.pins.length, 0), bytes: Buffer.byteLength(output) }))
