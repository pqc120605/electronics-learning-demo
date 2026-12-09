import type {BoardModelManifest} from './boardSceneTypes'

type PinFlowExplorerProps={
 manifest:BoardModelManifest;selectedPinId:string;onSelectPin:(pinId:string)=>void
 activeFlowId:string;onSelectFlow:(flowId:string)=>void
}

export function PinFlowExplorer({manifest,selectedPinId,onSelectPin,activeFlowId,onSelectFlow}:PinFlowExplorerProps){
 const selectedFlow=manifest.signalFlows.find(flow=>flow.id===activeFlowId)??manifest.signalFlows[0]
 const groups=new Map<string,{title:string;pins:BoardModelManifest['pins']}>()
 for(const pin of manifest.pins){
  const title=pin.headerReference??(pin.side==='left'?'Hàng chân bên trái':pin.side==='right'?'Hàng chân bên phải':'Tên chân tham chiếu'),key=pin.side+':'+title
  const group=groups.get(key)
  if(group)group.pins.push(pin);else groups.set(key,{title,pins:[pin]})
 }
 return <section className="pin-flow-explorer" aria-label="Tra cứu chân và luồng hoạt động">
  <div className="pin-flow-heading"><div><p className="eyebrow">PINOUT &amp; LUỒNG TÍN HIỆU</p><h3>Hiểu chân trước khi nối mạch</h3></div><p>Chọn một chân để xem vai trò. Luồng hoạt động mẫu, nếu có, được trình bày riêng bên cạnh.</p></div>
  <div className="pin-explorer-grid">
   <div className="pinout-card">
    <div className="pinout-title"><strong>Danh sách {manifest.pins.length} chân tham chiếu</strong><span>Chọn chân để xem chức năng</span></div>
    <div role="group" className="pinout-columns" aria-label="Tất cả nhóm chân tham chiếu">{[...groups].map(([key,group])=><div role="group" className="pinout-column" key={key} aria-label={group.title}>
     <h4>{group.title}</h4>{[...group.pins].sort((a,b)=>a.side==='reference'?a.position-b.position:b.position-a.position).map(pin=><button key={pin.id} data-board-pin-id={pin.id} type="button" className={`pinout-item ${selectedPinId===pin.id?'pinout-item-active':''} ${selectedFlow?.relatedPinIds.includes(pin.id)?'pinout-item-flow-related':''}`} onClick={()=>onSelectPin(pin.id)} aria-pressed={selectedPinId===pin.id}>
      <span>{pin.label}</span><small>{pin.gpio===undefined?(pin.functions[0]??pin.technicalRole):`GPIO${pin.gpio}`}</small>
      {(pin.inspectionOnly||pin.catalog&&pin.catalog.status!=='named')&&<span>Chỉ tra cứu</span>}
      {pin.headerReference&&<span className="sr-only"> {pin.headerReference}{pin.padNumber?' chân '+pin.padNumber:''}</span>}
     </button>)}
    </div>)}</div>
    <p className="pinout-caveat">{manifest.pinPicking===false?'Danh sách này giải thích tên và chức năng; chưa xác nhận vị trí vật lý trên model. ':''}Danh sách của model tham chiếu, chưa chứng minh đủ mọi tiếp điểm vật lý. Đối chiếu đúng phiên bản board và datasheet trước khi đấu thật. Chọn chân ở đây chỉ tra cứu, không tạo dây hoặc chạy firmware.</p>
   </div>
   <div className="signal-flow-card">
    <div className="pinout-title"><strong>Luồng hoạt động</strong><span>Chọn chủ đề</span></div>
    {selectedFlow?<>
     <div role="group" className="flow-tabs" aria-label="Chủ đề luồng tín hiệu">{manifest.signalFlows.map(flow=><button key={flow.id} type="button" aria-pressed={selectedFlow.id===flow.id} className={selectedFlow.id===flow.id?'flow-tab-active':''} onClick={()=>onSelectFlow(flow.id)}>{flow.title}</button>)}</div>
     <article className="flow-content"><h4>{selectedFlow.title}</h4><p>{selectedFlow.summary}</p><ol>{selectedFlow.steps.map((step,index)=><li key={step}><span>{String(index+1).padStart(2,'0')}</span>{step}</li>)}</ol><p className="flow-note">{selectedFlow.note}</p><div role="group" className="flow-related-pins" aria-label="Chân liên quan đến luồng này">{selectedFlow.relatedPinIds.map(id=>{const pin=manifest.pins.find(item=>item.id===id);return pin&&<button key={id} type="button" aria-pressed={selectedPinId===id} onClick={()=>onSelectPin(id)}>{pin.label}{pin.gpio===undefined?'':` · GPIO${pin.gpio}`}</button>})}</div></article>
    </>:<p role="status">Chưa có luồng tín hiệu mẫu cho board này. Bạn vẫn chọn được từng chân để tra cứu thông tin đã có.</p>}
   </div>
  </div>
 </section>
}
