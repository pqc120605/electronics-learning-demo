import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import {test,before,after} from 'node:test'
import {createServer} from 'vite'
let server, AssemblyScene, placedFeatureFocus, parseBoardGlb, groupedSurfacePad, localToWorld, placementMatrix
before(async () => {
  server = await createServer({configFile:'vite.config.ts',envDir:false,logLevel:'silent',server:{middlewareMode:true}})
  const [scene, glb, layout] = await Promise.all(['/src/components/builder/AssemblyScene.ts',
    '/src/components/board/glbParser.ts', '/src/lib/assemblyLayout.ts'].map(path => server.ssrLoadModule(path)))
  ;({AssemblyScene, placedFeatureFocus} = scene)
  ;({parseBoardGlb} = glb)
  ;({groupedSurfacePad, localToWorld, placementMatrix} = layout)
})
after(async()=>{await server?.close()})
const node={nodeName:'Q1',min:[.1,.001,.2],max:[.101,.0015,.2006],center:[.1005,.00125,.2003],radius:.0007}
const matrix=[0,0,-1,0,0,1,0,0,1,0,0,0,-.2,.003,.1,1]

test('ordinary boards and loose parts never construct a solder contact ray', () => {
  const scene = Object.create(AssemblyScene.prototype)
  const asset = { nodes: [] }
  const instances = [
    { placement: { partId: 'board', type: 'board', assetUrl: '/models/ordinary.glb' }, asset },
    { placement: { partId: 'r1', type: 'resistor', assetUrl: '/models/resistor.glb' }, asset },
  ]
  const bounds = { left: 0, top: 0, right: 200, bottom: 200, width: 200, height: 200 }
  let boundsReads = 0
  let rays = 0
  Object.assign(scene, {
    instances, plan: { placements: instances.map(item => item.placement) },
    assets: new Map(), loading: new Set(), gl: { isContextLost: () => false },
    canvas: { getBoundingClientRect() { boundsReads++; return bounds } },
    ray() { rays++; return { origin: [0, 0, 0], direction: [0, 1, 0] } },
  })
  assert.equal(scene.pickJ5Contact(100, 100), null)
  assert.equal(scene.pickNanoContact(100, 100), null)
  assert.deepEqual({ boundsReads, rays }, { boundsReads: 0, rays: 0 })
})

test('placed feature focus encloses all8 transformed corners, skips unrelated geometry and rejects unknown mesh',()=>{
 assert.equal(typeof placedFeatureFocus,'function','placed feature focus missing')
 const bounds=placedFeatureFocus([node,{...node,nodeName:'unrelated',min:[8,8,8],max:[9,9,9]}],['Q1'],matrix)
 assert.ok(bounds);assert.ok(Math.abs(bounds.center[0]-.0003)<1e-9);assert.ok(Math.abs(bounds.center[1]-.00425)<1e-9);assert.ok(Math.abs(bounds.center[2]+.0005)<1e-9)
 for(const x of [node.min[0],node.max[0]])for(const y of [node.min[1],node.max[1]])for(const z of [node.min[2],node.max[2]])assert.ok(Math.hypot(z-.2-bounds.center[0],y+.003-bounds.center[1],.1-x-bounds.center[2])<=bounds.radius+1e-12)
 assert.equal(placedFeatureFocus([node],['missing'],matrix),null);assert.equal(placedFeatureFocus([node],[],matrix),null);assert.equal(placedFeatureFocus([{...node,min:[NaN,0,0]}],['Q1'],matrix),null);assert.equal(placedFeatureFocus([node],['Q1'],[]),null)
})
test('actual scene focus preserves angle and document, supports close zoom, Fit and presets restore home target',()=>{
 assert.equal(typeof AssemblyScene.prototype.focusFeature,'function','scene focus method missing')
 const s=Object.create(AssemblyScene.prototype),home=[.03,.008,.04],instance={placement:{partId:'board'},asset:{nodes:[node]},model:matrix};let changes=0
 Object.assign(s,{instances:[instance],target:[...home],homeTarget:[...home],azimuth:.7,elevation:-1.2,distance:.3,fitDistance:.3,minDistance:.09,width:375,height:500,disposed:false,render(){},onViewChange(){changes++}})
 const original=JSON.stringify(instance);assert.equal(s.focusFeature('board',['Q1']),true);assert.equal(s.azimuth,.7);assert.equal(s.elevation,-1.2);assert.ok(s.distance<.01);const close=s.distance;s.zoom(1);assert.ok(s.distance<close);assert.equal(JSON.stringify(instance),original)
 const matrixVp=s.viewProjection(),[x,y,z]=s.target,clipZ=matrixVp[2]*x+matrixVp[6]*y+matrixVp[10]*z+matrixVp[14],clipW=matrixVp[3]*x+matrixVp[7]*y+matrixVp[11]*z+matrixVp[15];assert.ok(clipZ/clipW>=-1&&clipZ/clipW<=1,'close-up target must not be clipped by whole-bench near plane')
 const before=JSON.stringify({target:s.target,distance:s.distance});assert.equal(s.focusFeature('other',['Q1']),false);assert.equal(s.focusFeature('board',['missing']),false);assert.equal(JSON.stringify({target:s.target,distance:s.distance}),before)
 s.resetView();assert.deepEqual(s.target,home);assert.equal(s.distance,.3);assert.equal(s.minDistance,.09);s.focusFeature('board',['Q1']);s.setPreset('bottom');assert.deepEqual(s.target,home);assert.equal(s.elevation,-1.5);assert.ok(changes>=5)
})

