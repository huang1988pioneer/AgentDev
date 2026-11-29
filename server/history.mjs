import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdirSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';

const uuid=/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const conflict=()=>Object.assign(Error('此對話已更新，請從歷史對話重新開啟後再試。'),{status:409});
export function openHistory(file){
  if(!file){
    const dir=join(homedir(),'.echo-desk');mkdirSync(dir,{recursive:true,mode:0o700});
    file=join(dir,'history.sqlite');
  }
  const db=new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;');
  db.exec('CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,provider TEXT NOT NULL,model TEXT NOT NULL,title TEXT NOT NULL,updated TEXT NOT NULL); CREATE TABLE IF NOT EXISTS messages(session TEXT REFERENCES sessions(id),pos INTEGER,role TEXT NOT NULL,content TEXT NOT NULL,image TEXT,PRIMARY KEY(session,pos)); CREATE INDEX IF NOT EXISTS recent_sessions ON sessions(updated DESC,id);');
  const metadata=db.prepare('SELECT * FROM sessions WHERE id=?');
  function detail(id){
    const session=metadata.get(id);if(!session)return null;
    return {...session,messages:db.prepare('SELECT role,content,image FROM messages WHERE session=? ORDER BY pos').all(id)};
  }
  function search(q='',offset=0){
    const term=q.trim(),start=Math.max(0,Number.parseInt(offset)||0);
    const rows=db.prepare("SELECT s.* FROM sessions s WHERE ?='' OR instr(lower(title||' '||provider||' '||model),lower(?))>0 OR EXISTS(SELECT 1 FROM messages m WHERE m.session=s.id AND instr(lower(m.content),lower(?))>0) ORDER BY updated DESC,id LIMIT 31 OFFSET ?").all(term,term,term,start);
    return {items:rows.slice(0,30),next:rows.length>30?start+30:null};
  }
  const active=new Set();
  async function turn(body,respond){
    const id=body.sessionId??randomUUID();
    if(typeof id!=='string'||!uuid.test(id))throw Error('對話識別碼無效。');
    if(active.has(id))throw conflict();
    active.add(id);
    try{
      const old=detail(id),expected=old?.messages.length??0;
      const same=(a,b)=>a?.role===b.role&&a.content===b.content&&(a.image??null)===(b.image??null);
      if(old){
        if(old.provider!==body.provider)throw conflict();
        if(body.messages.length===expected-1 && body.model===old.model && body.messages.every((m,i)=>same(m,old.messages[i])))return {sessionId:id,reply:old.messages.at(-1).content};
        if(body.messages.length!==expected+1||!old.messages.every((m,i)=>same(body.messages[i],m)))throw conflict();
      }
      const reply=await respond();
      if(!reply)throw Error('供應商未回傳文字。');
      db.exec('BEGIN IMMEDIATE');
      try{
        if((db.prepare('SELECT count(*) AS n FROM messages WHERE session=?').get(id).n)!==expected)throw conflict();
        const title=body.messages[0].content.trim().slice(0,80)||'圖片對話';
        db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET model=excluded.model,updated=excluded.updated').run(id,body.provider,body.model,title,new Date().toISOString());
        const insert=db.prepare('INSERT INTO messages VALUES(?,?,?,?,?)');
        for(const [i,m] of [...body.messages.slice(expected),{role:'assistant',content:reply}].entries())insert.run(id,expected+i,m.role,m.content,m.image??null);
        db.exec('COMMIT');
      }catch(e){db.exec('ROLLBACK');throw e;}
      return {reply,sessionId:id};
    }finally{active.delete(id);}
  }
  return {detail,search,turn,close:()=>db.close()};
}
