import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import assert from'node:assert/strict';import{test,before,after}from'node:test';import{createServer}from'vite';let server,m,models,scope,geometry;before(async()=>{server=await createServer({configFile:false,envDir:false,logLevel:'silent',server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]}});m=await server.ssrLoadModule('/src/lib/j5ModelR21.ts');models=(await server.ssrLoadModule('/src/data/remainingCatalogBoardModels.ts')).remainingCatalogBoardModels;scope=(await server.ssrLoadModule('/src/lib/j5MeasurementContactsR21.ts')).j5R21Scope;geometry=await server.ssrLoadModule('/src/lib/j5GeometryR21.ts')});after(async()=>server?.close());for(const id of ['esp32-c6-devkitc-1','esp32-h2-devkitm-1'])test(id+' explicit R21 model adds exactly two stable passive contacts and isolated PCB asset identity',()=>{const source=models.find(m=>m.id===id),raw=JSON.stringify(source);assert.equal(m.withJ5R21Model(source,undefined),source);const next=m.withJ5R21Model(source,{boardId:id,...scope});assert.equal(next.pins.length,source.pins.length+2);assert.deepEqual(next.pins.slice(0,source.pins.length),source.pins);assert.equal(geometry.getJ5R21GeometryRequest(next.assetUrl).boardId,id);assert.equal(next.scenes.find(s=>s.id==='pcb').assetUrl,next.assetUrl);assert.deepEqual(next.audit,source.audit);assert.deepEqual(next.features,source.features);for(const p of next.pins.slice(-2)){assert.match(p.id,/^aux-j5-[12]$/);assert.equal(p.catalog.role,'passive');assert.equal(p.gpio,undefined);assert.ok(p.functions.length);assert.match(p.safetyNote,/chưa mô phỏng/i)}assert.deepEqual(m.withJ5R21Model(next,scope),next);assert.equal(JSON.stringify(source),raw);assert.equal(new Set(next.pins.map(p=>p.id)).size,next.pins.length)});test('foreign board, wrong scope/hash and wrong source asset cannot acquire R21 pins or rewrite the source',()=>{const source=models.find(m=>m.id==='esp32-c6-devkitc-1'),raw=JSON.stringify(source);for(const s of [{...scope,boardId:'esp32-h2-devkitm-1'},{...scope,measurementContactsSha256:'bad'},{measurementContactsRevision:scope.measurementContactsRevision}])assert.throws(()=>m.withJ5R21Model(source,s),/J5/);assert.throws(()=>m.withJ5R21Model({...source,assetUrl:'/models/other.glb'},scope),/J5/);assert.equal(JSON.stringify(source),raw)})

test('bench presentation activates R21 only for the same explicitly scoped board and preserves legacy views',async()=>{
 const {freestylePresentation}=await server.ssrLoadModule('/src/lib/freestyle/freestylePresentation.ts'),c=await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts'),{withBoardPinProfile}=await server.ssrLoadModule('/src/lib/boardCircuitPins.ts')
 for(const id of ['esp32-c6-devkitc-1','esp32-h2-devkitm-1']){const w=c.workspaceWithFreestyleBoard(c.blankFreestyleWorkspace(),id),legacy=freestylePresentation(id,w.pinMap,w.doc),old=JSON.stringify(legacy.model);assert.equal(geometry.getJ5R21GeometryRequest(legacy.model.assetUrl),undefined);w.doc=withBoardPinProfile(w.doc,id,legacy.pinAnchors,scope);const raw=JSON.stringify(w.doc),latest=freestylePresentation(id,w.pinMap,w.doc);assert.equal(Boolean(geometry.getJ5R21GeometryRequest(latest.model.assetUrl)),true);assert.equal(latest.model.pins.filter(p=>/^aux-j5-/.test(p.id)).length,2);assert.equal(JSON.stringify(w.doc),raw);assert.equal(JSON.stringify(legacy.model),old);const foreign=id==='esp32-c6-devkitc-1'?'esp32-h2-devkitm-1':'esp32-c6-devkitc-1',wrong=freestylePresentation(foreign,w.pinMap,w.doc);assert.equal(geometry.getJ5R21GeometryRequest(wrong.model.assetUrl),undefined)}
})