function boxBatch(min,max,nodeName){
 const [x0,y0,z0]=min,[x1,y1,z1]=max,points=[[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]]
 return{nodeName,positions:new Float32Array(points.flat()),indices:new Uint32Array([0,1,2,0,2,3,4,6,5,4,7,6,0,4,5,0,5,1,3,2,6,3,6,7,0,3,7,0,7,4,1,5,6,1,6,2])}
}
test('focusing a hidden underside body cannot move the camera through a PCB at a shallow angle',()=>{
 const target={nodeName:'underside',min:[-.0005,-.0012,-.0005],max:[.0005,-.0008,.0005]},pcb={nodeName:'PCB',min:[-.02,0,-.02],max:[.02,.0016,.02]},model=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
 const instance={placement:{partId:'board'},asset:{nodes:[target,pcb],batches:[boxBatch(target.min,target.max,target.nodeName),boxBatch(pcb.min,pcb.max,pcb.nodeName)]},model}
 const s=Object.create(AssemblyScene.prototype);Object.assign(s,{instances:[instance],plugs:[],target:[0,.008,0],homeTarget:[0,.008,0],azimuth:.55,elevation:.08,distance:.3,fitDistance:.3,minDistance:.09,width:1440,height:900,disposed:false,render(){},onViewChange(){}})
 assert.equal(s.focusFeature('board',['underside']),true)
 const outside=()=>{const [x,y,z]=s.camera().eye;return x>pcb.max[0]||x<pcb.min[0]||z>pcb.max[2]||z<pcb.min[2]||y>pcb.max[1]}
 assert.ok(outside(),'focus must stay outside the occluding PCB instead of revealing its opposite face')
 const floor=s.minDistance;for(let i=0;i<30;i++)s.zoom(1)
 assert.equal(s.distance,floor);assert.ok(outside(),'subsequent close zoom cannot cross the occluder')
 assert.equal(s.elevation,.08);assert.equal(s.azimuth,.55)
})

test('large mesh picking keeps grazing hits, clipped ranges and the first coplanar hit', () => {
  const first = { nodeName: 'source', color: [.2, .3, .4], positions: new Float32Array([
    1, 0, 0, 1.01, 0, 0, 1, 0, .01,
    0, .015, 0, .01, .015, 0, 0, .015, .01,
    0, 0, 0, .01, 0, 0, 0, 0, .01,
  ]), indices: Uint32Array.from([...Array.from({ length: 1200 }, () => [0, 1, 2]).flat(), 3, 4, 5, 6, 7, 8]) }
  const later = { nodeName: 'coplanar', color: [.8, .7, .6], positions: first.positions, indices: Uint32Array.of(6, 7, 8) }
  const scene = Object.assign(Object.create(AssemblyScene.prototype), {
    instances: [{ placement: { partId: 'board' }, model: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
      asset: { min: [0, 0, 0], max: [1.011, .016, .011], nodes: [], batches: [first, later] } }],
  })
  const origin = [0, .1, 0], direction = [0, -1, 0]
  const nearest = scene.pickModel(origin, direction)
  assert.equal(nearest.hit.nodeName, 'source')
  assert.ok(Math.abs(nearest.hit.pointMm[1] - 15) < 1e-5)
  assert.equal(scene.pickModel(origin, direction, .09, .095), null)
  assert.deepEqual(scene.pickModel(origin, direction, .09, .11), {
    hit: { partId: 'board', nodeName: 'source', pointMm: [0, 0, 0], surfaceColor: first.color }, distance: .1,
  })
})

