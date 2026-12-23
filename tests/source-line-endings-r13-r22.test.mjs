import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { checkEsp32CloneSourceR22 } from '../scripts/esp32CloneSourceGateR22.mjs'

const root = new URL('../', import.meta.url)
const read = file => readFileSync(new URL(file, root))
const sha = data => createHash('sha256').update(data).digest('hex')
const r22 = 'docs/software/2026-12-01-esp32-clone-power-source-caveat-r22-proposal.json'
const r13 = 'docs/software/2026-11-30-xiao-s3-header-registration-r13-proposal.json'
const docs = 'docs/software/evidence/'
const live = 'assets/boards/esp32-devkit-v1-30pin/README.md'
const archivedOriginal = docs + '2026-12-01-clone-readme-r19-original.md'
const archivedAppend = docs + '2026-12-01-clone-readme-r22-append.md'
const durableResearch = docs + '2026-12-01-clone-cp2102-power-source-research.json'
const upstream = 'assets/boards/esp32-devkit-v1-30pin/upstream/'

const required = new Map([
  [upstream + 'ESP32 Dev Kit.kicad_sch', 'crlf'],
  [upstream + 'ESP32 Dev Kit.kicad_pcb', 'crlf'],
  [live, 'crlf'],
  [archivedOriginal, 'crlf'],
  [archivedAppend, 'crlf'],
  ['assets/boards/vendor/seeed/opl-xiao-esp32s3/ESP32S3.kicad_pcb', 'crlf'],
  ['src/data/seeed-xiao-esp32-s3.pin-anchors.json', 'crlf'],
  ['scripts/export-seeed-xiao-esp32-s3-pin-anchors.py', 'crlf'],
  [r22, 'lf'],
  [durableResearch, 'lf'],
  ['src/data/esp32IndividualInspectionR19.json', 'lf'],
  [r13, 'lf'],
  ['docs/research/2026-11-30-xiao-s3-hole-registration.json', 'lf'],
  ['docs/research/2026-11-30-xiao-s3-header-centre-audit.json', 'lf'],
  ['src/data/benchBoardPins.json', 'lf'],
])

const expected = new Map([
  [r22, 'df5e06417117b1966895d917dfb6d07f411ea1bee1f5d0d5190f194f50031873'],
  [r13, 'ed1aebab88e901bd517af65558f639aa7481e6093a0f94718bf683b0959cd8d0'],
  [archivedOriginal, '19ab57a5de9c7be843e631cec63b54bb162f3f24af5df0733a6e88e85ef27f52'],
  [archivedAppend, 'ead72476f117e05c892cc6a573659e0b1d3576741f7163e548c2c6e3dc81a255'],
  [live, sha(Buffer.concat([read(archivedOriginal), read(archivedAppend)]))],
  ...JSON.parse(read(r22)).evidence.map(({ path, sha256 }) => [
    path === '.tmp/agent-checks/clone-cp2102-power-source-research.json' ? durableResearch : path,
    sha256.toLowerCase(),
  ]),
  ...JSON.parse(read(r13)).sources.map(({ path, sha256 }) => [path, sha256.toLowerCase()]),
])

test('R13 and R22 source bytes still match approvals and R22 archived documentation', () => {
  for (const [path, pin] of expected) assert.equal(sha(read(path)), pin, path)
  const result = checkEsp32CloneSourceR22(fileURLToPath(root))
  assert.equal(result.approvalSha256, expected.get(r22))
  assert.equal(result.documentationAmendmentVerified, true)
})

test('exact path rules reconstruct each SHA-locked text file from normalized LF', () => {
  const rules = new Map()
  for (const line of read('.gitattributes').toString('utf8').split(/\r?\n/)) {
    const rule = line.match(/^(?:"(\/[^"]+)"|(\/\S+))\s+text\s+eol=(lf|crlf)\s*$/)
    if (rule) rules.set((rule[1] ?? rule[2]).slice(1), rule[3])
  }
  for (const [path, mode] of required) {
    assert.equal(rules.get(path), mode, path + ' needs an explicit checkout rule')
    assert.ok(expected.has(path), path + ' is in a reviewed SHA dependency set')
    const original = read(path)
    const normalized = original.toString('utf8').replace(/\r\n/g, '\n')
    const checkout = Buffer.from(mode === 'crlf' ? normalized.replace(/\n/g, '\r\n') : normalized, 'utf8')
    assert.ok(original.equals(checkout), path + ' normalizes and restores without changing bytes')
    assert.equal(sha(checkout), expected.get(path), path)
  }
})
