import type {Plugin} from 'vite'
export function readEsp32CloneSourceEvidenceR22(input:string,root?:string,read?:(path:string)=>Buffer):Buffer
export function checkEsp32CloneSourceR22(root:string,read?:(path:string)=>Buffer):{
  approvalSha256:string
  evidenceFiles:number
  documentationAmendmentVerified:boolean
}
export function createEsp32CloneSourceGateR22():Plugin
