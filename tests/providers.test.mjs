import test from 'node:test';
import assert from 'node:assert/strict';
import {parseGeminiQuota,validateChat} from '../server/providers.mjs';
import {grokWeeklyRemaining} from '../server/official-terminal.mjs';

test('Gemini shows zero, skips unrelated quotas, omits placeholder resets',()=>{
  const data='Gemini Models\tWeekly Limit Remaining\t0%\t2026-12-01T10:00:00Z\nClaude and GPT models\tWeekly Limit Remaining\t100%\t1970-01-01T00:00:00Z\nGemini Models\tFive Hour Limit Remaining\t62%\t1970-01-01T00:00:00Z';
  assert.deepEqual(parseGeminiQuota(data),[{label:'每週',remaining:0,reset:'2026-12-01T10:00:00Z'},{label:'5 小時',remaining:62,reset:null}]);
  assert.deepEqual(parseGeminiQuota('Unknown'),[]);
});
test('Grok distinguishes the weekly footer, zero, and unavailable data',()=>{
  assert.equal(grokWeeklyRemaining('Weekly\x1b[12;45Hlimit left: \x1b[32m0%'),0);
  assert.equal(grokWeeklyRemaining('Weekly limit left: 87%'),87);
  assert.equal(grokWeeklyRemaining('loading 10%'),null);
});
test('conversation validation accepts alternating turns and rejects unsupported operations',()=>{
  const body={provider:'grok',model:'selected',messages:[{role:'user',content:'hi'}]};
  assert.doesNotThrow(()=>validateChat(body));
  assert.throws(()=>validateChat({...body,provider:'claude'}));
  assert.throws(()=>validateChat({...body,messages:[{role:'user',content:'   '}]}));
  assert.throws(()=>validateChat({...body,messages:[...body.messages,{role:'assistant',content:'ok'}]}));
  assert.doesNotThrow(()=>validateChat({...body,messages:[...body.messages,{role:'assistant',content:'ok'},...body.messages]}));
});
