import {readdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {saveAsset} from './files.mjs';

export function searchEvidence(events){
  const found=new Map();
  for(const event of events){
    const item=event.item;
    if(event.type!=='item.completed'||item?.type!=='web_search')continue;
    for(const result of item.results??[]){
      if(/^https?:\/\//i.test(result.url))found.set(result.url,{url:result.url,title:result.title||result.url});
    }
    if(/^https?:\/\//i.test(item.action?.url))found.set(item.action.url,{url:item.action.url,title:item.action.url});
  }
  return [...found.values()];
}
export async function codexMode(mode,conversation,invoke){
  async function search(task){
    const {events,text}=await invoke(task,{search:true});
    const sources=searchEvidence(events);
    if(!sources.length)throw Error('本次搜尋未取得可查證的網頁來源，請稍後重試。');
    const cited=sources.filter(s=>text.includes(s.url));
    return {text,sources:(cited.length?cited:sources).slice(0,8)};
  }
  const citation='使用即時網頁搜尋，優先採用第一手來源。引用處附來源的完整 URL。';
  if(mode==='search')return search(citation+'\n'+conversation);
  if(mode==='research'){
    const plan=await invoke('把使用者最後的研究問題拆成兩個互補的可搜尋子題。只輸出 JSON 字串陣列。不要搜尋。\n'+conversation,{});
    let questions;try{questions=JSON.parse(plan.text.trim().replace(/^```(?:json)?\s*|\s*```$/g,''));}catch{}
    if(!Array.isArray(questions)||questions.length!==2||questions.some(q=>typeof q!=='string'||!q.trim()))questions=['主要證據與最新資料','交叉驗證、限制與相反證據'];
    const notes=[];
    for(const q of questions)notes.push(await search(citation+'\n'+conversation+'\n獨立檢索這個子題：'+q));
    const {text}=await invoke('根據以下研究筆記作答，包含結論、各子題證據、分歧與限制。保留與主張相符的完整來源網址。不要編造來源。\n'+conversation+'\n'+JSON.stringify(notes),{});
    return {text,sources:[...new Map(notes.flatMap(n=>n.sources).map(s=>[s.url,s])).values()]};
  }
  const {events}=await invoke('使用原生 image_generation 工具製作一張圖片，依照最後一則使用者訊息以及附圖生成。完成後只簡短確認。\n'+conversation,{generate:true});
  const thread=events.find(e=>e.type==='thread.started')?.thread_id;
  if(!/^[0-9a-f-]{36}$/i.test(thread??''))throw Error('無法取得本次產圖工作階段。');
  const dir=join(process.env.CODEX_HOME||join(homedir(),'.codex'),'generated_images',thread);
  const entries=await readdir(dir,{withFileTypes:true}).catch(()=>[]);
  const file=entries.find(f=>f.isFile()&&f.name.endsWith('.png'));
  if(!file)throw Error('本次沒有產生圖片，請確認模型支援產圖並檢查帳戶額度。');
  const asset=await saveAsset(await readFile(join(dir,file.name)),'echo-image.png',true);
  return {text:'已製作圖片。',file:asset};
}
