const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const html=fs.readFileSync('index.html','utf8');
const source=fs.readFileSync('gemini-analysis.js','utf8');
const KEY='surveypool.gemini.quotaProjectId.v1';
for(const bad of ['<img src=x onerror=alert(1)>','123456','UPPERCASE','a'.repeat(31),' trailing-space ',''])test(`invalid saved project is ignored and removed: ${JSON.stringify(bad)}`,()=>{
 const p=mount(w=>w.localStorage.setItem(KEY,bad));
 assert.equal(p.get('ai-project-id').value,'');assert.equal(p.w.localStorage.getItem(KEY),null);
 assert.equal(p.get('ai-project-summary').querySelector('img'),null);assert.match(p.get('ai-project-summary').textContent,/尚未選擇/);p.w.close();
});
test('invalid typed project is not remembered and project summary renders text only',()=>{
 const p=mount(),{get,w}=p;get('ai-project-id').value='my-project-123';get('ai-project-id').dispatchEvent(new w.Event('input'));
 get('ai-project-id').value='<img src=x onerror=alert(1)>';get('ai-project-id').dispatchEvent(new w.Event('input'));
 assert.equal(w.localStorage.getItem(KEY),null);assert.equal(get('ai-project-summary').children.length,0);
 assert.match(get('ai-project-summary').textContent,/格式/);w.close();
});
for(const blocked of ['getter','getItem','setItem','removeItem'])test(`blocked storage ${blocked} preserves usable UI and authorization reset`,()=>{
 const p=mount(w=>{
  const fail=()=>{throw new Error('storage blocked');};
  if(blocked==='getter')Object.defineProperty(w,'localStorage',{get:fail});
  else {if(blocked==='removeItem')w.localStorage.setItem(KEY,'INVALID');w.Storage.prototype[blocked]=fail;}
 });
 const errors=[];p.w.addEventListener('error',e=>{errors.push(e.error);e.preventDefault();});
 p.get('ai-consent').checked=true;p.get('ai-project-id').value='my-project-123';
 p.get('ai-project-id').dispatchEvent(new p.w.Event('input'));
 assert.deepEqual(errors,[]);assert.equal(p.get('ai-consent').checked,false);assert.ok(p.calls.includes('clear'));
 assert.match(p.get('ai-project-summary').textContent,/my-project-123/);
 assert.match(p.get('ai-project-summary').textContent,/無法.*記住/);
 p.get('ai-project-id').value='';p.get('ai-project-id').dispatchEvent(new p.w.Event('change'));
 assert.deepEqual(errors,[]);assert.match(p.get('ai-project-summary').textContent,/尚未選擇/);p.w.close();
});
function mount(storageSetup=()=>{}) {
 const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://example.test'});
 const w=dom.window;storageSetup(w);w.eval(source);
 const user={uid:'private-uid',email:'private@example.test',providerData:[{providerId:'google.com'}]};
 const calls=[];
 const client={clear:()=>calls.push('clear'),authChanged:()=>{},authorize:async()=>{},analyze:async()=> '結果'};
 const ui=w.GeminiAnalysis.mountUI({document:w.document,window:w,client,getUser:()=>user,getWishes:()=>[]});
 return {w,ui,calls,get:id=>w.document.getElementById(id)};
}
test('advanced project/model settings are always visible without any disclosure toggle',()=>{
 const p=mount(),{get,w}=p;
 const advanced=get('ai-advanced-settings');assert.ok(advanced,'advanced settings exist');
 assert.equal(advanced.tagName,'SECTION');assert.equal(advanced.querySelector('summary,button,[role="button"],details'),null);
 assert.equal(advanced.querySelector('h4').textContent,'進階設定');
 for(const id of ['ai-project-id','ai-model-id']) {assert.ok(advanced.contains(get(id)));assert.equal(get(id).closest('details'),null);}
 assert.doesNotMatch(get('ai-project-summary').textContent,/展開|收合/);
 for(const id of ['ai-consent','ai-authorize-btn','ai-project-summary']) assert.equal(get(id).closest('details'),null);
 assert.equal(get('ai-model-id').value,'gemini-3.5-flash-lite');
 assert.match(advanced.textContent,/首次/);assert.match(advanced.textContent,/這部裝置/);assert.match(advanced.textContent,/不.*權杖/);
 w.close();
});
test('project input persists across remount without remembering consent, model, token or identity',async()=>{
 const p=mount(),{get,w,ui}=p;
 get('ai-project-id').value='my-project-123';get('ai-project-id').dispatchEvent(new w.Event('input'));
 assert.equal(w.localStorage.getItem(KEY),'my-project-123');
 assert.match(get('ai-project-summary').textContent,/my-project-123/);
 get('ai-consent').checked=true;get('ai-model-id').value='gemini-other';await ui.authorize();
 const stored=Object.fromEntries(Object.keys(w.localStorage).map(k=>[k,w.localStorage.getItem(k)]));
 assert.deepEqual(stored,{[KEY]:'my-project-123'});assert.equal(w.sessionStorage.length,0);
 const next=mount(win=>{for(const [k,v] of Object.entries(stored))win.localStorage.setItem(k,v);});
 assert.equal(next.get('ai-project-id').value,'my-project-123');
 assert.equal(next.get('ai-consent').checked,false);assert.equal(next.get('ai-model-id').value,'gemini-3.5-flash-lite');
 assert.equal(next.get('ai-advanced-settings').tagName,'SECTION');assert.equal(next.get('ai-feedback').textContent,'');
 next.get('ai-project-id').value='another-project';next.get('ai-project-id').dispatchEvent(new next.w.Event('change'));
 assert.equal(next.w.localStorage.getItem(KEY),'another-project');assert.equal(next.get('ai-consent').checked,false);
 next.get('ai-project-id').value='  ';next.get('ai-project-id').dispatchEvent(new next.w.Event('input'));
 assert.equal(next.w.localStorage.getItem(KEY),null);assert.match(next.get('ai-project-summary').textContent,/尚未選擇/);
 w.close();next.w.close();
});
