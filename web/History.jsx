import React,{useEffect,useRef,useState} from 'react';
import Message from './Message';

function Dialog({className,label,onClose,children}){
  const ref=useRef(null);
  useEffect(()=>{const el=ref.current;el.showModal();return ()=>el.close()},[]);
  return <dialog ref={ref} className={className} aria-label={label} onCancel={onClose}>{children}</dialog>;
}

export default function History({provider,name,active,onOpen,jobs,onJob,mobileOpen,onClose}){
  const [query,setQuery]=useState(''),[offset,page]=useState(0),[data,setData]=useState(null);
  const [error,setError]=useState(''),[opening,setOpening]=useState(false),[preview,setPreview]=useState(null);
  const [revision,refresh]=useState(0);
  const detailRequest=useRef(null);
  const visibleJobs=jobs.filter(([,s])=>[s.model,s.failed?.draft,...(s.messages??[]).map(m=>m.content)].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  useEffect(()=>()=>detailRequest.current?.abort(),[]);
  useEffect(()=>{
    const focus=()=>refresh(n=>n+1);
    window.addEventListener('focus',focus);return ()=>window.removeEventListener('focus',focus);
  },[]);
  useEffect(()=>{
    if(provider==='claude')return;
    const controller=new AbortController();setError('');setData(null);
    const timer=setTimeout(async()=>{
      try{
        const params=new URLSearchParams({provider,q:query,offset});
        const r=await fetch('/api/sessions?'+params,{signal:controller.signal});
        if(!r.ok)throw Error('無法讀取歷史對話。');
        const result=await r.json();
        if(!controller.signal.aborted)setData(result);
      }catch(e){if(!controller.signal.aborted)setError(e.message)}
    },120);
    return ()=>{clearTimeout(timer);controller.abort()};
  },[provider,query,offset,jobs.length,revision,mobileOpen]);
  async function open(id,previewOnly){
    const controller=new AbortController();detailRequest.current=controller;setOpening(true);setError('');
    try{
      const r=await fetch('/api/sessions/'+id,{signal:controller.signal});
      if(!r.ok)throw Error('無法開啟對話。');
      const record=await r.json();
      if(previewOnly)setPreview(record);else onOpen(record);
    }catch(e){if(!controller.signal.aborted)setError(e.message)}
    finally{if(!controller.signal.aborted)setOpening(false)}
  }
  const items=(data?.items??[]).filter(s=>!visibleJobs.some(([key])=>key===s.id));
  const list=<>
    <header><h2>{name} 歷史對話</h2>{mobileOpen&&<button onClick={onClose}>關閉</button>}</header>
    {provider==='claude'?<a className="official-history" href="/?terminal=claude&resume=1" target="_blank" rel="noreferrer">在官方終端選擇對話 ↗</a>:<>
    <input type="search" aria-label={'搜尋 '+name+' 歷史對話'} placeholder="搜尋對話" value={query} onChange={e=>{page(0);setQuery(e.target.value)}}/>
    {error&&<p role="alert">{error} <button onClick={()=>refresh(n=>n+1)}>重試</button></p>}
    <ul>{visibleJobs.map(([key,s])=><li key={key}><button className="session-name" aria-current={key===active?'true':undefined} onClick={()=>onJob(key,s.provider)}>{s.failed?.draft||s.messages?.at(-1)?.content||'附件對話'}<small>{s.pending?'處理中':'傳送失敗'}</small></button></li>)}
    {items.map(s=><li key={s.id} className="saved-session" aria-current={s.id===active?'true':undefined}>
      {s.generatedImage&&<a href={'/api/files/'+s.generatedImage} target="_blank" rel="noreferrer" aria-label="開啟產生的圖片"><img alt="產生的圖片" loading="lazy" src={'/api/files/'+s.generatedImage}/></a>}
      <div><button className="session-name" title={s.title} disabled={opening} onClick={()=>open(s.id,false)}>{s.title}</button>
      <div className="session-info"><small title={s.model}>{s.model}</small><button title={new Date(s.updated).toLocaleString('zh-TW')} disabled={opening} onClick={()=>open(s.id,true)}>{s.messageCount??''} 則訊息</button></div></div>
    </li>)}</ul>
    {!data&&!error&&<p>讀取中…</p>}{data&&!items.length&&!visibleJobs.length&&<p>{query?'找不到符合的對話。':'尚無對話紀錄。'}</p>}
    {(offset>0||data?.next!=null)&&<div className="history-pages">{offset>0&&<button onClick={()=>page(offset-30)}>上一頁</button>}{data?.next!=null&&<button onClick={()=>page(data.next)}>下一頁</button>}</div>}
    </>}
  </>;
  return <>{mobileOpen?<Dialog className="provider-history history-drawer" label={name+' 歷史對話'} onClose={onClose}>{list}</Dialog>:
    <section className="provider-history history-inline" aria-label={name+' 歷史對話'}>{list}</section>}
    {preview&&<Dialog className="history" label="對話內容" onClose={()=>setPreview(null)}>
      <header><h2>對話內容</h2><button onClick={()=>setPreview(null)}>關閉</button></header>
      <p>{name} · {preview.model} · {preview.messages.length} 則訊息</p>
      <div className="history-transcript">{preview.messages.map((message,i)=><Message key={i} message={message} provider={name}/>)}</div>
      <footer><button onClick={()=>setPreview(null)}>返回清單</button><span/><button onClick={()=>{setPreview(null);onOpen(preview)}}>繼續對話</button></footer>
    </Dialog>}
  </>;
}