const closelySpacedPackages = [
  { type: 'ads1115-r2b', file: '/models/components/catalog-r2b/dgs10.glb',
    sha256: 'c4f22abb0d77d152c601235f22cf3ddb3c1a29386aaad3e27eae718e33ebd04c', x: -2.15, z: -1, pinId: 'addr' },
  { type: 'tps61023-r3', file: '/models/components/catalog-r3/sot563R3.glb',
    sha256: '4c5ec27c6e5299c1a5790bfdef510f8af972576525812a7bec1b0912bec6f8e8', x: -.7125, z: -.5, pinId: 'fb' },
  { type: 'lis3dh-r4', file: '/models/components/catalog-r4/lis3dhR4.glb',
    sha256: 'fae26257b65d1f0efe42c2fdefda99baadf67cfb8860474c5daeb24565f97311', x: -1.225, z: -1, pinId: 'vddio' },
]

for (const {type, file, sha256, x, z, pinId} of closelySpacedPackages) {
  test(`${type}: the nearest real surface and footprint resolve the exact contact after rotation`, () => {
    const data = readFileSync(new URL('../public' + file, import.meta.url))
    assert.equal(createHash('sha256').update(data).digest('hex'), sha256)
    const model = parseBoardGlb(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength))
    const bounds = {
      min: [0, 1, 2].map(axis => Math.min(...model.nodeBounds.map(node => node.min[axis]))),
      max: [0, 1, 2].map(axis => Math.max(...model.nodeBounds.map(node => node.max[axis]))),
    }
    const placement = { partId: 'ic', type, kind: 'component-cad', assetUrl: `${file}?v=${sha256.slice(0, 8)}`,
      mount: 'bench', originMm: [0.1, 0.002, -0.03], positionMm: [9, 4, -23], rotationDeg: 90 }
    const scene = Object.assign(Object.create(AssemblyScene.prototype), {
      instances: [{ placement, model: placementMatrix(placement), asset: { ...bounds, nodes: model.nodeBounds, batches: model.batches } }],
    })
    const [worldX, worldY, worldZ] = localToWorld(placement, [x, -20, z])
    const { hit } = scene.pickModel([worldX / 1000, worldY / 1000, worldZ / 1000], [0, 1, 0])
    assert.deepEqual(groupedSurfacePad(placement, hit.pointMm, hit.surfaceColor), { pinId })
    assert.deepEqual(groupedSurfacePad(placement, hit.pointMm, [.01915070, .01847847, .01847847]), { pinId: null })
    assert.equal(groupedSurfacePad({...placement, assetUrl: `${file}?v=legacy`}, hit.pointMm, hit.surfaceColor), undefined)
    assert.equal(groupedSurfacePad({...placement, kind: 'fallback-box'}, hit.pointMm, hit.surfaceColor), undefined)
  })
}
test('3D redraws wires only when their displayed style changes', () => {
  let renders = 0
  const scene = Object.assign(Object.create(AssemblyScene.prototype), {
    wireStyles: new Map(), frame: 0, render: () => renders++,
  })
  const update = ({ selected = false, stripes = false, direction = 0, color = [.1, .4, .75], netHighlighted = false } = {}) => scene.setWireStyles(new Map([
    ['w1', { color, stripes, direction, selected, netHighlighted }],
  ]), false)
  update()
  for (let tick = 0; tick < 10; tick++) update()
  assert.equal(renders, 1)
  update({ selected: true })
  update({ selected: true, stripes: true })
  update({ stripes: true })
  update({ stripes: true, direction: -1 })
  update({ stripes: true, direction: -1, color: [.2, .4, .75] })
  update({ stripes: true, direction: -1, color: [.2, .4, .75], netHighlighted: true })
  update({ stripes: true, direction: -1, color: [.2, .4, .75], netHighlighted: true })
  scene.setWireStyles(new Map(), false)
  assert.equal(renders, 8)
})
