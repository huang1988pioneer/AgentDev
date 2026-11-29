import React,{useEffect,useRef,useState} from 'react';

export default function History({onClose,onOpen,onClaude}){
  const dialog=useRef(null);
  const [query,setQuery]=useState(''),[offset,page]=useState(0),[data,setData]=useState(null),[error,setError]=useState(''),[opening,setOpening]=useState(false);
  useEffect(()=>{dialog.current.showModal()},[]);
  useEffect(()=>{
    const controller=new AbortController();setError('');setData(null);
    const timer=setTimeout(async()=>{
      try{
        const params=new URLSearchParams({q:query,offset});
        const r=await fetch('/api/sessions?'+params,{signal:controller.signal});
        if(!r.ok)throw Error('無法讀取歷史對話。');
        setData(await r.json());
      }catch(e){if(!controller.signal.aborted)setError(e.message)}
    },150);
    return ()=>{clearTimeout(timer);controller.abort()};
  },[query,offset]);
  async function open(id){
    setOpening(true);
    try{
      const r=await fetch('/api/sessions/'+id);
      if(!r.ok)throw Error('無法開啟對話。');
      onOpen(await r.json());
    }catch(e){setError(e.message);setOpening(false)}
  }
  return <dialog className="history" ref={dialog} onCancel={onClose} aria-labelledby="history-title">
    <header><h2 id="history-title">歷史對話</h2><button onClick={onClose}>關閉</button></header>
    <input type="search" aria-label="搜尋歷史對話" placeholder="搜尋訊息、標題、模型或服務供應商" autoFocus value={query} onChange={e=>{page(0);setQuery(e.target.value)}}/>
    {error?<p role="alert">{error}</p>:!data?<p>讀取中…</p>:!data.items.length?<p>{query?'找不到符合的對話。':'完成第一段對話後，會顯示在這裡。'}</p>:
    <ul>{data.items.map(s=><li key={s.id}><button disabled={opening} onClick={()=>open(s.id)}><strong>{s.title}</strong><small>{s.provider} · {s.model} · {new Date(s.updated).toLocaleString('zh-TW')}</small></button></li>)}</ul>}
    <footer><button disabled={opening} onClick={onClaude}>Claude Code 歷史對話 ↗</button><span/>{offset>0&&<button onClick={()=>page(offset-30)}>上一頁</button>}{data?.next!=null&&<button onClick={()=>page(data.next)}>下一頁</button>}</footer>
  </dialog>;
}
