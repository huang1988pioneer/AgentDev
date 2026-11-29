import React,{useRef} from 'react';
export function readImage(file){
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>4*1024*1024)throw Error('請選擇 4 MiB 以內的 PNG、JPEG 或 WebP 圖片。');
  return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('無法讀取圖片。'));reader.readAsDataURL(file)});
}
export default function ImagePicker({disabled,onFile}){
  const picker=useRef(null);
  return <><input hidden ref={picker} type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files[0];e.target.value='';if(file)onFile(file)}}/><button type="button" disabled={disabled} onClick={()=>picker.current.click()}>附加圖片</button></>;
}
