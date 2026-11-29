import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {openHistory} from '../server/history.mjs';

test('a generated PNG survives oversized CLI output and remains visible when history reopens',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'echo-generated-'));
  const previous=process.env.ECHO_DESK_HISTORY_DB;
  const db=join(dir,'history.sqlite');
  process.env.ECHO_DESK_HISTORY_DB=db;
  const {generateImage}=await import('../server/generated-image.mjs');
  let history=openHistory(db);
  try{
    const thread=randomUUID(),destination=join(dir,'generated_images',thread);
    await mkdir(destination,{recursive:true});
    const png=await readFile(new URL('../web/echo-desk.png',import.meta.url));
    await writeFile(join(destination,'exec-output.png'),png);
    const run=(id,large=false)=>{
      const script=`console.log(JSON.stringify({type:'thread.started',thread_id:process.argv[1]}));`+
        (large?"process.stdout.write('x'.repeat(6*1024*1024));":'');
      return generateImage(process.execPath,['-e',script,id],{cwd:dir,env:{...process.env,CODEX_HOME:dir},input:'test',timeout:20000});
    };
    const body={sessionId:randomUUID(),provider:'chatgpt',model:'test',messages:[{role:'user',content:'draw',mode:'generate'}]};
    const result=await history.turn(body,()=>run(thread,true));
    history.close();history=openHistory(db);
    const row=history.search('draw').items[0];
    assert.equal(row.generatedImage,result.message.file.id);
    assert.equal(history.detail(row.id).messages[1].file.id,row.generatedImage);
    assert.deepEqual(await readFile(join(dir,'files',row.generatedImage)),png);
    await assert.rejects(run(randomUUID()),/沒有產生圖片/);
    await writeFile(join(destination,'exec-output.png'),png.subarray(0,40));
    await assert.rejects(run(thread),/不完整/);
  }finally{
    history.close();
    if(previous===undefined)delete process.env.ECHO_DESK_HISTORY_DB;
    else process.env.ECHO_DESK_HISTORY_DB=previous;
    await rm(dir,{recursive:true,force:true});
  }
});
