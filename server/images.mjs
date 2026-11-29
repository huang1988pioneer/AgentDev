const signatures={png:'89504e470d0a1a0a',jpeg:'ffd8ff',webp:'52494646'};
export function parseImage(url){
  const header=typeof url==='string' && /^data:image\/(jpeg|png|webp);base64,/.exec(url);
  if(!header)throw Error('請選擇 PNG、JPEG 或 WebP 圖片。');
  const type=header[1],data=url.slice(header[0].length);
  if(!data.length || data.length>4*Math.ceil(4*1024*1024/3))throw Error('每張圖片上限 4 MiB。');
  const bytes=Buffer.from(data,'base64');
  if(bytes.length>4*1024*1024 || bytes.toString('base64')!==data || !bytes.subarray(0,signatures[type].length/2).equals(Buffer.from(signatures[type],'hex')) || (type==='webp'&&bytes.toString('ascii',8,12)!=='WEBP'))throw Error('圖片檔案格式不符。');
  return {type,mimeType:'image/'+type,data,bytes};
}
