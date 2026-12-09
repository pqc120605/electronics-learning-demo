import assert from 'node:assert/strict'
import fs from 'node:fs'
import {before,after,test} from 'node:test'
import {createServer} from 'vite'
let server,Owner,geometry,scope
const targets=JSON.parse(fs.readFileSync('src/data/j5MeasurementContactsR21.json')).targets
const bytes=path=>{const b=fs.readFileSync('public'+path);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}
before(async()=>{server=await createServer({configFile:false,envDir:false,logLevel:'silent',server:{middlewareMode:true,watch:null,hmr:false},optimizeDeps:{noDiscovery:true,include:[]}});({J5GeometryOwnerR21:Owner}=await server.ssrLoadModule('/src/lib/freestyle/j5GeometryOwnerR21.ts'));geometry=await server.ssrLoadModule('/src/lib/j5GeometryR21.ts');({j5R21Scope:scope}=await server.ssrLoadModule('/src/lib/j5MeasurementContactsR21.ts'))})
after(async()=>server?.close())
const fixtures=new Map()
async function fixture(t=targets[0]){if(fixtures.has(t.boardId))return fixtures.get(t.boardId);const ctx={partId:'board',boardId:t.boardId,assetUrl:geometry.j5R21AssetUrl(t.baseAssetPath,t.boardId,scope),view:'breadboard',identity:'revision-and-seat-1'},parsed=await geometry.composeJ5R21Geometry(bytes(t.baseAssetPath),bytes(t.patchAssetPath),t.boardId);const value={ctx,parsed,binding:{partId:ctx.partId,boardId:ctx.boardId,assetUrl:ctx.assetUrl,geometry:parsed}};fixtures.set(t.boardId,value);return value}
for(const t of targets)test(t.boardId+' only the current exact 2D load can own ready source geometry',async()=>{
 const f=await fixture(t),o=new Owner();o.configure(f.ctx);const load=o.begin2D();assert.ok(load);assert.equal(o.get('board'),undefined);assert.equal(o.complete2D(load,f.parsed),true);assert.equal(o.get('board')?.geometry===f.parsed,true);assert.equal(o.get('other'),undefined)
 assert.strictEqual(o.configure({...f.ctx}),o.configure(f.ctx),'unchanged context retains token')
 for(const context of [{...f.ctx,partId:'other'},{...f.ctx,identity:'moved-board'},{...f.ctx,assetUrl:f.ctx.assetUrl+'&v=new'},{...f.ctx,view:'3d'},undefined]){o.configure(f.ctx);const pending=o.begin2D();o.complete2D(pending,f.parsed);o.configure(context);assert.equal(o.get('board'),undefined);assert.equal(o.complete2D(pending,f.parsed),false,'late old completion rejected')}
})
test('retry, cancellation, fallback and cloned proof cannot revive a previous load',async()=>{
 const f=await fixture(),o=new Owner();o.configure(f.ctx);const a=o.begin2D(),b=o.begin2D();assert.equal(o.complete2D(a,f.parsed),false);assert.equal(o.complete2D(b,{...f.parsed}),false);assert.equal(o.get('board'),undefined)
 const c=o.begin2D();assert.equal(o.complete2D(c,await geometry.j5R21OriginalGeometry(bytes(targets[0].baseAssetPath),targets[0].boardId)),false)
 const d=o.begin2D();assert.equal(o.complete2D(d,f.parsed),true);o.cancel2D(c);assert.ok(o.get('board'),'older cleanup must not revoke newer load');o.cancel2D(d);assert.equal(o.get('board'),undefined);assert.equal(o.complete2D(d,f.parsed),false)
})
test('3D queries the live scene getter and never falls back to cached 2D proof',async()=>{
 const f=await fixture(),o=new Owner();o.configure(f.ctx);o.complete2D(o.begin2D(),f.parsed);const token=o.configure({...f.ctx,view:'3d'});assert.equal(o.get('board'),undefined)
 let current=f.binding;const provider=()=>current,release=o.register3D(token,provider);assert.equal(o.get('board')===f.binding,true);current=undefined;assert.equal(o.get('board'),undefined);current=f.binding;assert.ok(o.get('board'));release();assert.equal(o.get('board'),undefined)
})
test('old context/provider cleanup cannot install or revoke a new scene',async()=>{
 const f=await fixture(),o=new Owner(),ctx={...f.ctx,view:'3d'},a=o.configure(ctx),release=o.register3D(a,()=>f.binding);const releaseNew=o.register3D(a,()=>f.binding);release();assert.ok(o.get('board'));releaseNew();assert.equal(o.get('board'),undefined)
 const b=o.configure({...ctx,identity:'new-scene'});o.register3D(b,()=>f.binding);o.register3D(a,()=>undefined);assert.ok(o.get('board'),'stale registration ignored');o.configure(undefined);assert.equal(o.get('board'),undefined)
})
test('3D providers must match active part, full URL and signed ready geometry every time',async()=>{
 const f=await fixture(),other=await fixture(targets[1]),o=new Owner(),token=o.configure({...f.ctx,view:'3d'})
 for(const value of [{...f.binding,partId:'other'},{...f.binding,boardId:targets[1].boardId},{...f.binding,assetUrl:f.ctx.assetUrl+'&v=old'},{...f.binding,geometry:{...f.parsed}},{...f.binding,geometry:other.parsed},undefined]){o.register3D(token,()=>value);assert.equal(o.get('board'),undefined)}
 o.register3D(token,()=>{throw Error('disposed context')});assert.equal(o.get('board'),undefined)
})
test('legacy, malformed, future and foreign scopes never create a source ownership context',async()=>{
 const f=await fixture(),o=new Owner()
 for(const ctx of [{...f.ctx,assetUrl:targets[0].baseAssetPath},{...f.ctx,assetUrl:f.ctx.assetUrl.replace('mmJ5Revision=','mmJ5Revision=future')},{...f.ctx,boardId:targets[1].boardId},{...f.ctx,partId:''},{...f.ctx,view:'schematic'}]){assert.equal(o.configure(ctx),undefined);assert.equal(o.begin2D(),undefined);assert.equal(o.get('board'),undefined)}
})
