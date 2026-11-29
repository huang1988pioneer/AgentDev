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
  if(!db.prepare('PRAGMA table_info(messages)').all().some(c=>c.name==='extra'))db.exec('ALTER TABLE messages ADD COLUMN extra TEXT');
  const metadata=db.prepare('SELECT * FROM sessions WHERE id=?');
  function detail(id){
    const session=metadata.get(id);if(!session)return null;
    return {...session,messages:db.prepare('SELECT role,content,image,extra FROM messages WHERE session=? ORDER BY pos').all(id).map(({extra,...m})=>({...m,...JSON.parse(extra||'{}')}))};
  }
  function search(q='',offset=0,provider=''){
    const term=q.trim(),start=Math.max(0,Number.parseInt(offset)||0);
    const rows=db.prepare(`
      SELECT s.id, s.provider, s.model, s.updated,
        coalesce((SELECT substr(trim(m.content),1,80) FROM messages m
                  WHERE m.session=s.id AND m.role='user' AND trim(m.content)!=''
                  ORDER BY m.pos LIMIT 1), s.title) AS title,
        (SELECT count(*) FROM messages m WHERE m.session=s.id) AS messageCount,
        (SELECT json_extract(m.extra,'$.file.id') FROM messages m
         WHERE m.session=s.id AND m.role='assistant' AND json_extract(m.extra,'$.file.id') LIKE '%.png'
         ORDER BY m.pos DESC LIMIT 1) AS generatedImage
      FROM sessions s
      WHERE (?='' OR s.provider=?) AND (?='' OR instr(lower(s.title||' '||s.provider||' '||s.model),lower(?))>0
        OR EXISTS(SELECT 1 FROM messages m WHERE m.session=s.id
                  AND instr(lower(m.content),lower(?))>0))
      ORDER BY s.updated DESC,s.id LIMIT 31 OFFSET ?
    `).all(provider,provider,term,term,term,start);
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
      const same=(a,b)=>a?.role===b.role&&a.content===b.content&&(a.image??null)===(b.image??null)&&(a.mode??'chat')===(b.mode??'chat')&&(a.file?.id??null)===(b.file?.id??null)&&(a.file?.name??null)===(b.file?.name??null);
      if(old){
        if(old.provider!==body.provider)throw conflict();
        if(body.messages.length===expected-1 && body.model===old.model && body.messages.every((m,i)=>same(m,old.messages[i])))return {sessionId:id,reply:old.messages.at(-1).content,message:old.messages.at(-1)};
        if(body.messages.length!==expected+1||!old.messages.every((m,i)=>same(body.messages[i],m)))throw conflict();
      }
      const result=await respond();
      const reply=typeof result==='string'?result:result?.text;
      const message={role:'assistant',content:reply};
      if(result?.file)message.file=result.file;
      if(result?.sources)message.sources=result.sources;
      if(!reply)throw Error('供應商未回傳文字。');
      db.exec('BEGIN IMMEDIATE');
      try{
        if((db.prepare('SELECT count(*) AS n FROM messages WHERE session=?').get(id).n)!==expected)throw conflict();
        const title=body.messages[0].content.trim().slice(0,80)||body.messages[0].file?.name||'圖片對話';
        db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET model=excluded.model,updated=excluded.updated').run(id,body.provider,body.model,title,new Date().toISOString());
        const insert=db.prepare('INSERT INTO messages(session,pos,role,content,image,extra) VALUES(?,?,?,?,?,?)');
        for(const [i,m] of [...body.messages.slice(expected),message].entries())insert.run(id,expected+i,m.role,m.content,m.image??null,JSON.stringify({file:m.file??undefined,mode:m.mode??undefined,sources:m.sources??undefined}));
        db.exec('COMMIT');
      }catch(e){db.exec('ROLLBACK');throw e;}
      return {reply,message,sessionId:id};
    }finally{active.delete(id);}
  }
  return {detail,search,turn,close:()=>db.close()};
}
