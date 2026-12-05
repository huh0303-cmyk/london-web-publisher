import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const load = async (name) => import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync(new URL('../lib/'+name+'.js',import.meta.url))).toString('base64'));
const blogger = await load('blogger');
const wp = await load('wp');
function mock(responses) {
  const calls=[];
  globalThis.fetch=async(url,opts={})=>{calls.push({url,opts});const data=responses.shift();return {ok:true,text:async()=>JSON.stringify(data)};};
  return calls;
}
const draft={id:'post1',blog:{id:'blog1'},status:'DRAFT'};
test('Blogger scheduling uses draft then publishDate and readback',async()=>{
  const scheduled={...draft,status:'SCHEDULED'}, calls=mock([draft,scheduled,scheduled]);
  await blogger.createPost('token','blog1',{title:'Title',content:'Body',publishMode:'schedule',scheduleAt:new Date(Date.now()+3600000)});
  assert.match(calls[0].url,/isDraft=true$/);
  assert.match(calls[1].url,/post1\/publish\?publishDate=/);
  assert.equal(calls[1].opts.method,'POST');
  assert.equal(calls[1].opts.body,undefined);
  assert.equal(calls[2].opts.method,undefined);
});
test('invalid schedules never create a post',async()=>{
  const calls=mock([]);
  for(const scheduleAt of [null,new Date('invalid'),new Date(0)])
    await assert.rejects(()=>blogger.createPost('token','blog1',{publishMode:'schedule',scheduleAt}));
  assert.equal(calls.length,0);
});
test('Blogger mismatch preserves the post ID for reconciliation',async()=>{
  mock([draft,draft]);
  await assert.rejects(()=>blogger.createPost('token','blog1',{publishMode:'publish'}),e=>e.postId==='post1' && /post1$/.test(e.editUrl));
});
test('Blogger readback belongs to selected blog',async()=>{
  mock([draft,{...draft,blog:{id:'other'}}]);
  await assert.rejects(()=>blogger.createPost('token','blog1',{publishMode:'draft'}));
});
test('WP saved draft is not reported as public',async()=>{
  mock([{id:12},{id:12,status:'draft'}]);
  await assert.rejects(()=>wp.createPost({url:'https://example.org',username:'editor',appPassword:'test'},{status:'publish'}),e=>e.postId===12);
});
test('WP verified public state is returned',async()=>{
  const saved={id:12,status:'publish',link:'https://example.org/post'}, calls=mock([{id:12},saved]);
  assert.deepEqual(await wp.createPost({url:'https://example.org',username:'editor',appPassword:'test'},{status:'publish'}),saved);
  assert.match(calls[1].url,/posts\/12\?context=edit$/);
});
