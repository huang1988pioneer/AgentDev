import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import './style.css';
import History from './History';
import AttachmentPicker,{readAttachment,Attachment} from './AttachmentPicker';
const OfficialTerminal=React.lazy(()=>import('./Terminal'));

const services={chatgpt:['ChatGPT','Codex','◎'],claude:['Claude','Claude Code','✳'],grok:['Grok','Grok Build','∕'],gemini:['Gemini','Antigravity','✦']};
const keys=Object.keys(services);
function Mark({id}){return <span className={'mark '+id} aria-hidden="true">{services[id][2]}</span>}
function App(){
 const terminal=new URLSearchParams(location.search).get('terminal');
 if(['grok','claude'].includes(terminal))return <div className="standalone"><OfficialTerminal id={terminal} resume={new URLSearchParams(location.search).get('resume')==='1'}/></div>;
 return <Desk/>;
}
function Desk(){
 const [id,choose]=useState('chatgpt'),[catalog,setCatalog]=useState({}),[selection,setSelection]=useState({}),[logs,setLogs]=useState({}),[drafts,setDrafts]=useState({}),[sending,setSending]=useState(false),[refreshing,setRefreshing]=useState(false),[error,setError]=useState(''),[open,setOpen]=useState(false);
 const [photos,setPhotos]=useState({}),[reading,setReading]=useState(false);
 const photo=photos[id];
 const [chatMode,setChatMode]=useState('chat');
 const mode=id==='chatgpt'?chatMode:'chat';
 const setPhoto=value=>setPhotos(all=>({...all,[id]:value}));
 const attach=async file=>{setReading(true);try{setPhoto(await readAttachment(file));setError('')}catch(e){setError(e.message)}finally{setReading(false)}};
 const sessionIds=useRef({});
 const [showHistory,setShowHistory]=useState(false),[resumeClaude,setResumeClaude]=useState(false);
 const restore=s=>{sessionIds.current[s.provider]=s.id;select(s.provider);setLogs(all=>({...all,[s.provider]:s.messages}));setSelection(all=>({...all,[s.provider]:s.model}));setDrafts(all=>({...all,[s.provider]:''}));setPhotos(all=>({...all,[s.provider]:null}));setShowHistory(false)};
 const end=useRef(null),input=useRef(null);
 const load=async(key,refresh=false)=>{
   try{
     const r=await fetch('/api/providers/'+key+(refresh?'?refresh=1':''));if(!r.ok)throw Error();
     const data=await r.json();setCatalog(all=>({...all,[key]:data}));
   }catch{setCatalog(all=>({...all,[key]:{ready:false,models:[],quotas:[],detail:'無法連線至本機服務，請確認後端已啟動。'}}))}
 };
 useEffect(()=>{keys.forEach(k=>load(k))},[]);
 const state=catalog[id],model=state?.models.find(m=>m.id===selection[id])?.id||state?.models[0]?.id||'',messages=logs[id]||[],draft=drafts[id]||'';
 useEffect(()=>{end.current?.scrollIntoView({block:'nearest'})},[logs,sending,id]);
 const select=key=>{choose(key);setOpen(false);setResumeClaude(false);setError('')};
 const edit=value=>setDrafts(all=>({...all,[id]:value}));
 const refresh=async()=>{setRefreshing(true);await load(id,true);setRefreshing(false)};
 const send=async()=>{
   if((!draft.trim()&&!photo)||sending||reading||!model)return;
   const history=[...messages,{role:'user',content:draft.trim(),...photo,mode}];
   setLogs(all=>({...all,[id]:history}));
   edit('');setPhoto(null);
   setSending(true);setError('');
   try{
     const r=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId:sessionIds.current[id]??=crypto.randomUUID(),provider:id,model,messages:history})});
     const data=await r.json();if(!r.ok)throw Error(data.error);
     setLogs(all=>({...all,[id]:[...history,data.message??{role:'assistant',content:data.reply}]}));
   }catch(e){
     setLogs(all=>({...all,[id]:messages}));
     edit(draft);setPhoto(photo);
     setError(e.message);
   }
   finally{setSending(false);load(id,true)}
 };
 const cli=id==='claude';
 return <div className="desk"><aside><div className="brand"><span className="logo">∿</span>Echo Desk</div><div className="rule"/><div className="caption">服務供應商</div><nav>{keys.map(k=><button key={k} disabled={sending||reading} aria-pressed={id===k} className={'provider '+(id===k?'active':'')} onClick={()=>select(k)}><Mark id={k}/><span>{services[k][0]}<small>{services[k][1]}</small></span><b>›</b></button>)}</nav><footer><i/> 本機工作區</footer></aside>
 {showHistory&&<History onClose={()=>setShowHistory(false)} onOpen={restore} onClaude={()=>{select('claude');setShowHistory(false);setResumeClaude(true);setOpen(true)}}/>}<main><header className="top"><span>工作區 <em>/</em> <strong>{services[id][0]}</strong></span><div className="history-actions"><button disabled={sending||reading} onClick={()=>setShowHistory(true)}>歷史對話</button><button disabled={sending||reading||!messages.length} onClick={()=>{delete sessionIds.current[id];setLogs(all=>({...all,[id]:[]}));setError('')}}>＋ 新對話</button></div></header>
 <div className="work"><div className="meta"><div><label htmlFor="model">目前模型</label>{cli?<b>Claude Code · /model</b>:<select id="model" disabled={sending||!model} value={model} onChange={e=>setSelection(all=>({...all,[id]:e.target.value}))}>{!model&&<option>{state?'模型不可用':'正在讀取…'}</option>}{state?.models.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</select>}</div><div className="quota"><label>訂閱剩餘額度</label>{state?.quotas.length?state.quotas.map((q,i)=><div className="limit" key={i}><span>{q.label}</span><meter min="0" max="100" value={q.remaining}/><strong>{q.remaining}%</strong>{q.reset&&<small>{new Date(q.reset).toLocaleString('zh-TW',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})} 重置</small>}</div>):<small>{state?.detail||'正在查詢…'}</small>}
 {id==='grok'&&<a href="/?terminal=grok" target="_blank" rel="noreferrer">開啟額度查詢 ↗</a>}</div><button title="重新整理模型與額度" aria-label="重新整理模型與額度" className="refresh" disabled={refreshing||sending} onClick={refresh}>{refreshing?'更新中…':'更新模型與額度'}</button></div>
 {cli&&open?<OfficialTerminal key={resumeClaude?'resume':'chat'} id="claude" resume={resumeClaude}/>:<><div className="conversation" aria-live="polite">{!messages.length&&!sending?<div className="welcome"><div className="motif" aria-hidden="true"><i/><i/><i/><i/><i/><i/><i/></div><h1>開始與 {services[id][0]} 對話</h1><p>{cli?'開啟官方終端，使用你的 Claude 訂閱。':'選擇模型，輸入第一則訊息。'}</p>{cli?<button className="primary" onClick={()=>setOpen(true)}>開啟 Claude Code ↗</button>:<div className="suggest">{['幫我整理想法','解釋一段程式碼','一起規劃專案'].map(s=><button key={s} onClick={()=>{edit(s+'：');input.current?.focus()}}>{s} ↗</button>)}</div>}</div>:messages.map((m,i)=><article key={i} className={m.role}><h4>{m.role==='user'?'你':services[id][0]}</h4>{m.file&&<Attachment file={m.file}/ >}{m.image&&<img className="chat-image" alt="已送出的圖片" src={m.image}/>}<div>{m.content}</div>{m.sources?.length>0&&<ul>{m.sources.map(s=><li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a></li>)}</ul>}</article>)}
 {sending&&<p>{mode==='research'?'正在規劃子題、搜尋並整理報告…':mode==='generate'?'正在製作圖片…':'等待 '+services[id][0]+' 回覆…'}</p>}<div ref={end}/></div>
 {!cli&&<div className="compose">{reading&&<p>正在讀取附件…</p>}{error&&<p role="alert">{error}</p>}{state&&!state.ready&&<p>登入指令 <code>{state.login}</code></p>}<div className="attachments">{id==='chatgpt'&&<select aria-label="回覆模式" value={mode} disabled={sending} onChange={e=>setChatMode(e.target.value)}><option value="chat">一般對話</option><option value="search">網頁搜尋</option><option value="research">深度研究</option><option value="generate">製作圖片</option></select>}<AttachmentPicker disabled={sending||reading} onFile={attach}/>{photo&&<>{photo.image?<img src={photo.image} alt="待送出的圖片"/>:<span>{photo.file.name}{photo.file.id.endsWith('.mp4')?' · 取樣畫面分析':''}</span>}<button onClick={()=>setPhoto(null)}>移除附件</button></>}</div><div className="entry"><textarea onPaste={e=>{const file=e.clipboardData.files[0];if(file&&!reading){e.preventDefault();attach(file)}}} ref={input} aria-label="輸入訊息" placeholder={'傳訊息給 '+services[id][0]+'…'} value={draft} disabled={sending} onChange={e=>edit(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&e.keyCode!==229){e.preventDefault();send()}}}/><button aria-label="送出訊息" disabled={(!draft.trim()&&!photo)||reading||sending||!model} onClick={send}>↑</button></div><small>Enter 送出 · Shift + Enter 換行</small></div>}</>}</div></main></div>
}
createRoot(document.getElementById('root')).render(<React.Suspense fallback={<p>正在載入官方終端…</p>}><App/></React.Suspense>);
