import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {openHistory} from '../server/history.mjs';
test('sessions survive restart, can be searched by replies, and enforce consistent continuation',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'echo-history-')),file=join(dir,'test.sqlite');
  let store=openHistory(file);
  try{
    const body={sessionId:randomUUID(),provider:'chatgpt',model:'model',messages:[{role:'user',content:'第一個問題',image:'attached'}]};
    await store.turn(body,async()=>'答案 123');store.close();store=openHistory(file);
    assert.equal(store.search('123').items[0].id,body.sessionId);
    assert.equal(store.detail(body.sessionId).messages[0].image,'attached');
    const retry=await store.turn(body,()=>assert.fail('duplicate inference'));assert.equal(retry.reply,'答案 123');
    const next={...body,messages:[...store.detail(body.sessionId).messages,{role:'user',content:'第二個問題'}]};
    let release;const pending=store.turn(next,()=>new Promise(r=>release=r));
    await assert.rejects(store.turn(next,()=>assert.fail()),{status:409});release('第二次答案');await pending;
    assert.equal(store.detail(body.sessionId).messages.length,4);
    await store.turn({...body,sessionId:randomUUID(),model:'another-model'},async()=>'答案 123');
    await store.turn({...body,sessionId:randomUUID(),provider:'grok'},async()=>'答案 123');
    assert.deepEqual(new Set(store.search('123',0,'chatgpt').items.map(s=>s.model)),new Set(['model','another-model']));
    assert.equal(store.search('123',0,'chatgpt').items.length,2);
    assert.equal(store.search('123',0,'grok').items.length,1);
    assert.equal(store.search('123',0,'gemini').items.length,0);
    await assert.rejects(store.turn(body,()=>assert.fail()),{status:409});
    const fresh={...body,sessionId:randomUUID()};
    await assert.rejects(store.turn(fresh,async()=>{throw Error('failed')}));
    assert.equal(store.detail(fresh.sessionId),null);
  }finally{store.close();await rm(dir,{recursive:true,force:true});}
});

test('an image-first conversation lists the first written question and counts every saved message', async()=>{
  const store=openHistory(':memory:');
  try{
    const body={sessionId:randomUUID(),provider:'chatgpt',model:'model',messages:[{role:'user',content:'',image:'attached'}]};
    await store.turn(body,async()=>'第一輪回覆');
    assert.equal(store.search().items[0].title,'圖片對話');
    const messages=[...store.detail(body.sessionId).messages,{role:'user',content:'第二輪提問'}];
    await store.turn({...body,messages},async()=>'末輪關鍵字');
    const [row]=store.search('末輪關鍵字').items;
    assert.equal(row.title,'第二輪提問');
    assert.equal(row.messageCount,4);
    assert.equal(store.detail(row.id).messages[0].image,'attached');
  }finally{store.close()}
});
