import fs from 'node:fs'
import{createHash}from'node:crypto'
const live='assets/boards/esp32-devkit-v1-30pin/README.md'
const archive='docs/software/evidence/2026-12-01-clone-readme-r19-original.md'
const amendment='docs/software/evidence/2026-12-01-clone-readme-r22-append.md'
const proposal='docs/software/2026-12-01-esp32-clone-power-source-caveat-r22-proposal.json'
const sha=b=>createHash('sha256').update(b).digest('hex')
/** Preserve historical R19 bytes only after checking the entire approved R22 documentation amendment. */
export function readEsp32InspectionR19Source(path,read=fs.readFileSync){
 if(path!==live)return read(path)
 const original=read(archive),append=read(amendment),config=read(proposal),current=read(live)
 if(sha(original)!=='19ab57a5de9c7be843e631cec63b54bb162f3f24af5df0733a6e88e85ef27f52'
  ||sha(append)!=='ead72476f117e05c892cc6a573659e0b1d3576741f7163e548c2c6e3dc81a255'
  ||sha(config)!=='df5e06417117b1966895d917dfb6d07f411ea1bee1f5d0d5190f194f50031873'
  ||!Buffer.from(current).equals(Buffer.concat([original,append])))throw Error('R19/R22 documentation source SHA/hash mismatch')
 return original
}
