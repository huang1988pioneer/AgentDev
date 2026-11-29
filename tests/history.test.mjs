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
    await assert.rejects(store.turn(body,()=>assert.fail()),{status:409});
    const fresh={...body,sessionId:randomUUID()};
    await assert.rejects(store.turn(fresh,async()=>{throw Error('failed')}));
    assert.equal(store.detail(fresh.sessionId),null);
  }finally{store.close();await rm(dir,{recursive:true,force:true});}
});
