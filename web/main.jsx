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
function Elapsed({started}){
 const [now,setNow]=useState(Date.now);
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return ()=>clearInterval(timer)},[started]);
 const seconds=Math.max(0,Math.floor((now-started)/1000));
 return <span>{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</span>;
}
function Desk(){
 const [id,choose]=useState('chatgpt'),[catalog,setCatalog]=useState({}),[selection,setSelection]=useState({}),[refreshing,setRefreshing]=useState(false),[open,setOpen]=useState(false);
 const [active,setActive]=useState(()=>Object.fromEntries(keys.map(key=>[key,crypto.randomUUID()])));
 const [sessions,setSessions]=useState({});
 const sid=active[id],session=sessions[sid]??{},messages=session.messages??[],draft=session.draft??'',photo=session.photo;
 const sending=!!session.pending,reading=!!session.reading,error=session.error;
 const mode=id==='chatgpt'?(session.mode??'chat'):'chat';
 const update=(key,change)=>setSessions(all=>({...all,[key]:{...all[key],...change}}));
 const edit=value=>update(sid,{draft:value});
 const setPhoto=value=>update(sid,{photo:value});
 const attach=async file=>{
   update(sid,{reading:true});
   try{update(sid,{photo:await readAttachment(file),error:''})}
   catch(e){update(sid,{error:e.message})}
   finally{update(sid,{reading:false})}
 };
 const [showHistory,setShowHistory]=useState(false),[resumeClaude,setResumeClaude]=useState(false);
 const select=key=>{choose(key);setOpen(false);setResumeClaude(false)};
 const activate=(key,provider)=>{select(provider);setActive(all=>({...all,[provider]:key}));setShowHistory(false)};
 const restore=s=>{
   activate(s.id,s.provider);
   setSessions(all=>{
     const local=all[s.id];
     if(local?.pending||local?.failed||local?.messages?.length>s.messages.length)return all;
     return {...all,[s.id]:{...local,messages:s.messages,provider:s.provider}};
   });
   setSelection(all=>({...all,[s.provider]:s.model}));
 };
 const localJobs=Object.entries(sessions).filter(([,s])=>s.pending||s.failed);
 const end=useRef(null),input=useRef(null);
 const load=async(key,refresh=false)=>{
   try{
     const r=await fetch('/api/providers/'+key+(refresh?'?refresh=1':''));if(!r.ok)throw Error();
     const data=await r.json();setCatalog(all=>({...all,[key]:data}));
   }catch{setCatalog(all=>({...all,[key]:{ready:false,models:[],quotas:[],detail:'無法連線至本機服務，請確認後端已啟動。'}}))}
 };
 useEffect(()=>{keys.forEach(k=>load(k))},[]);
 const state=catalog[id],model=state?.models.find(m=>m.id===selection[id])?.id||state?.models[0]?.id||'';
 useEffect(()=>{end.current?.scrollIntoView({block:'nearest'})},[session.messages,sending,sid]);
 const refresh=async()=>{setRefreshing(true);await load(id,true);setRefreshing(false)};
 const send=async()=>{
   if((!draft.trim()&&!photo)||sending||reading||!model)return;
   const history=[...messages,{role:'user',content:draft.trim(),...photo,mode}];
   update(sid,{messages:history,provider:id,pending:{mode,started:Date.now()},draft:'',photo:null,error:'',failed:null});
   try{
     const r=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId:sid,provider:id,model,messages:history})});
     const data=await r.json();if(!r.ok)throw Error(data.error);
     update(sid,{messages:[...history,data.message??{role:'assistant',content:data.reply}],pending:null});
   }catch(e){
     setSessions(all=>{
       const current=all[sid];
       const occupied=current.draft||current.photo||current.reading;
       return {...all,[sid]:{...current,messages,pending:null,error:e.message,failed:{draft,photo,mode},...(occupied?{}:{draft,photo})}};
     });
   }
   finally{load(id,true)}
 };
 const cli=id==='claude';
 return <div className="desk"><aside><div className="brand"><span className="logo">∿</span>Echo Desk</div><div className="rule"/><div className="caption">服務供應商</div><nav>{keys.map(k=><button key={k} aria-pressed={id===k} className={'provider '+(id===k?'active':'')} onClick={()=>select(k)}><Mark id={k}/><span>{services[k][0]}<small>{services[k][1]}</small></span><b>›</b></button>)}</nav><footer><i/> 本機工作區</footer></aside>
 {showHistory&&<History jobs={localJobs} onJob={(key,provider)=>activate(key,provider)} onClose={()=>setShowHistory(false)} onOpen={restore} onClaude={()=>{select('claude');setShowHistory(false);setResumeClaude(true);setOpen(true)}}/>}<main><header className="top"><span>工作區 <em>/</em> <strong>{services[id][0]}</strong></span><div className="history-actions"><button onClick={()=>setShowHistory(true)}>歷史對話{localJobs.length>0?' · '+localJobs.length:''}</button><button disabled={cli||(!messages.length&&!error&&!draft&&!photo&&!reading)} onClick={()=>activate(crypto.randomUUID(),id)}>＋ 新對話</button></div></header>
 <div className="work"><div className="meta"><div><label htmlFor="model">目前模型</label>{cli?<b>Claude Code · /model</b>:<select id="model" disabled={!model} value={model} onChange={e=>setSelection(all=>({...all,[id]:e.target.value}))}>{!model&&<option>{state?'模型不可用':'正在讀取…'}</option>}{state?.models.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</select>}</div><div className="quota"><label>訂閱剩餘額度</label>{state?.quotas.length?state.quotas.map((q,i)=><div className="limit" key={i}><span>{q.label}</span><meter min="0" max="100" value={q.remaining}/><strong>{q.remaining}%</strong>{q.reset&&<small>{new Date(q.reset).toLocaleString('zh-TW',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})} 重置</small>}</div>):<small>{state?.detail||'正在查詢…'}</small>}
 {id==='grok'&&<a href="/?terminal=grok" target="_blank" rel="noreferrer">開啟額度查詢 ↗</a>}</div><button title="重新整理模型與額度" aria-label="重新整理模型與額度" className="refresh" disabled={refreshing} onClick={refresh}>{refreshing?'更新中…':'更新模型與額度'}</button></div>
 {cli&&open?<OfficialTerminal key={resumeClaude?'resume':'chat'} id="claude" resume={resumeClaude}/>:<><div className="conversation" aria-live="polite">{!messages.length&&!sending?<div className="welcome"><div className="motif" aria-hidden="true"><i/><i/><i/><i/><i/><i/><i/></div><h1>開始與 {services[id][0]} 對話</h1><p>{cli?'開啟官方終端，使用你的 Claude 訂閱。':'選擇模型，輸入第一則訊息。'}</p>{cli?<button className="primary" onClick={()=>setOpen(true)}>開啟 Claude Code ↗</button>:<div className="suggest">{['幫我整理想法','解釋一段程式碼','一起規劃專案'].map(s=><button key={s} onClick={()=>{edit(s+'：');input.current?.focus()}}>{s} ↗</button>)}</div>}</div>:messages.map((m,i)=><article key={i} className={m.role}><h4>{m.role==='user'?'你':services[id][0]}</h4>{m.file&&<Attachment file={m.file}/ >}{m.image&&<img className="chat-image" alt="已送出的圖片" src={m.image}/>}<div>{m.content}</div>{m.sources?.length>0&&<ul>{m.sources.map(s=><li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a></li>)}</ul>}</article>)}
 {sending&&<p>{session.pending.mode==='research'?'正在規劃子題、搜尋並整理報告…':session.pending.mode==='generate'?'正在製作圖片…':'等待 '+services[id][0]+' 回覆…'} <Elapsed started={session.pending.started}/> · 可切換或開新對話</p>}<div ref={end}/></div>
 {!cli&&<div className="compose">{reading&&<p>正在讀取附件…</p>}{error&&<p role="alert">{error} {session.failed&&(draft!==session.failed.draft||photo!==session.failed.photo)&&<button onClick={()=>update(sid,{draft:session.failed.draft,photo:session.failed.photo,mode:session.failed.mode})}>載入失敗的訊息</button>}</p>}{state&&!state.ready&&<p>登入指令 <code>{state.login}</code></p>}<div className="attachments">{id==='chatgpt'&&<select aria-label="回覆模式" value={mode} onChange={e=>update(sid,{mode:e.target.value})}><option value="chat">一般對話</option><option value="search">網頁搜尋</option><option value="research">深度研究</option><option value="generate">製作圖片</option></select>}<AttachmentPicker disabled={reading} onFile={attach}/>{photo&&<>{photo.image?<img src={photo.image} alt="待送出的圖片"/>:<span>{photo.file.name}{photo.file.id.endsWith('.mp4')?' · 取樣畫面分析':''}</span>}<button onClick={()=>setPhoto(null)}>移除附件</button></>}</div><div className="entry"><textarea onPaste={e=>{const file=e.clipboardData.files[0];if(file&&!reading){e.preventDefault();attach(file)}}} ref={input} aria-label="輸入訊息" placeholder={'傳訊息給 '+services[id][0]+'…'} value={draft} onChange={e=>edit(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&e.keyCode!==229){e.preventDefault();send()}}}/><button aria-label="送出訊息" disabled={(!draft.trim()&&!photo)||reading||sending||!model} onClick={send}>↑</button></div><small>Enter 送出 · Shift + Enter 換行</small></div>}</>}</div></main></div>
}
createRoot(document.getElementById('root')).render(<React.Suspense fallback={<p>正在載入官方終端…</p>}><App/></React.Suspense>);
