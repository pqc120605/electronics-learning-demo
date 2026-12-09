import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {test,before,after} from 'node:test'
import {createServer} from 'vite'
const proposal='docs/software/2026-11-30-xiao-s3-header-registration-r13-proposal.json',plan=JSON.parse(fs.readFileSync(proposal)),sha=b=>createHash('sha256').update(b).digest('hex').toUpperCase(),approved='ED1AEBAB88E901BD517AF65558F639AA7481E6093A0F94718BF683B0959CD8D0'
let server,modules
before(async()=>{server=await createServer({configFile:'vite.config.ts',envDir:false,logLevel:'silent',server:{middlewareMode:true}});modules=async p=>server.ssrLoadModule('/src/'+p)})
after(async()=>{await server?.close()})
test('R13 approval and immutable source hashes;14 exact existing reference holes',()=>{
 assert.equal(sha(fs.readFileSync(proposal)),approved)
 for(const source of plan.sources)assert.equal(sha(fs.readFileSync(source.path)),source.sha256.toUpperCase(),source.path)
 const generated=JSON.parse(fs.readFileSync('src/data/xiaoS3PinCorrectionR13.json'))
 assert.equal(generated.approvalSha256,approved);assert.deepEqual(generated.assignments,plan.assignments)
 for(const row of generated.assignments){assert.ok(row.maxRegistrationErrorMm<.00001);assert.equal(row.newAnchorMm[1],.625);assert.equal(Math.abs(row.newAnchorMm[2]),7.62)}
})
test('catalog default uses R13 but historical bench profiles remain frozen,version and board/hash rejected',async()=>{
 const {getBenchBoardProfile,boardProfileIssue}=await modules('lib/boardCircuitPins.ts'),{seeedBoardModels}=await modules('data/seeedBoardModels.ts'),{r13Mapping}=await modules('lib/xiaoS3PinRevision.ts')
 const old=getBenchBoardProfile(plan.target.boardId),next=getBenchBoardProfile(plan.target.boardId,r13Mapping),model=seeedBoardModels.find(m=>m.id===plan.target.boardId)
 for(const row of plan.assignments){assert.deepEqual(old.pins.find(p=>p.id===row.pinId).anchorMm,row.oldFreeAnchorMm);assert.deepEqual(next.pins.find(p=>p.id===row.pinId).anchorMm,row.newAnchorMm);model.pins.find(p=>p.id===row.pinId).anchor.forEach((v,i)=>assert.ok(Math.abs(v*1000-row.newAnchorMm[i])<1e-8))}
 const profile={version:1,boardId:plan.target.boardId,revision:next.revision,aliases:{},...r13Mapping};assert.equal(boardProfileIssue(profile),undefined);assert.ok(boardProfileIssue({...profile,mappingSha256:'wrong'}));assert.ok(boardProfileIssue({...profile,boardId:'arduino-uno-r3'}))
})
test('R13 seats keep all world hole IDs across allowed columns, legacy R2 unchanged and mismatches rejected',async()=>{
 const mount=await modules('lib/c49BoardMount.ts'),{r13Mapping}=await modules('lib/xiaoS3PinRevision.ts'),{defaultFreestyleWorkspace}=await modules('lib/freestyle/freestyleCircuit.ts'),w=defaultFreestyleWorkspace(plan.target.boardId)
 for(let column=2;column<=57;column++){
  const seat=mount.createC49Seat({boardId:plan.target.boardId,column},w.pinMap);assert.equal(seat.profile,plan.id);assert.equal(seat.mappingSha256,r13Mapping.mappingSha256);assert.ok(mount.isC49Seat(seat));assert.equal(mount.isC49Seat({...seat,mappingSha256:'wrong'}),false)
  const position=mount.c49Position(seat),pose=mount.c49Pose(position),oldPosition={...position,profile:'MM-C49-DIRECT-BOARD-MOUNT-R2'},oldPose=mount.c49Pose(oldPosition)
  const current=mount.c49Contacts(position),old=mount.c49Contacts(oldPosition);assert.equal(current.length,14)
  for(const row of plan.assignments){const a=current.find(c=>c.id===row.pinId),b=old.find(c=>c.id===row.pinId);assert.equal(a.holeId,b.holeId);assert.equal(a.exposedHoleId,b.exposedHoleId);assert.ok(Math.abs((-a.anchorMm[0]+pose.positionMm[0])-(-b.anchorMm[0]+oldPose.positionMm[0]))<1e-9);assert.deepEqual(a.anchorMm,row.newAnchorMm)}
 }
})

