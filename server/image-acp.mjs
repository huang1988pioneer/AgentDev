import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

export async function askWithImages({command,args,cwd,env,signal,model,prompt,images}){
  signal?.throwIfAborted();
  const child=spawn(command,args,{cwd,env,signal,windowsHide:true,stdio:['pipe','pipe','ignore']});
  const lines=createInterface({input:child.stdout});
  let sequence=0,reply='',closed=false;
  const pending=new Map();
  function stop(){
    closed=true;
    for(const call of pending.values())call.reject(Error('圖片請求已中斷。'));
    pending.clear();
  }
  child.on('error',stop);child.on('exit',stop);child.stdin.on('error',stop);
  const write=msg=>child.stdin.write(JSON.stringify({jsonrpc:'2.0',...msg})+'\n');
  lines.on('line',line=>{
    let m;try{m=JSON.parse(line)}catch{return}
    if(m.method==='session/update'){
      const u=m.params.update;
      if(u.sessionUpdate==='agent_message_chunk'&&u.content?.type==='text')reply+=u.content.text;
    }else if(m.method && m.id!=null){
      if(m.method==='session/request_permission') write({id:m.id,result:{outcome:{outcome:'cancelled'}}});
      else write({id:m.id,error:{code:-32601,message:'Unsupported client operation'}});
    }else if(pending.has(m.id)){
      const call=pending.get(m.id);pending.delete(m.id);
      if(m.error)call.reject(Error(String(m.error.message).slice(0,350)));else call.resolve(m.result);
    }
  });
  function rpc(method,params){
    if(closed)return Promise.reject(Error('官方工具已離線。'));
    return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});write({id,method,params});});
  }
  const timeout=setTimeout(()=>{stop();child.kill()},180000);
  try{
    const init=await rpc('initialize',{protocolVersion:1,clientCapabilities:{}});
    if(!init.agentCapabilities?.promptCapabilities?.image)throw Error('此版本的官方工具不支援圖片。');
    if(command==='grok')await rpc('authenticate',{methodId:'cached_token',_meta:{headless:true}});
    const {sessionId,models}=await rpc('session/new',{cwd,mcpServers:[]});
    if(models?.currentModelId!==model)await rpc('session/set_model',{sessionId,modelId:model});
    const blocks=images.map(({mimeType,data})=>({type:'image',mimeType,data}));
    await rpc('session/prompt',{sessionId,prompt:[{type:'text',text:prompt},...blocks]});
    if(/^\s*(?:⚠\s*)?(?:Individual quota reached|Grok Build usage balance exhausted)/i.test(reply))throw Error('供應商回報目前可用額度已耗盡。');
    if(!reply.trim())throw Error('供應商未回傳圖片分析，請檢查模型與額度。');
    return reply.trim();
  }finally{clearTimeout(timeout);lines.close();child.kill();}
}
