import React,{useEffect,useRef,useState} from 'react';
import AttachmentPicker,{readAttachment} from './AttachmentPicker';
import {Terminal} from '@xterm/xterm';
import {FitAddon} from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';

export default function OfficialTerminal({id,resume=false}) {
  const host=useRef(null),socket=useRef(null),terminal=useRef(null);
  const [error,setError]=useState('');
 const [attempt,retry]=useState(0),[connected,setConnected]=useState(false);
  useEffect(()=>{
    setConnected(false);
    const term=new Terminal({cursorBlink:true,fontSize:14,fontFamily:'Consolas, monospace',theme:{background:'#192d29',foreground:'#ecefe7'}});
    terminal.current=term;
    const fit=new FitAddon();term.loadAddon(fit);term.open(host.current);
    const ws=new WebSocket('ws://'+location.host+'/terminal/'+id+(resume?'?resume=1':''));
    socket.current=ws;
    const send=obj=>{if(ws.readyState===1)ws.send(JSON.stringify(obj))};
    const resize=()=>{fit.fit();send({cols:term.cols,rows:term.rows})};
    const observer=new ResizeObserver(resize);observer.observe(host.current);
    term.onData(data=>send({data}));
    ws.onmessage=e=>{const msg=JSON.parse(e.data);if(msg.ready){setConnected(true);resize();term.focus()}if(msg.error)setError(msg.error);if(msg.data)term.write(msg.data)};
    ws.onclose=()=>{setConnected(false);term.writeln('\r\n官方終端已關閉。')};
    return ()=>{observer.disconnect();ws.onmessage=null;ws.onclose=null;ws.close();term.dispose()};
  },[id,attempt,resume]);
  const command=c=>{socket.current?.send(JSON.stringify({data:c+'\r'}));terminal.current?.focus()};
  return <section className="terminal"><header><strong>{id==='claude'?'Claude Code':'Grok Build'}</strong><AttachmentPicker disabled={!connected} onFile={async file=>{try{const attachment=await readAttachment(file);socket.current.send(JSON.stringify(attachment));setError('');terminal.current.focus()}catch(e){setError(e.message)}}}/><button disabled={!connected} onClick={()=>command('/model')}>選模型</button><button disabled={!connected} onClick={()=>command('/usage')}>查額度</button>{id==='claude'&&<button disabled={!connected} onClick={()=>command('/resume')}>歷史對話</button>}{!connected&&<button onClick={()=>retry(n=>n+1)}>重新連線</button>}</header>{error&&<p role="alert">{error}</p>}<div className="tty" ref={host}/><small>直接在官方終端輸入訊息。離開此頁會結束終端連線。</small></section>;
}
