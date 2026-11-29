import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile,rename,unlink,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {join,extname,dirname} from 'node:path';
import {homedir} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';

const exec=promisify(execFile);
const root=join(process.env.ECHO_DESK_HISTORY_DB?dirname(process.env.ECHO_DESK_HISTORY_DB):join(homedir(),'.echo-desk'),'files');
const types={pdf:'application/pdf',txt:'text/plain',md:'text/markdown',mp4:'video/mp4',png:'image/png'};
const maxSize=64*1024*1024;
export function assetPath(id){
  if(typeof id!=='string'||!(/^[a-f0-9]{64}\.(pdf|txt|md|mp4|png)$/).test(id))throw Error('無效的附件。');
  return join(root,id);
}
export async function saveAsset(bytes,name,generated=false){
  const ext=extname(name).slice(1).toLowerCase();
  if(!Object.hasOwn(types,ext)||(ext==='png'&&!generated))throw Error('支援 PDF、TXT、MD 或 MP4。');
  if(!bytes.length||bytes.length>(ext==='mp4'?maxSize:16*1024*1024))throw Error('文件上限 16 MiB，MP4 上限 64 MiB，檔案不能為空。');
  if(ext==='pdf'&&!bytes.subarray(0,1024).includes('%PDF-')||ext==='mp4'&&bytes.toString('ascii',4,8)!=='ftyp'||ext==='png'&&bytes.readUInt32BE(0)!==0x89504e47)throw Error('檔案內容與格式不符。');
  if(['txt','md'].includes(ext)){try{new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw Error('文字檔請使用 UTF-8 編碼。');}}
  const id=createHash('sha256').update(bytes).digest('hex')+'.'+ext,path=assetPath(id);
  await mkdir(root,{recursive:true,mode:0o700});
  try{await stat(path);}catch{
    const temp=join(root,randomUUID()+'.tmp');
    try{await writeFile(temp,bytes,{mode:0o600});await rename(temp,path);}finally{await unlink(temp).catch(()=>{});}
  }
  return {id,name:String(name).replace(/[\x00-\x1f\\/\\]/g,'_').slice(-180)};
}
export async function upload(req,url){
  let size=0;const parts=[];
  for await(const chunk of req){size+=chunk.length;if(size>maxSize)throw Error('上傳上限為 64 MiB。');parts.push(chunk);}
  return saveAsset(Buffer.concat(parts),url.searchParams.get('name')??'');
}
export async function serveAsset(id,req,res){
  const path=assetPath(id),size=(await stat(path)).size,ext=extname(id).slice(1);
  let start=0,end=size-1,status=200;
  res.setHeader('Content-Type',types[ext]);res.setHeader('Accept-Ranges','bytes');
  res.setHeader('Content-Security-Policy',"sandbox");
  if(req.headers.range){
    const match=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
    if(match){start=Number(match[1]);end=Math.min(end,Number(match[2]||end));}
    if(!match||start>end){res.writeHead(416,{'Content-Range':'bytes */'+size});res.end();return;}
    status=206;res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size);
  }
  res.writeHead(status,{'Content-Length':end-start+1});
  const stream=createReadStream(path,{start,end});res.on('close',()=>stream.destroy());stream.on('error',()=>res.destroy());stream.pipe(res);
}
export async function readAttachment(file,signal){
  const path=assetPath(file.id),ext=extname(path),pages=[];
  if(typeof file.name!=='string'||!file.name.length||file.name.length>180)throw Error('附件名稱無效。');
  function image(bytes,type,label){pages.push({bytes,type,mimeType:'image/'+type,data:bytes.toString('base64'),label});}
  if(ext==='.mp4'){
    const options={timeout:30000,signal,windowsHide:true,maxBuffer:4*1024*1024};
    try{
      const input=['-protocol_whitelist','file','-f','mov','-enable_drefs','0','-use_absolute_path','0'];
      const {stdout}=await exec('ffprobe',['-v','error',...input,'-show_entries','format=duration','-of','csv=p=0',path],options);
      const seconds=Number(stdout.trim());if(!Number.isFinite(seconds)||seconds<=0)throw Error();
      const count=Math.min(8,Math.max(1,Math.ceil(seconds)));
      for(let i=0;i<count;i++){
        const t=i*seconds/count;
        const r=await exec('ffmpeg',['-v','error','-ss',String(t),...input,'-i',path,'-map','0:v:0','-frames:v','1','-vf','scale=960:960:force_original_aspect_ratio=decrease','-f','image2pipe','-vcodec','mjpeg','pipe:1'],{...options,encoding:'buffer'});
        if(r.stdout.length)image(r.stdout,'jpeg',t.toFixed(2)+' 秒');
      }
      if(!pages.length)throw Error();
      return {text:'影片長度 '+seconds.toFixed(2)+' 秒。以下為取樣畫面，未分析音軌。',pages};
    }catch(e){throw Error(e.code==='ENOENT'?'影片分析需要主機安裝 FFmpeg 與 ffprobe。':'無法擷取影片畫面，請確認 MP4 可正常播放。');}
  }
  const bytes=await readFile(path);
  if(ext==='.png'){image(bytes,'png','生成圖片');return {text:'',pages};}
  if(ext!=='.pdf'){
    const text=bytes.toString('utf8');if(text.length>200000)throw Error('文字超過 20 萬字元，請分段上傳。');
    return {text,pages};
  }
  const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
  const assets=dirname(fileURLToPath(import.meta.resolve('pdfjs-dist/package.json')));
  const task=getDocument({data:new Uint8Array(bytes),isEvalSupported:false,useSystemFonts:true,cMapUrl:join(assets,'cmaps')+'/',cMapPacked:true,standardFontDataUrl:join(assets,'standard_fonts')+'/'});
  try{
    const doc=await task.promise,parts=[];let length=0;
    if(doc.numPages>200)throw Error('PDF 超過 200 頁，請拆分檔案。');
    for(let i=1;i<=doc.numPages;i++){
      signal?.throwIfAborted();
      const page=await doc.getPage(i),content=await page.getTextContent();
      const text=content.items.map(item=>(item.str??'')+(item.hasEOL?'\n':' ')).join('').trim();
      length+=text.length;if(length>200000)throw Error('PDF 文字超過 20 萬字元，請拆分檔案。');
      if(!text){
        if(pages.length>=12)throw Error('掃描頁面超過 12 頁，請拆分檔案。');
        const base=page.getViewport({scale:1}),viewport=page.getViewport({scale:1400/Math.max(base.width,base.height)});
        const surface=doc.canvasFactory.create(Math.max(1,Math.ceil(viewport.width)),Math.max(1,Math.ceil(viewport.height)));
        try{await page.render({canvasContext:surface.context,viewport}).promise;image(surface.canvas.toBuffer('image/jpeg'),'jpeg','第 '+i+' 頁');}finally{doc.canvasFactory.destroy(surface);}
      }
      parts.push('第 '+i+' 頁\n'+text);page.cleanup();
    }
    return {text:parts.join('\n'),pages};
  }catch(e){if(e.name==='PasswordException')throw Error('PDF 有密碼保護，請上傳已解鎖的檔案。');throw e;}
  finally{await task.destroy();}
}
