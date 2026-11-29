import React,{useRef,useState} from 'react';

export default function PreviewImage({src,alt}){
  const dialog=useRef(null);
  const [visible,setVisible]=useState(false),[original,setOriginal]=useState(false);
  function open(){
    setOriginal(false);
    setVisible(true);
    dialog.current.showModal();
  }
  return <>
    <button type="button" className="image-trigger" aria-label={'放大預覽：'+alt} onClick={open}>
      <img className="chat-image" src={src} alt={alt}/>
    </button>
    <dialog className="image-preview" ref={dialog} aria-label="圖片預覽" onClose={()=>setVisible(false)}
      onClick={event=>{if(event.target===dialog.current)dialog.current.close()}}>
      {visible&&<div className="preview-frame">
        <header><span>{alt}</span><button type="button" onClick={()=>setOriginal(!original)}>{original?'符合視窗':'原始大小'}</button>
          <button type="button" onClick={()=>dialog.current.close()}>關閉</button></header>
        <div className={'preview-image-area'+(original?' original':'')}><img src={src} alt={alt}/></div>
      </div>}
    </dialog>
  </>;
}
