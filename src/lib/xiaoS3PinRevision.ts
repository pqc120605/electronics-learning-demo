import correction from '../data/xiaoS3PinCorrectionR13.json'
export const XIAO_S3='seeed-xiao-esp32-s3'
export const XIAO_S3_R13='MM-XIAO-S3-HEADER-REGISTRATION-R13'
export const XIAO_S3_R13_SHA=correction.approvalSha256
export const xiaoS3Correction=correction
export const r13Mapping={mappingRevision:XIAO_S3_R13,mappingSha256:XIAO_S3_R13_SHA} as const
export type S3Mapping={mappingRevision?:string;mappingSha256?:string}
export function isR13Mapping(value:S3Mapping|undefined){return value?.mappingRevision===XIAO_S3_R13&&value.mappingSha256===XIAO_S3_R13_SHA}
export function s3MappingIssue(value:S3Mapping){return (value.mappingRevision!==undefined||value.mappingSha256!==undefined)&&!isR13Mapping(value)}
export function xiaoS3DocIssue(doc:{parts:{type:string;boardProfile?:(S3Mapping & {boardId:string});boardSeat?:{profile:string;boardId?:string}}[]},boardId?:string){
 const board=doc.parts.find(p=>p.type==='board')
 if(boardId!==XIAO_S3&&board?.boardProfile?.boardId!==XIAO_S3&&board?.boardSeat?.boardId!==XIAO_S3)return undefined
 if(!isR13Mapping(board?.boardProfile)||(board?.boardSeat&&board.boardSeat.profile!==XIAO_S3_R13))return 'Ánh xạ XIAO S3 cũ: chỉ xem/xuất. Tạo bản sao R13, rà soát chân và vị trí cắm trước khi chấp nhận.'
}
