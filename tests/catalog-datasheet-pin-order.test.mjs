import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createServer } from 'vite'

// Độc lập với bản đề xuất R3/R5: chép từ bảng chân của TI.
// DRV8833 SLVSAR1E mục 5, cột HTSSOP/TSSOP (PWP). LM2577 SNOS658D, hình TO-220 (T).
const expected = {
  drv8833: ['drv8833', 'sleep aout1 aisen aout2 bout2 bisen bout1 fault bin1 bin2 vcp vm gnd vint ain2 ain1 ep'],
  lm2577: ['lm2577', 'comp fb gnd sw vin'],
}
test('pad order follows the datasheet column of the exact package', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
  try {
    const modules = await Promise.all(['R3', 'R5'].map(r => server.ssrLoadModule(`/src/data/catalog${r}Parts.ts`)))
    const parts = modules.flatMap(m => Object.values(m).flatMap(v => Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []))
    for (const [id, [prefix, order]] of Object.entries(expected)) {
      const part = parts.find(p => p?.pins?.[0]?.pad && String(p.id ?? p.type ?? p.model ?? '').startsWith(prefix))
      assert.ok(part, id)
      assert.deepEqual([...part.pins].sort((a, b) => a.pad - b.pad).map(p => p.id), order.split(' '), id)
    }
  } finally { await server.close() }
})
