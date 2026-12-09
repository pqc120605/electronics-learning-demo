import fs from 'node:fs'
import {createHash} from 'node:crypto'
const file='docs/software/2026-11-30-xiao-s3-header-registration-r13-proposal.json',bytes=fs.readFileSync(file),sha=b=>createHash('sha256').update(b).digest('hex').toUpperCase(),approved='ED1AEBAB88E901BD517AF65558F639AA7481E6093A0F94718BF683B0959CD8D0'
if(sha(bytes)!==approved)throw Error('R13 approval mismatch')
const plan=JSON.parse(bytes);for(const source of plan.sources)if(sha(fs.readFileSync(source.path))!==source.sha256.toUpperCase())throw Error('R13 source changed '+source.path)
if(plan.assignments.length!==14||new Set(plan.assignments.map(p=>p.pinId)).size!==14||plan.assignments.some(p=>p.maxRegistrationErrorMm>.00001))throw Error('Invalid exact reference targets')
const value={revision:plan.id,approvalSha256:approved,boardId:plan.target.boardId,assignments:plan.assignments,seating:plan.seating,limits:plan.unresolvedExcluded},out='src/data/xiaoS3PinCorrectionR13.json',expected=JSON.stringify(value,null,2)+'\n'
if(process.argv.includes('--verify-only')){if(fs.readFileSync(out,'utf8')!==expected)throw Error('R13 derived data changed')}else fs.writeFileSync(out,expected)
console.log(JSON.stringify({out,sha256:sha(Buffer.from(expected)),verifiedOnly:process.argv.includes('--verify-only'),newGeometry:false}))
