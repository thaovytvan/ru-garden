const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {AiUnavailableError} = require('../dist/services/ai-request');
function setup(getAiResponse) {
  const rows=[], events=[], listeners={};
  const prisma={chatSession:{upsert:async()=>{}},chatMessage:{
    findMany:async()=>rows,
    create:async({data})=>{const row={id:String(rows.length+1),...data};rows.push(row);return row;}
  }};
  const sandbox={exports:{},console:{log(){},error(){}},require(name){
    if(name==='../lib/prisma')return {prisma};
    if(name==='../services/ai.service')return {getAiResponse};
    if(name==='../services/ai-request')return {AiUnavailableError};
    throw Error(name);
  }};
  vm.runInNewContext(fs.readFileSync('dist/socket/chat.socket.js','utf8'),sandbox);
  const io={on:(name,cb)=>listeners[name]=cb,to:()=>({emit:(name,data)=>events.push({name,data})})};
  sandbox.exports.setupChatSocket(io);
  function connect(){
    const handlers={},sent=[];
    const socket={id:'test',rooms:new Set(),on:(name,cb)=>handlers[name]=cb,
      join:async name=>socket.rooms.add(name),emit:(name,data)=>sent.push({name,data})};
    listeners.connection(socket);return {handlers,sent};
  }
  return {rows,events,connect};
}
test('provider failures are not saved as assistant replies; session becomes available again',async()=>{
  let calls=0;
  const app=setup(async()=>{calls++;throw new AiUnavailableError('TIMEOUT')});
  const client=app.connect();await client.handlers['chat:join']('test');
  await client.handlers['chat:message']({sessionId:'test',content:'hello'});
  assert.equal(app.rows.length,1);assert.equal(app.rows[0].role,'user');
  assert(app.events.some(e=>e.name==='chat:message' && e.data.id.startsWith('err-')));
  assert.equal(app.events.at(-1).data.pending,false);
  await client.handlers['chat:message']({sessionId:'test',content:'retry'});
  assert.equal(calls,2);
});
test('reconnected socket sees pending work; duplicate generation is suppressed',async()=>{
  let release,calls=0;
  const app=setup(()=>{calls++;return new Promise(resolve=>release=resolve)});
  const first=app.connect();await first.handlers['chat:join']('test');
  const running=first.handlers['chat:message']({sessionId:'test',content:'hello'});
  await new Promise(resolve=>setImmediate(resolve));
  const second=app.connect();await second.handlers['chat:join']('test');
  assert(second.sent.some(e=>e.name==='chat:status' && e.data.pending));
  await second.handlers['chat:message']({sessionId:'test',content:'duplicate'});
  assert.equal(calls,1);
  release('real AI answer');await running;
  assert.equal(app.rows.length,2);assert.equal(app.rows[1].content,'real AI answer');
  assert.equal(app.events.at(-1).data.pending,false);
});
test('malformed messages are rejected without calling AI or throwing',async()=>{
  const app=setup(()=>{throw Error('must not call')});const client=app.connect();
  for(const data of [undefined,{}, {sessionId:'test',content:123},{sessionId:'test',content:'hello'}]) {
    await client.handlers['chat:message'](data);
  }
  assert.equal(app.rows.length,0);assert.equal(client.sent.filter(e=>e.name==='chat:error').length,4);
});
