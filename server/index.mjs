import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { assetPath, upload, serveAsset, readAttachment } from './files.mjs';
import { parseImage } from './images.mjs';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { WebSocketServer } from 'ws';
import { openOfficialTerminal } from './official-terminal.mjs';
import { openHistory } from './history.mjs';
import { providers, info, chat, validateChat } from './providers.mjs';

const history=openHistory(process.env.ECHO_DESK_HISTORY_DB);
const port = Number(process.env.ECHO_DESK_PORT || 4321);
const localHost = req => ['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host);
const sameOrigin = req => req.headers.origin === 'http://'+req.headers.host;
const sockets = new WebSocketServer({noServer:true,maxPayload:6*1024*1024});
const json = (res,status,data) => {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(data));
};
const server = http.createServer(async (req,res) => {
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  if (!localHost(req) || (req.headers.origin && !sameOrigin(req)) || req.headers['sec-fetch-site']==='cross-site') return json(res,403,{error:'僅供本機工作區使用。'});
  const url = new URL(req.url,'http://localhost');
  try {
    if(req.method==='POST' && url.pathname==='/api/files'){
      if(req.headers['content-type']!=='application/octet-stream')return json(res,415,{error:'請使用二進位檔案格式。'});
      return json(res,201,await upload(req,url));
    }
    if(req.method==='GET' && url.pathname.startsWith('/api/files/'))return await serveAsset(url.pathname.slice(11),req,res);
    if(req.method==='GET' && url.pathname==='/api/sessions')return json(res,200,history.search(url.searchParams.get('q')??'',url.searchParams.get('offset'),url.searchParams.get('provider')??''));
    if(req.method==='GET' && url.pathname.startsWith('/api/sessions/')){
      const record=history.detail(url.pathname.slice('/api/sessions/'.length));return json(res,record?200:404,record??{error:'找不到這個對話。'});
    }
    if (req.method==='GET' && url.pathname.startsWith('/api/providers/')) {
      const id=url.pathname.split('/').at(-1);
      if (Object.hasOwn(providers,id)) return json(res,200,await info(id,url.searchParams.has('refresh')));
    }
    if (req.method==='POST' && url.pathname==='/api/chat') {
      if (req.headers['content-type']?.split(';')[0]!=='application/json') return json(res,415,{error:'請使用 JSON。'});
      const chunks=[];
      let bytes=0;
      for await (const chunk of req) {
        bytes+=chunk.length;
        if(bytes>24*1024*1024) return json(res,413,{error:'對話太長，請開始新對話。'});
        chunks.push(chunk);
      }
      const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      validateChat(body);
      const controller=new AbortController();
      // Finish saving an image even if the user reloads or closes the page.
      if(body.messages.at(-1).mode!=='generate')res.on('close',()=>controller.abort());
      const result=await history.turn(body,()=>chat(body,controller.signal));
      if(!res.destroyed)json(res,200,result);
      return;
    }
    if(req.method==='GET' && (url.pathname==='/' || /^\/assets\/[\w.-]+$/.test(url.pathname))) {
      const path=url.pathname==='/' ? '/index.html' : url.pathname;
      const data=await readFile(new URL('../dist'+path,import.meta.url));
      const mime=path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.png')?'image/png':'text/html';
      res.writeHead(200,{'Content-Type':mime+'; charset=utf-8'});return res.end(data);
    }
    json(res,404,{error:'找不到頁面。'});
  } catch(e) { if (!res.destroyed) json(res,e.status??400,{error:e.message}); }
});

server.on('upgrade',(req,socket,head)=>{
  // Browsers must prove the terminal was opened by the locally served application.
  const route=new URL(req.url,'http://localhost');
  const id=route.pathname.split('/').at(-1);
  if (!localHost(req) || !sameOrigin(req) || !['claude','grok'].includes(id) || route.pathname!=='/terminal/'+id) return socket.destroy();
  sockets.handleUpgrade(req,socket,head,async ws=>{
    let term;
    try {
      term=await openOfficialTerminal(id,route.searchParams.get('resume')==='1');
      if(ws.readyState!==ws.OPEN) {term.kill();return;}
      const send=obj=>{if(ws.readyState===ws.OPEN) ws.send(JSON.stringify(obj))};
      term.onData(data=>send({data}));
      term.onExit(()=>ws.close());
      const attached=new Set();
      ws.on('message',async raw=>{
        try {
          const {data,cols,rows,image,file}=JSON.parse(raw);
          if(file){
            const path=assetPath(file.id);
            if(file.id.endsWith('.mp4')){
              const {pages,text}=await readAttachment(file);
              if(attached.size+pages.length>24)throw Error('終端附件已達上限，請重新開啟。');
              const refs=[];
              for(const page of pages){
                const name='frame-'+randomUUID()+'.jpg',dest=join(homedir(),'.echo-desk','terminal',id,name);
                attached.add(dest);await writeFile(dest,page.bytes,{flag:'wx'});refs.push(page.label+' @'+name);
              }
              if(ws.readyState===ws.OPEN)term.write(text+' '+refs.join(' ')+' ');
            }else{
              const name='file-'+randomUUID()+'.'+file.id.split('.').at(-1),dest=join(homedir(),'.echo-desk','terminal',id,name);
              if(attached.size>=24)throw Error('終端附件已達上限。');
              attached.add(dest);await writeFile(dest,await readFile(path),{flag:'wx'});if(ws.readyState===ws.OPEN)term.write('@'+name+' ');
            }
            return;
          }
          if(image!=null){
            if(attached.size>=12)throw Error('本次終端的圖片已達上限，請重新開啟。');
            const img=parseImage(image),name='image-'+randomUUID()+'.'+img.type;
            const path=join(homedir(),'.echo-desk','terminal',id,name);
            attached.add(path);
            await writeFile(path,img.bytes,{flag:'wx'});
            if(ws.readyState===ws.OPEN)term.write('@'+name+' ');else await unlink(path).catch(()=>{});
            return;
          }
          if(typeof data==='string') term.write(data);
          else if(Number.isInteger(cols)&&Number.isInteger(rows)) term.resize(Math.min(300,Math.max(15,cols)),Math.min(120,Math.max(5,rows)));
        } catch(e) {send({error:e.message});}
      });
      ws.on('close',()=>{try{term.kill()}catch{} for(const path of attached)unlink(path).catch(()=>{});});
      ws.on('error',()=>ws.close());
      send({ready:true});
    } catch {
      if(ws.readyState===ws.OPEN) ws.send(JSON.stringify({data:'無法啟動官方 CLI。請先在主機安裝並登入。'}));
      ws.close();
    }
  });
});
server.listen(port,'127.0.0.1',()=>console.log('Echo Desk http://127.0.0.1:'+port));