test('fresh blank selection and sample parse/share retain R13; legacy draft is view-only without raw mutation',async()=>{
 const c=await modules('lib/freestyle/freestyleCircuit.ts'),{portableWorkspace}=await modules('lib/freestyle/freestyleShare.ts'),{xiaoS3DocIssue}=await modules('lib/xiaoS3PinRevision.ts')
 const selected=c.workspaceWithFreestyleBoard(c.blankFreestyleWorkspace(),plan.target.boardId)
 assert.equal(selected.doc.parts.find(p=>p.type==='board').boardProfile.mappingRevision,plan.id)
 assert.ok(c.parseFreestyleWorkspace(JSON.stringify(selected)))
 const fresh=c.defaultFreestyleWorkspace(plan.target.boardId);assert.ok(c.parseFreestyleWorkspace(JSON.stringify(fresh)));assert.ok(c.parseFreestyleWorkspace(JSON.stringify(portableWorkspace(fresh))))
 const legacy=structuredClone(fresh),profile=legacy.doc.parts.find(p=>p.type==='board').boardProfile;delete profile.mappingRevision;delete profile.mappingSha256
 const raw=' \n'+JSON.stringify(legacy,null,1)+'\n',parsed=c.parseFreestyleWorkspace(raw);assert.ok(parsed);assert.ok(xiaoS3DocIssue(parsed.doc,parsed.boardId));assert.equal(c.addFreestyleWire(parsed.doc,{kind:'pin',partId:'board',pinId:'xiao-s3-d0'},{kind:'pin',partId:'board',pinId:'xiao-s3-d1'}),parsed.doc)
 assert.equal(c.changeC49BoardSeat(parsed,8).doc,parsed.doc);assert.match(c.evaluateFreestyleCircuit(parsed.doc,parsed.pinMap,{}, {},parsed.boardId).warnings.join(' '),/R13/);assert.equal(raw,' \n'+JSON.stringify(legacy,null,1)+'\n')
})

test('R13 preview/adoption keeps UUID/raw recovery,wire/code semantics and exact CAS/quota protection',async()=>{
 const c=await modules('lib/freestyle/freestyleCircuit.ts'),u=await modules('lib/freestyle/xiaoS3MappingUpgrade.ts'),{portableWorkspace}=await modules('lib/freestyle/freestyleShare.ts')
 const legacy=structuredClone(c.defaultFreestyleWorkspace(plan.target.boardId)),p=legacy.doc.parts.find(p=>p.type==='board').boardProfile;delete p.mappingRevision;delete p.mappingSha256;legacy.identity={id:'original-r13-test',revision:9}
 const raw='\n'+JSON.stringify(legacy,null,2)+'\n',before=JSON.stringify(legacy),result=u.previewXiaoS3Upgrade(legacy,raw);assert.ok(result.workspace,result.error)
 const copy=result.workspace;assert.notEqual(copy.identity.id,legacy.identity.id);assert.equal(copy.xiaoS3Upgrade.originalRaw,raw);assert.equal(JSON.stringify(legacy),before);assert.deepEqual(copy.doc.wires,legacy.doc.wires);assert.equal(copy.code,legacy.code);assert.deepEqual(copy.pinMap,legacy.pinMap);assert.ok(u.xiaoS3WorkspaceIssue(copy));assert.equal(u.adoptXiaoS3Upgrade(copy,false).workspace,undefined)
 const memory=new Map([[c.FREESTYLE_STORAGE_KEY,raw]]),storage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)}
 assert.equal(u.persistXiaoS3Adoption(storage,c.FREESTYLE_STORAGE_KEY,'stale',copy,true).workspace,undefined);assert.equal(memory.get(c.FREESTYLE_STORAGE_KEY),raw)
 const quota={...storage,setItem(){throw Error('quota')}};assert.equal(u.persistXiaoS3Adoption(quota,c.FREESTYLE_STORAGE_KEY,raw,copy,true).workspace,undefined);assert.equal(memory.get(c.FREESTYLE_STORAGE_KEY),raw)
 const adopted=u.persistXiaoS3Adoption(storage,c.FREESTYLE_STORAGE_KEY,raw,copy,true);assert.ok(adopted.workspace,adopted.error);assert.equal(memory.get(adopted.archiveKey),raw);assert.equal(adopted.workspace.identity.revision,2);assert.ok(c.parseFreestyleWorkspace(adopted.raw));assert.ok(c.parseFreestyleWorkspace(JSON.stringify(portableWorkspace(adopted.workspace))));assert.equal(u.xiaoS3WorkspaceIssue(adopted.workspace),undefined)
 for(const mutate of [w=>w.doc.parts.find(p=>p.type==='board').boardProfile.mappingSha256='wrong',w=>w.xiaoS3Upgrade.approvalSha256='wrong',w=>w.xiaoS3Upgrade.reviewed=false,w=>w.identity.id=legacy.identity.id]){const bad=structuredClone(adopted.workspace);mutate(bad);assert.equal(c.parseFreestyleWorkspace(JSON.stringify(bad)),null)}
})