// Approved R21 fresh UI selection; historical factory and saved scope stay separate.
async function freshR21Context(){return {c:await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts'),p:await server.ssrLoadModule('/src/lib/boardCircuitPins.ts'),v:await server.ssrLoadModule('/src/lib/freestyle/freestylePresentation.ts'),j5:await server.ssrLoadModule('/src/lib/j5MeasurementContactsR21.ts')}}
for(const boardId of ['esp32-c6-devkitc-1','esp32-h2-devkitm-1'])test(boardId+' latest blank selection exposes exact R21 without changing historical factory/resumed draft',async()=>{
 const {c,p,v,j5}=await freshR21Context()
 assert.equal(typeof c.workspaceWithLatestFreestyleBoard,'function','Missing fresh UI entrypoint')
 const blank=c.blankFreestyleWorkspace(),raw=JSON.stringify(blank),legacy=c.workspaceWithFreestyleBoard(blank,boardId),old=JSON.stringify(legacy),next=c.workspaceWithLatestFreestyleBoard(blank,boardId),part=next.doc.parts.find(p=>p.type==='board')
 assert.equal(j5.hasJ5R21(boardId,part.boardProfile),true);assert.equal(j5.hasJ5R21(boardId,legacy.doc.parts.find(p=>p.type==='board').boardProfile),false)
 assert.deepEqual(p.boardPartPins(part).filter(pin=>/^aux-j5-/.test(pin.id)).map(p=>p.id),['aux-j5-1','aux-j5-2'])
 assert.equal(v.freestylePresentation(boardId,next.pinMap,next.doc).model.pins.filter(pin=>/^aux-j5-/.test(pin.id)).length,2)
 const restored=c.parseFreestyleWorkspace(JSON.stringify(next));assert.ok(restored);assert.deepEqual(restored.doc,next.doc);assert.equal(c.workspaceWithLatestFreestyleBoard(legacy,boardId),legacy,'Same board is a resume, never silent migration')
 assert.equal(JSON.stringify(blank),raw);assert.equal(JSON.stringify(legacy),old)
 const bad={...legacy,doc:{...legacy.doc,parts:legacy.doc.parts.map(p=>p.type==='board'?{...p,boardProfile:{...p.boardProfile,measurementContactsRevision:'future',measurementContactsSha256:'bad'}}:p)}}
 assert.equal(c.workspaceWithLatestFreestyleBoard(bad,boardId),bad,'Future scope must not be re-signed')
 assert.equal(c.workspaceWithLatestFreestyleBoard(bad,boardId==='esp32-c6-devkitc-1'?'esp32-h2-devkitm-1':'esp32-c6-devkitc-1'),bad,'Invalid scope must not disappear on replacement')
})
test('blocked board replacement and unrelated boards never acquire J5 scope',async()=>{
 const {c,p,v,j5}=await freshR21Context()
 assert.equal(typeof c.workspaceWithLatestFreestyleBoard,'function')
 const old=c.workspaceWithFreestyleBoard(c.blankFreestyleWorkspace(),'esp32-c6-devkitc-1');old.doc=p.withBoardPinProfile(old.doc,old.boardId,v.freestylePresentation(old.boardId,old.pinMap,old.doc).pinAnchors)
 const signal=p.boardPartPins(old.doc.parts.find(p=>p.type==='board')).find(p=>p.id==='j1-4');assert.ok(signal);old.doc.wires=[{id:'keep',from:{kind:'pin',partId:'board',pinId:signal.id},to:{kind:'pin',partId:'board',pinId:'j1-5'}}]
 assert.equal(c.workspaceWithLatestFreestyleBoard(old,'esp32-h2-devkitm-1'),old)
 const blank=c.blankFreestyleWorkspace(),legacy=c.workspaceWithFreestyleBoard(blank,'arduino-uno-r3'),next=c.workspaceWithLatestFreestyleBoard(blank,'arduino-uno-r3');assert.deepEqual(next,legacy)
})

// Catalog latest is explicit; SSR never exposes a generic J5 drill-centre marker.
async function catalogR21Context(){return {c:await server.ssrLoadModule('/src/lib/boardCatalogModels.ts'),m:await server.ssrLoadModule('/src/lib/j5ModelR21.ts'),j:await server.ssrLoadModule('/src/lib/j5MeasurementContactsR21.ts'),g:await server.ssrLoadModule('/src/lib/j5GeometryR21.ts'),top:await server.ssrLoadModule('/src/lib/boardTopView.ts'),Inspector:(await server.ssrLoadModule('/src/components/board/BoardTopInspector.tsx')).default}}
for(const id of ['esp32-c6-devkitc-1','esp32-h2-devkitm-1'])test(id+' latest catalog model is scoped and cache-isolated from historical loader',async()=>{
 const {c,m,j,g,top,Inspector}=await catalogR21Context()
 assert.equal(typeof c.loadLatestBoardCatalogModel,'function','Missing explicit latest catalog entrypoint');const raw=await c.loadBoardCatalogModel(id),bytes=JSON.stringify(raw),latest=await c.loadLatestBoardCatalogModel(id)
 assert.equal(g.getJ5R21GeometryRequest(raw.assetUrl),undefined);assert.equal(g.getJ5R21GeometryRequest(latest.assetUrl).boardId,id);assert.equal(latest.pins.filter(p=>/^aux-j5-/.test(p.id)).length,2);assert.equal(new Set(latest.pins.map(p=>p.id)).size,latest.pins.length);assert.equal(JSON.stringify(raw),bytes);assert.equal(JSON.stringify(await c.loadBoardCatalogModel(id)),bytes)
})
test('catalog 2D never uses a generic drill-centre marker for R21, including before geometry is ready',async()=>{
 const {c,m,j,g,top,Inspector}=await catalogR21Context()
 const id='esp32-c6-devkitc-1',raw=await c.loadBoardCatalogModel(id),latest=m.withJ5R21Model(raw,j.j5R21Scope),html=renderToStaticMarkup(createElement(Inspector,{top:top.getBoardTopView(id),assetUrl:latest.assetUrl,pins:latest.pins,selectedPinId:'aux-j5-1',onSelectPin(){},onSelectComponent(){}}))
 assert.equal(html.includes('data-board-pad="aux-j5-1"'),false);assert.equal(html.includes('data-board-pad="aux-j5-2"'),false);assert.equal(html.includes('data-j5-catalog-copper='),false,'Missing current geometry must not expose physical J5 targets')
 assert.ok(html.includes('Loại điện trong symbol CAD'));assert.ok(html.includes('Vai trò tiếp điểm đã đối chiếu'));assert.ok(html.includes('Thụ động (R21)'),'Reviewed passive contact role is distinct from an unknown CAD-symbol type')
})
