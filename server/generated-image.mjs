import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {readdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {saveAsset} from './files.mjs';

export async function generateImage(command,args,{cwd,env,input,signal,timeout}){
  const child=spawn(command,args,{cwd,env,signal,timeout,windowsHide:true,stdio:['pipe','pipe','ignore']});
  const lines=createInterface({input:child.stdout});
  let thread;
  lines.on('line',line=>{
    if(thread || !line.startsWith('{'))return;
    let event;
    try{event=JSON.parse(line)}catch{return}
    if(event.type==='thread.started' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(event.thread_id)){
      thread=event.thread_id;
      // Later JSON events may contain the entire image. The PNG is written on disk.
      lines.close();
      child.stdout.resume();
    }
  });
  const finished=new Promise((resolve,reject)=>{
    child.once('error',reject);
    child.once('close',resolve);
  });
  child.stdin.on('error',()=>{});
  child.stdin.end(input);
  const code=await finished;
  if(!thread)throw Error('無法取得本次產圖工作階段，請確認 Codex 已登入。');
  const dir=join(env.CODEX_HOME||join(homedir(),'.codex'),'generated_images',thread);
  const entries=await readdir(dir,{withFileTypes:true}).catch(error=>{
    if(error.code==='ENOENT')return [];
    throw error;
  });
  const png=entries.find(entry=>entry.isFile()&&entry.name.endsWith('.png'));
  if(!png)throw Error(code===0?'本次沒有產生圖片，請確認模型支援產圖並檢查帳戶額度。':'產圖工作中斷，尚未收到圖片。');
  const bytes=await readFile(join(dir,png.name));
  if(bytes.length<20 || !bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')) ||
     !bytes.subarray(-12).equals(Buffer.from('0000000049454e44ae426082','hex')))throw Error('產圖檔案不完整，請重新製作圖片。');
  return {text:'已製作圖片。',file:await saveAsset(bytes,'echo-image.png',true)};
}
