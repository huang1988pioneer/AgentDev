import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {codexMode} from '../server/codex-modes.mjs';
import {openHistory} from '../server/history.mjs';

test('uploaded files retain their identity, filename and generated results across retries',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'echo-files-'));
  process.env.ECHO_DESK_HISTORY_DB=join(dir,'history.sqlite');
  const {saveAsset,readAttachment,assetPath}=await import('../server/files.mjs?isolated');
  const history=openHistory(process.env.ECHO_DESK_HISTORY_DB);
  try{
    const file=await saveAsset(Buffer.from('中文內容'),'會議.md');
    assert.equal((await readAttachment(file)).text,'中文內容');
    assert.throws(()=>assetPath('../file.pdf'));
    await assert.rejects(saveAsset(Buffer.from('not a video'),'test.mp4'));
    const body={sessionId:randomUUID(),model:'model',provider:'chatgpt',messages:[{role:'user',content:'',file,mode:'search'}]};
    const sources=[{title:'Example',url:'https://example.com/'}];
    const result=await history.turn(body,async()=>({text:'result',sources}));
    assert.deepEqual(result.message.sources,sources);
    assert.equal(history.detail(body.sessionId).messages[0].file.id,file.id);
    assert.deepEqual((await history.turn(body,()=>assert.fail())).message.sources,sources);
    await assert.rejects(history.turn({...body,messages:[{...body.messages[0],mode:'generate'}]},()=>assert.fail()),{status:409});
  }finally{history.close();await rm(dir,{recursive:true,force:true});}
});
test('research executes two distinct searches and merges only evidence from tool results',async()=>{
  const steps=[];
  const result=await codexMode('research','a topic',async(prompt,{search})=>{
    steps.push(prompt);
    if(steps.length===1)return {text:'["first","second"]'};
    if(!search)return {text:'Final report'};
    return {text:'Verified https://example.com/',events:[{type:'item.completed',item:{type:'web_search',results:[{url:'https://example.com/',title:'Reference'}]}}]};
  });
  assert.equal(steps.length,4);assert.match(steps[1],/first/);assert.match(steps[2],/second/);
  assert.equal(result.sources.length,1);assert.equal(result.text,'Final report');
  await assert.rejects(codexMode('search','q',async()=>({text:'unverified',events:[]})),/來源/);
});
