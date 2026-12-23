import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { createServer } from 'vite'
import { chromium } from '@playwright/test'

const hash = data => createHash('sha256').update(data).digest('hex')
const builtInBodies = new Set(['led','resistor','button','keypad-4x4','dht11','dht22-bare','seven-segment','seven-segment-anode'])
const partAtlas = 'public/component-reference/workspace/part-reference-atlas.png'
const partManifest = 'src/data/workspacePartArtwork.json'
const boardAtlas = 'public/board-reference/workspace/pico-r3-contrast.png'
const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 58892, strictPort: true, watch: null }, logLevel: 'silent', envFile: false })
let browser
try {
  await server.listen()
  const { partsGallery } = await server.ssrLoadModule('/src/data/partsGallery.ts')
  const { getComponentMeshForCatalog, getComponentMesh } = await server.ssrLoadModule('/src/data/componentModels.ts')
  const { catalogEvidence } = await server.ssrLoadModule('/src/lib/catalogEvidence.ts')
  const { picoContrastSourceSha256 } = await server.ssrLoadModule('/src/lib/picoReferenceContrast.ts')
  const manifest = JSON.parse(fs.readFileSync('src/data/componentTopViews.json','utf8'))
  const pico = JSON.parse(fs.readFileSync('src/data/boardTopViews.json','utf8'))['raspberry-pi-pico']
  function verify(path, expected) {
    if (hash(fs.readFileSync('public' + path.split('?')[0])) !== expected) throw Error('Source hash mismatch: ' + path)
  }
  const missing = new Map(), types = {}
  for (const entry of partsGallery) {
    const type = catalogEvidence(entry).placement
    if (!type || builtInBodies.has(type)) continue
    const mesh = getComponentMesh(type) ?? getComponentMeshForCatalog(entry.part.id)
    if (!mesh) throw Error('No display source for placed type: ' + type)
    const sha = mesh.sha256.toLowerCase()
    verify(mesh.file, sha)
    if (types[type] && types[type] !== sha) throw Error('Inconsistent art sources for ' + type)
    types[type] = sha
    const known = manifest[sha]
    if (known) { verify(known.image, known.imageSha256); continue }
    missing.set(sha, mesh.file)
  }
  if (pico.assetSha256 !== picoContrastSourceSha256) throw Error('Pico palette no longer matches reviewed source')
  verify(pico.asset, pico.assetSha256)
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-extensions','--disable-background-networking','--use-angle=swiftshader','--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({viewport:{width:480,height:320},serviceWorkers:'block'})
  const base = 'http://127.0.0.1:58892'
  await page.route(/https?:\/\//, route => route.request().url().startsWith(base+'/') ? route.continue() : route.abort())
  // Blank fixture served by the same origin, without mounting the app or inspecting user drafts.
  await page.route(base + '/__workspace-art__', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Derived display art</title>' }))
  await page.goto(base + '/__workspace-art__')
  const result = await page.evaluate(async ({ missing, pico }) => {
    const { renderOrthographicGeometry, renderOrthographicMesh } = await import('/src/lib/renderOrthographicMesh.ts')
    const { parseBoardGlb } = await import('/src/components/board/glbParser.ts')
    const { picoReferenceContrast } = await import('/src/lib/picoReferenceContrast.ts')
    const columns = 8, tileSize = 128, maxEdge = 122
    const atlas = document.createElement('canvas')
    atlas.width = tileSize * columns
    atlas.height = tileSize * Math.ceil(missing.length / columns)
    const ctx = atlas.getContext('2d')
    const tiles = {}
    const alpha = (data, width) => {
      let x0=width, y0=Infinity, x1=-1, y1=-1
      for (let i=3; i<data.length; i+=4) {
        if (data[i] < 24) continue
        const pixel=(i-3)/4, x=pixel%width, y=Math.floor(pixel/width)
        x0=Math.min(x,x0);y0=Math.min(y,y0);x1=Math.max(x,x1);y1=Math.max(y,y1)
      }
      if (x1<0) throw Error('Blank projected image')
      return [x0,y0,x1-x0+1,y1-y0+1]
    }
    const picture = document.createElement('canvas')
    const image = new Image()
    for (const [index,[sha,file]] of missing.entries()) {
      const render = await renderOrthographicMesh(file,{maxEdge})
      image.src = render.dataUrl
      await image.decode()
      picture.width=render.width
      picture.height=render.height
      const pic = picture.getContext('2d',{willReadFrequently:true})
      pic.drawImage(image,0,0)
      const [sx,sy,w,h] = alpha(pic.getImageData(0,0,picture.width,picture.height).data,picture.width)
      // Transparent guard pixels prevent another sprite bleeding into a scaled SVG viewport.
      const x=(index%columns)*tileSize+3,y=Math.floor(index/columns)*tileSize+3
      ctx.drawImage(image,sx,sy,w,h,x,y,w,h)
      tiles[sha] = [x,y,w,h]
    }
    const source = parseBoardGlb(await (await fetch(pico.asset)).arrayBuffer())
    const render = renderOrthographicGeometry(picoReferenceContrast(source),{
      frame:{ width:Math.round(520*pico.width/pico.height),height:520,boundsMm:pico.boundsMm },
    })
    return { partPng: atlas.toDataURL('image/png'), width:atlas.width, height:atlas.height, tiles, picoPng: render.dataUrl }
  }, { missing: [...missing], pico })
  const decode = data => Buffer.from(data.split(',')[1], 'base64')
  const parts = decode(result.partPng), board = decode(result.picoPng)
  const meta = JSON.stringify({ atlas:'/component-reference/workspace/part-reference-atlas.png', width:result.width, height:result.height,
    atlasSha256:hash(parts), picoSha256:hash(board), tiles:result.tiles, placementSource:types }, null, 2)+'\n'
  if (parts.length > 384*1024 || board.length > 48*1024 || Buffer.byteLength(meta)>25*1024) throw Error('Projection budget exceeded')
  for (const [path,data] of [[partAtlas,parts],[partManifest,meta],[boardAtlas,board]]) {
    fs.mkdirSync(path.slice(0,path.lastIndexOf('/')), {recursive:true})
    fs.writeFileSync(path,data)
  }
  console.log(JSON.stringify({ reusedExisting:true, deduplicatedTiles:missing.size, placements:Object.keys(types).length, partBytes: parts.length, manifestBytes: Buffer.byteLength(meta), picoBytes:board.length,
    picoSource:pico.assetSha256,picoDisplay:hash(board),atlas:hash(parts) }))
} finally {
  await browser?.close()
  await server.close()
}
