import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'

const source = JSON.parse(readFileSync('src/data/nanoEverySot363ReferenceR32.json'))
const frame = JSON.parse(readFileSync('src/data/boardTopViews.json'))[source.boardId]
assert.equal(frame.assetSha256, source.baseSha256)
const server = await createServer({ configFile: 'vite.config.ts', envDir: false,
  server: { host: '127.0.0.1', port: 5356, strictPort: true, watch: null }, logLevel: 'silent' })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage()
  await page.route('**/*', route => {
    const request = new URL(route.request().url())
    return request.origin !== 'http://127.0.0.1:5356' ||
      request.pathname === '/favicon.ico' || request.pathname.includes('nanoevery-c190-reference-r30')
      ? route.abort() : route.continue()
  })
  await page.goto('http://127.0.0.1:5356/robots.txt')
  const result = await page.evaluate(async ({ frame, source }) => {
    const [{ loadBoardGeometry }, { inspectionDisplayGeometry }, { renderOrthographicGeometry }] = await Promise.all([
      import('/src/components/board/loadBoardGeometry.ts'), import('/src/lib/sourcePrimitiveInspection.ts'), import('/src/lib/renderOrthographicMesh.ts'),
    ])
    // R30 is drawn separately by the existing top projection. Keep it out of this image.
    const geometry = inspectionDisplayGeometry(await loadBoardGeometry(frame.asset))
    const names = new Set(geometry.nodeBounds.map(node => node.nodeName))
    if (!source.parts.every(item => names.has(item.meshName)) || source.removals.some(item => names.has(item.nodeName))) {
      throw Error('Verified R32 display geometry is missing')
    }
    return renderOrthographicGeometry(geometry, { frame })
  }, { frame, source })
  assert.equal(result.width, frame.width)
  assert.equal(result.height, frame.height)
  for (const key of Object.keys(frame.boundsMm)) assert.ok(Math.abs(frame.boundsMm[key] - result.boundsMm[key]) < 1e-9)
  const bytes = Buffer.from(result.dataUrl.split(',')[1], 'base64')
  const path = 'public' + source.topImagePath
  if (process.argv.includes('--verify-only')) assert.ok(readFileSync(path).equals(bytes))
  else writeFileSync(path, bytes, { flag: process.argv.includes('--replace-output') ? 'w' : 'wx' })
  console.log(JSON.stringify({ path, width: result.width, height: result.height, sha256: createHash('sha256').update(bytes).digest('hex') }))
} finally {
  await browser?.close()
  await server.close()
}
