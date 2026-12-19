const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {AiUnavailableError} = require('../dist/services/ai-request');
test('AI service passes environment model and signal to SDK, preserves repeated questions', async()=>{
  const history=[{role:'user',content:'hello'},{role:'assistant',content:'previous reply'},{role:'user',content:'hello'}];
  let config,payload,signal,fallback;
  const abort=new AbortController();
  const sandbox={exports:{},process:{env:{GEMINI_API_KEY:'test-only',GEMINI_MODEL:' chosen-model ',GEMINI_FALLBACK_MODEL:' backup-model '}},console:{log(){}},require(name){
    if(name==='../lib/prisma')return {prisma:{product:{findMany:async()=>[]},chatMessage:{findMany:async()=>[...history].reverse()}}};
    if(name==='./ai-request')return {AiUnavailableError,requestWithRetry:async(fn,model,backup)=>{fallback=backup;return fn(model,abort.signal)}};
    if(name==='@google/generative-ai')return {GoogleGenerativeAI:class {getGenerativeModel(c){config=c;return {generateContent:async(p,o)=>{payload=p;signal=o.signal;return {response:{text:()=> 'real answer'}}}}}}};
    throw Error(name);
  }};
  vm.runInNewContext(fs.readFileSync('dist/services/ai.service.js','utf8'),sandbox);
  assert.equal(await sandbox.exports.getAiResponse('test','hello'),'real answer');
  assert.equal(config.model,'chosen-model');assert.equal(fallback,'backup-model');
  assert.equal(signal,abort.signal);assert.equal(payload.contents.length,3);
  assert.equal(payload.contents[0].parts[0].text,'hello');
  assert.equal(payload.contents[2].parts[0].text,'hello');
});
