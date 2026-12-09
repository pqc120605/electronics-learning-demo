import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {readEsp32InspectionR19Source} from './esp32InspectionR19DocumentationSource.mjs'
const approval='df5e06417117b1966895d917dfb6d07f411ea1bee1f5d0d5190f194f50031873'
const proposal='docs/software/2026-12-01-esp32-clone-power-source-caveat-r22-proposal.json'
const sha=b=>createHash('sha256').update(b).digest('hex')
const historicalResearch='.tmp/agent-checks/clone-cp2102-power-source-research.json'
const durableResearch='docs/software/evidence/2026-12-01-clone-cp2102-power-source-research.json'
/** One exact historical research artifact moved to a durable location; CAD paths never remap. */
export function readEsp32CloneSourceEvidenceR22(input,root=process.cwd(),read=fs.readFileSync){
 if(input!==historicalResearch)return read(path.resolve(root,input))
 const archive=read(path.resolve(root,durableResearch))
 if(sha(archive)!=='23ea18470cf092f72598747db3661ca0d286b1f8ae03be6cc339f6eb89fbb25d')throw Error('R22 archived research source SHA mismatch')
 let temporary
 try{temporary=read(path.resolve(root,input))}catch(error){if(error?.code!=='ENOENT')throw error}
 if(temporary&&!Buffer.from(temporary).equals(archive))throw Error('R22 historical research source conflicts with durable SHA-locked archive')
 return archive
}
export function checkEsp32CloneSourceR22(root,read=fs.readFileSync){
 const source=p=>read(path.resolve(root,p)),bytes=source(proposal)
 if(sha(bytes)!==approval)throw Error('R22 source gate approved configuration SHA mismatch')
 const p=JSON.parse(bytes),dataset=JSON.parse(source('src/data/esp32CloneSourceCaveatR22.json'))
 const expected={id:p.id,revision:p.revision,approvalSha256:approval,target:p.target,evidence:p.evidence,manufacturer:p.manufacturer,boardEvidence:p.implementation.boardEvidence,featureUpdates:p.implementation.featureUpdates}
 if(JSON.stringify(dataset)!==JSON.stringify(expected))throw Error('R22 source gate dataset/configuration mismatch')
 for(const input of p.evidence)if(sha(readEsp32CloneSourceEvidenceR22(input.path,root,read))!==input.sha256)throw Error('R22 source gate SHA mismatch: '+input.path)
 readEsp32InspectionR19Source('assets/boards/esp32-devkit-v1-30pin/README.md',source)
 return {approvalSha256:approval,evidenceFiles:p.evidence.length,documentationAmendmentVerified:true}
}
/** Runs for Vite build only, before output; dev/preview services and public-release gates stay independent. */
export function createEsp32CloneSourceGateR22(){
 let root=process.cwd()
 return {name:'machmo-exact-clone-source-r22',apply:'build',enforce:'pre',
  configResolved(config){root=config.root},buildStart(){checkEsp32CloneSourceR22(root)}}
}
