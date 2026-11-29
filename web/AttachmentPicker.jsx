import React,{useRef} from 'react';
import PreviewImage from './PreviewImage';
export function readImage(file){
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>4*1024*1024)throw Error('請選擇 4 MiB 以內的 PNG、JPEG 或 WebP 圖片。');
  return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('無法讀取圖片。'));reader.readAsDataURL(file)});
}
export async function readAttachment(file){
  if(file.type.startsWith('image/'))return {image:await readImage(file)};
  const video=/\.mp4$/i.test(file.name);
  if(!/\.(pdf|txt|md|mp4)$/i.test(file.name)||file.size>(video?64:16)*1024*1024)throw Error('支援 PDF、TXT、MD（16 MiB）及 MP4（64 MiB）。');
  const response=await fetch('/api/files?name='+encodeURIComponent(file.name),{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});
  const result=await response.json();if(!response.ok)throw Error(result.error||'上傳失敗。');
  return {file:result};
}
export function Attachment({file}){
  const url='/api/files/'+file.id;
  return <div className="attachment-file">{file.id.endsWith('.mp4')?<video controls preload="metadata" src={url}/>:file.id.endsWith('.png')?<PreviewImage src={url} alt={file.name}/>:null}<a href={url} download={file.name}>{file.name} ↓</a></div>;
}
export default function AttachmentPicker({disabled,onFile}){
  const picker=useRef(null);
  return <><input hidden ref={picker} type="file" accept="image/png,image/jpeg,image/webp,.pdf,.txt,.md,.mp4" onChange={e=>{const file=e.target.files[0];e.target.value='';if(file)onFile(file)}}/><button type="button" disabled={disabled} onClick={()=>picker.current.click()}>附加檔案</button></>;
}
