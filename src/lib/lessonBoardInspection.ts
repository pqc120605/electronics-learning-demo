import type {BoardModelManifest} from '../components/board/boardSceneTypes'

/** Use reviewed catalog overlays only for the exact reference already chosen by the lesson. */
export async function loadLessonBoardInspection(raw:BoardModelManifest,signal?:AbortSignal):Promise<BoardModelManifest>{
 signal?.throwIfAborted()
 const id=raw.id==='esp32-devkit-v1-30pin'?'esp32-devkit':raw.id
 const [{loadBoardCatalogModel},{getAnchoredAuxPins}]=await Promise.all([import('./boardCatalogModels'),import('./boardAuxConnectors')])
 signal?.throwIfAborted()
 const model=await loadBoardCatalogModel(id)
 signal?.throwIfAborted()
 if(!model||model.id!==raw.id||model.assetUrl!==raw.assetUrl||model.assetVersion!==raw.assetVersion||model.audit?.revision!==raw.audit?.revision)throw Error('Không tải được dữ liệu đúng phiên bản board đã chọn.')
 const pins=[...model.pins,...getAnchoredAuxPins(id,model.audit?.revision??'')]
 if(new Set(pins.map(pin=>pin.id)).size!==pins.length)throw Error('Dữ liệu chân bị trùng định danh; chưa mở bản tra cứu này.')
 return {...model,pins}
}
