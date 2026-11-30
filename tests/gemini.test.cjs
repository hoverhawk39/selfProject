const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const modulePath = path.join(__dirname, '../gemini-analysis.js');
function api() { assert.ok(fs.existsSync(modulePath), 'Gemini analysis module must exist'); return require(modulePath); }
const sample = [
 {id:'private-1', type:'必要', category:'用品', priceMin:1000, priceMax:3000, brand1:'ＮＩＫＥ', brand2:'nike', expectation:'需要防水', wisherName:'Private Name', wisherUid:'secret-uid', email:'private@example.com'},
 {id:'private-2', type:'想要', category:'用品', priceMin:0, priceMax:1000, brand1:'Nike', brand2:'Adidas', expectation:'輕便好收納'},
 {id:'private-3', type:'必要', category:'穿戴', priceMin:5000, priceMax:1000, brand1:'adidas', brand2:'Beta', expectation:''}
];
function harness(overrides={}) {
 let user = {uid:'google-user',providerData:[{providerId:'google.com'}]};
 const requests=[]; const popups=[];
 class Provider { constructor(){this.scopes=[];} addScope(scope){this.scopes.push(scope);} static credentialFromResult(result){return result.credential;} }
 const client = api().createClient({getUser:()=>user, GoogleAuthProvider:Provider,
  reauthenticateWithPopup:async (u,p)=>{popups.push([u,p]);return {user:u,credential:{accessToken:'memory-token'}};},
  fetch:async (url,options)=>{requests.push([url,options]);return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:'需要防水 [W001]'}]}}]})};}, ...overrides});
 return {client,requests,popups,setUser:u=>{user=u;client.authChanged(u);}};
}
test('same Google user explicitly reauthorizes and fetch uses only bearer and selected quota project (mocked API)', async () => {
 assert.equal(typeof api().createClient,'function');
 const h=harness();
 await assert.rejects(h.client.analyze({prompt:'分析',wishes:sample,project:'my-project-123',consent:true}),/授權/);
 await assert.rejects(h.client.authorize({project:'my-project-123',consent:false}),/同意/);
 assert.equal(h.requests.length,0); assert.equal(h.popups.length,0);
 await h.client.authorize({project:'my-project-123',consent:true});
 assert.equal(h.popups[0][0].uid,'google-user');
 assert.deepEqual(h.popups[0][1].scopes,[
  'https://www.googleapis.com/auth/cloud-platform',
  'https://www.googleapis.com/auth/generative-language.retriever'
 ]);
 const result=await h.client.analyze({prompt:'分析',wishes:sample,project:'my-project-123',consent:true});
 assert.equal(result,'需要防水 [W001]');
 const [url,options]=h.requests[0]; assert.ok(url.endsWith('/models/gemini-3.5-flash-lite:generateContent')); assert.ok(!url.includes('key='));
 assert.equal(options.headers.Authorization,'Bearer memory-token'); assert.equal(options.headers['x-goog-user-project'],'my-project-123');
 const body=JSON.parse(options.body); assert.equal(JSON.parse(body.contents[0].parts[0].text).stats.budget.meanMidpoint,1250);
 assert.match(body.systemInstruction.parts[0].text,/W001/); assert.match(body.systemInstruction.parts[0].text,/不.*推測/);
});
const opts={prompt:'分析',wishes:sample,project:'my-project-123',consent:true};
test('logout aborts in-flight fetch and suppresses stale completion (mocked API)', async () => {
 let resolve; let signal;
 const h=harness({fetch:async (url,o)=>{signal=o.signal;return new Promise(r=>{resolve=r;});}});
 assert.equal(typeof h.client.authChanged,'function');
 await h.client.authorize(opts); const pending=h.client.analyze(opts);
 h.setUser(null); assert.equal(signal.aborted,true);
 resolve({ok:true,json:async()=>({candidates:[{content:{parts:[{text:'stale'}]}}]})});
 await assert.rejects(pending,/取消|變更/);
 h.setUser({uid:'google-user',providerData:[{providerId:'google.com'}]});
 await assert.rejects(h.client.analyze(opts),/授權/);
});
test('account change during popup discards returned credentials even when original account returns', async () => {
 let resolve; const h=harness({reauthenticateWithPopup:()=>new Promise(r=>{resolve=r;})});
 const pending=h.client.authorize(opts); h.setUser(null); h.setUser({uid:'google-user',providerData:[{providerId:'google.com'}]});
 resolve({user:{uid:'google-user'},credential:{accessToken:'stale-token'}});
 await assert.rejects(pending,/取消|變更/); await assert.rejects(h.client.analyze(opts),/授權/);
});
test('duplicate submissions blocked, timeout clears token and releases busy state (mocked API)', async () => {
 const h=harness({timeoutMs:10,fetch:()=>new Promise(()=>{})});
 await h.client.authorize(opts); const pending=h.client.analyze(opts);
 await assert.rejects(h.client.analyze(opts),/進行/);
 await assert.rejects(pending,/逾時/); await assert.rejects(h.client.analyze(opts),/授權/);
});
test('expired memory credential cannot initiate a request', async () => {
 let now=0;const h=harness({now:()=>now}); await h.client.authorize(opts); now=3600000;
 await assert.rejects(h.client.analyze(opts),/授權|過期/); assert.equal(h.requests.length,0);
});
for (const [status,message] of [[401,/重新授權/],[403,/serviceusage.services.use/],[429,/配額/],[404,/模型/],[500,/稍後/]]) {
 test(`HTTP ${status} actionable failure; no simulation (mocked API)`, async () => {
  const h=harness({fetch:async()=>({ok:false,status})}); await h.client.authorize(opts);
  await assert.rejects(h.client.analyze(opts),message);
  if(status===401) await assert.rejects(h.client.analyze(opts),/授權/);
 });
}
test('cancelled or wrong-account popup fails closed with actionable sanitized errors', async () => {
 const h=harness({reauthenticateWithPopup:async()=>{throw Object.assign(new Error('SECRET'),{code:'auth/popup-closed-by-user'});}});
 await assert.rejects(h.client.authorize(opts),/取消.*授權/);
 const wrong=harness({reauthenticateWithPopup:async()=>({user:{uid:'other'},credential:{accessToken:'wrong'}})});
 await assert.rejects(wrong.client.authorize(opts),/帳號/); await assert.rejects(wrong.client.analyze(opts),/授權/);
});
test('model is configurable by safe model ID without URL injection (mocked API)', async () => {
 const h=harness();await h.client.authorize(opts);
 await h.client.analyze({...opts,model:'gemini-3.8-flash'});assert.match(h.requests[0][0],/gemini-3.8-flash:generateContent$/);
 await assert.rejects(h.client.analyze({...opts,model:'x?key=secret'}),/模型/);
});
test('unknown evidence aliases are rejected instead of displayed as grounded pain points (mocked API)',async()=>{
 const h=harness({fetch:async()=>({ok:true,json:async()=>({candidates:[{content:{parts:[{text:'需要便宜 [W999]'}]}}]})})});await h.client.authorize(opts);
 await assert.rejects(h.client.analyze(opts),/證據/);
});
test('network failures show safe actionable error without echoing upstream secrets (mocked API)',async()=>{
 const h=harness({fetch:async()=>{throw new Error('Bearer SECRET');}});await h.client.authorize(opts);
 await assert.rejects(h.client.analyze(opts),e=>/網路/.test(e.message)&&!e.message.includes('SECRET'));
});
test('failed reauthorization clears previously granted token',async()=>{
 let bad=false;const h=harness({reauthenticateWithPopup:async u=>({user:bad?{uid:'other'}:u,credential:{accessToken:'x'}})});
 await h.client.authorize(opts);bad=true;await assert.rejects(h.client.authorize(opts),/帳號/);await assert.rejects(h.client.analyze(opts),/授權/);
});
test('model report without evidence citations is rejected (mocked API)',async()=>{
 const h=harness({fetch:async()=>({ok:true,json:async()=>({candidates:[{content:{parts:[{text:'臆測高轉換率'}]}}]})})});await h.client.authorize(opts);
 await assert.rejects(h.client.analyze({...opts,prompt:'願望的買家痛點有哪些？'}),/證據/);
});
test('known private names redact regardless of case in free text and brand fields',()=>{
 const data=api().buildPayload('PRIVATE NAME',[{...sample[0],expectation:'private name 需要防水',brand1:'Private NAME'}]);
 assert.ok(!/private name/i.test(JSON.stringify(data)));
});
test('payload contains deterministic stats and only anonymized bounded expectation evidence', () => {
 const a = api(); assert.equal(typeof a.buildPayload,'function');
 const data = a.buildPayload('請分析 Private Name private@example.com', [{...sample[0], expectation:'Private Name private@example.com secret-uid 0912345678 需要防水'}], {displayName:'Other Name', uid:'account-uid'});
 const encoded = JSON.stringify(data);
 for (const value of ['Private Name','private@example.com','secret-uid','private-1','account-uid','0912345678','wisherUid']) assert.ok(!encoded.includes(value), value);
 assert.deepEqual(data.wishes.map(w=>Object.keys(w)), [['alias','title','budget','expectation']]);
 assert.equal(data.wishes[0].alias,'W001'); assert.ok(data.wishes[0].expectation.includes('需要防水'));
 assert.equal(data.stats.budget.meanMidpoint,2000);
 assert.throws(()=>a.buildPayload('x'.repeat(501),sample),/500/);
 assert.throws(()=>a.buildPayload('x',Array(101).fill(sample[0])),/100/);
 assert.throws(()=>a.buildPayload('x',[{expectation:'x'.repeat(1001)}]),/1000/);
 assert.throws(()=>a.buildPayload('x',Array(30).fill({expectation:'x'.repeat(900)})),/24000/);
});
test('highest-budget question has per-wish anonymized titles, ranges and exact highest-price ties',()=>{
 const data=api().buildPayload('願望預算最高的願望是哪一個？',[
  {id:'private-high',title:'高價旅行',priceMin:90000,priceMax:100000,expectation:'想出國',wisherName:'王先生'},
  {id:'private-tied',title:'王先生要買的電腦',priceMin:80000,priceMax:100000,expectation:'需要電腦',wisherName:'王先生'},
  {id:'private-low',title:'便宜耳機',priceMin:1000,priceMax:3000,expectation:'需要降噪'},
  {id:'private-invalid',title:'預算錯誤',priceMin:2000,priceMax:1000,expectation:''}
 ]);
 assert.equal(data.wishes[0].title,'高價旅行');
 assert.deepEqual(data.wishes[0].budget,{min:90000,max:100000});
 assert.deepEqual(data.wishes[1].budget,{min:80000,max:100000});
 assert.deepEqual(data.stats.budget.highest,{max:100000,aliases:['W001','W002']});
 assert.equal(data.wishes[3].budget,null);
 assert.doesNotMatch(JSON.stringify(data),/王先生|private-high|private-tied/);
});
test('model instruction prioritizes question and does not append unrelated pain points to budget answers',async()=>{
 const h=harness();await h.client.authorize(opts);
 await h.client.analyze({...opts,prompt:'哪筆願望的最高預算最高？'});
 const body=JSON.parse(h.requests[0][1].body);
 assert.match(body.systemInstruction.parts[0].text,/優先.*問題/);
 assert.match(body.systemInstruction.parts[0].text,/最高預算.*priceMax/);
 assert.match(body.systemInstruction.parts[0].text,/痛點.*提問|提問.*痛點/);
});
test('highest-budget answer may cite a valid wish even if its expectation is empty',async()=>{
 const wishes=[
  {title:'電腦',priceMin:90000,priceMax:100000,expectation:''},
  {title:'耳機',priceMin:1000,priceMax:2000,expectation:'需要降噪'}
 ];
 const h=harness({fetch:async()=>({ok:true,json:async()=>({candidates:[{content:{parts:[{text:'最高預算是電腦，NT$100,000 [W001]'}]}}]})})});
 await h.client.authorize(opts);
 assert.match(await h.client.analyze({...opts,wishes,prompt:'最高預算的願望是哪一個？'}),/電腦/);
});
test('no valid budgets can be answered as insufficient data without a wish citation',async()=>{
 const h=harness({fetch:async()=>({ok:true,json:async()=>({candidates:[{content:{parts:[{text:'沒有有效的預算資料，無法判斷最高預算。'}]}}]})})});
 await h.client.authorize(opts);
 const wishes=[{title:'資料缺漏',priceMin:2000,priceMax:1000,expectation:'想要新設備'}];
 assert.match(await h.client.analyze({...opts,wishes,prompt:'哪筆願望預算最高？'}),/沒有有效/);
});
test('highest-budget answer citing a lower-budget wish is rejected',async()=>{
 const h=harness({fetch:async()=>({ok:true,json:async()=>({candidates:[{content:{parts:[{text:'最高的是低價耳機 [W002]'}]}}]})})});
 await h.client.authorize(opts);
 const wishes=[{title:'電腦',priceMin:90000,priceMax:100000,expectation:'需要電腦'},
  {title:'耳機',priceMin:1000,priceMax:2000,expectation:'需要降噪'}];
 await assert.rejects(h.client.analyze({...opts,wishes,prompt:'願望預算最高的願望是哪一個？'}),/最高預算|證據/);
});
test('local statistics use valid interval midpoints, normalized per-wish brand counts and stable ranks', () => {
 const stats = api().computeStats(sample);
 assert.equal(stats.total,3); assert.deepEqual(stats.types, {'必要':2,'想要':1});
 assert.equal(stats.budget.valid,2); assert.equal(stats.budget.invalid,1);
 assert.equal(stats.budget.meanMidpoint,1250); assert.equal(stats.budget.sumMidpoints,2500);
 assert.deepEqual(stats.budget.histogram.map(x=>x.count),[1,1,0,0,0]);
 assert.deepEqual(stats.brands,[{brand:'adidas',count:2},{brand:'nike',count:2},{brand:'beta',count:1}]);
 assert.equal(api().computeStats([]).budget.meanMidpoint,null);
});
