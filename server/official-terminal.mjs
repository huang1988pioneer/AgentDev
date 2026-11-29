import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import pty from 'node-pty';

export async function openOfficialTerminal(id,resume=false) {
  if (!['grok','claude'].includes(id)) throw new Error('未知的終端');
  const cwd=join(homedir(),'.echo-desk','terminal',id);
  await mkdir(cwd,{recursive:true});
  const command=id+(process.platform==='win32'?'.exe':'');
  return pty.spawn(command,id==='claude'&&resume?['--resume']:[],{name:'xterm-256color',cols:110,rows:30,cwd,env:{...process.env,TERM:'xterm-256color'}});
}

export function grokWeeklyRemaining(screen) {
  const plain=stripVTControlCharacters(screen).replace(/\s/g,'');
  const match=/weeklylimitleft[:：](\d+(?:\.\d+)?)%/i.exec(plain);
  return match && Number(match[1])<=100 ? Number(match[1]) : null;
}

// Grok on Windows can publish the weekly limit only in the interactive footer.
// Observe it without entering commands or answering the CLI's login/trust prompt.
export async function readGrokFooter() {
  const term=await openOfficialTerminal('grok');
  return new Promise(resolve=>{
    let screen='',finished=false;
    const finish=value=>{
      if(finished)return;
      finished=true;clearTimeout(timer);
      try{term.kill()}catch{}
      resolve(value);
    };
    const timer=setTimeout(()=>finish(null),5500);
    term.onExit(()=>finish(null));
    term.onData(data=>{
      screen=(screen+data).slice(-96000);
      const value=grokWeeklyRemaining(screen);
      if(value!==null)finish(value);
    });
  });
}
