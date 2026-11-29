import React from 'react';
import PreviewImage from './PreviewImage';
import {Attachment} from './AttachmentPicker';

export default function Message({message,provider}){
  return <article className={message.role}>
    <h4>{message.role==='user'?'你':provider}</h4>
    {message.file&&<Attachment file={message.file}/>}
    {message.image&&<PreviewImage alt="已送出的圖片" src={message.image}/>}
    <div>{message.content}</div>
    {message.sources?.length>0&&<ul>{message.sources.map(source=><li key={source.url}><a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a></li>)}</ul>}
  </article>;
}
