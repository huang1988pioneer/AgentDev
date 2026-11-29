import test from 'node:test';
import assert from 'node:assert/strict';
import {parseImage} from '../server/images.mjs';
import {validateChat} from '../server/providers.mjs';
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZQAAAABJRU5ErkJggg==';
test('accepts an image-only user turn and preserves text-only follow-ups',()=>{
  const user={role:'user',content:'',image:png};
  assert.doesNotThrow(()=>validateChat({provider:'chatgpt',model:'selected',messages:[user,{role:'assistant',content:'OK'},{role:'user',content:'more'}]}));
  assert.equal(parseImage(png).mimeType,'image/png');
});
test('rejects remote URLs, malformed data, mismatched formats, and oversized attachments',()=>{
  for(const url of ['https://example.com/a.png',png+'!',png.replace('png','jpeg'),'data:image/png;base64,'+'A'.repeat(5600000)])assert.throws(()=>parseImage(url));
});
