const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const html=fs.readFileSync('index.html','utf8');
function page() {
 const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://example.test'});
 const w=dom.window, alerts=[];
 w.alert=x=>alerts.push(x);w.scrollTo=()=>{};
 w.eval(fs.readFileSync('gemini-analysis.js','utf8'));
 const classic=[...w.document.querySelectorAll('script:not([src]):not([type="module"])')].at(-1).textContent;
 w.eval(classic+'\nwindow.__setWishes = data => { wishes = data; };');w.onload=null;
 return {dom,w,alerts};
}
test('actual index guest submit and authorize use concise inline feedback without modals', async()=>{
 const {w,alerts}=page();w.document.getElementById('ai-prompt-input').value='分析';
 await w.handleAISubmit();await w.authorizeGemini();assert.equal(alerts.length,0);
 const feedback=w.document.getElementById('ai-feedback');assert.match(feedback.textContent,/Google.*登入|登入.*Google/);
 assert.equal(feedback.getAttribute('role'),'status');assert.ok(feedback.textContent.length<100);
 assert.equal(feedback.previousElementSibling.querySelector('#ai-submit-btn').id,'ai-submit-btn');
 assert.ok(!w.document.getElementById('ai-chat-messages').textContent.includes('正在分析'));
 w.close();
});
function connect(p,options={}) {
 const {w}=p;const requests=[],popups=[];let callback;
 const auth={currentUser:null};
 class Provider {constructor(){this.scopes=[];} addScope(s){this.scopes.push(s);} static credentialFromResult(r){return r.credential;}}
 w.__firebase={initializeApp:()=>({}),getAuth:()=>auth,GoogleAuthProvider:Provider,
  signInWithPopup:async()=>{},signOut:async()=>{auth.currentUser=null;callback(null);},
  onAuthStateChanged:(_,cb)=>{callback=cb;},signInWithCustomToken:async()=>{},signInAnonymously:async()=>{},
  reauthenticateWithPopup:async(u,provider)=>{popups.push([u,provider]);if(options.popupError)throw options.popupError;return {user:u,credential:{accessToken:'test-access'}};},
  getFirestore:()=>({}),doc:()=>({}),collection:()=>({}),getDoc:async()=>({exists:()=>true}),setDoc:async()=>{},onSnapshot:()=>()=>{}};
 w.fetch=async(url,o)=>{requests.push([url,o]);if(options.fetch)return options.fetch(url,o);return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:'<img src=x onerror=alert(1)> 防水 [W001]'}]}}]})};};
 let script=w.document.querySelector('script[type="module"]').textContent.replace(/import\s*\{[\s\S]*?\}\s*from\s*"[^"]+";/g,'');
 w.eval(`(function(){const {${Object.keys(w.__firebase).join(',')}}=window.__firebase;${script}\n})()`);
 const user={uid:'real-user',displayName:'Real Person',email:'real@example.com',providerData:[{providerId:'google.com'}]};
 async function login(u=user){auth.currentUser=u;callback(u);await new Promise(r=>setImmediate(r));}
 w.__setWishes([{id:'private-id',expectation:'需要防水',priceMin:100,priceMax:300,type:'必要',category:'用品',brand1:'NIKE',brand2:'nike',wisherUid:'secret',wisherName:'Private Person'}]);
 return {requests,popups,auth,login,user};
}
test('real page OAuth wiring gates consent, uses same account, renders text safely and sends full deterministic payload without preview or modal (mocked Firebase/API)',async()=>{
 const p=page(),h=connect(p),{w}=p;await h.login();
 const get=id=>w.document.getElementById(id);
 for(const id of ['ai-status','ai-payload-preview','ai-local-stats'])assert.equal(get(id),null);
 const consent=get('ai-consent').parentElement.textContent;assert.doesNotMatch(consent,/預覽/);assert.match(consent,/Google/);assert.match(consent,/費用/);assert.match(consent,/去識別/);
 assert.ok(get('keyword-cloud-container'));assert.ok(get('brand-cloud-container'));
 assert.ok(get('ai-project-id'),'project ID control exists');get('ai-project-id').value='my-project-123';get('ai-prompt-input').value='分析';
 await w.handleAISubmit();assert.equal(h.requests.length,0);
 await w.authorizeGemini();assert.equal(h.popups.length,0);
 get('ai-consent').checked=true;await w.authorizeGemini();assert.equal(h.popups.length,1);assert.equal(h.popups[0][0],h.user);
 assert.deepEqual(h.popups[0][1].scopes,[
  'https://www.googleapis.com/auth/cloud-platform',
  'https://www.googleapis.com/auth/generative-language.retriever'
 ]);assert.equal(h.requests.length,0);
 let confirms=0;w.confirm=()=>{confirms++;return false;};await w.handleAISubmit();
 assert.equal(confirms,0);assert.equal(p.alerts.length,0);assert.equal(h.requests.length,1,get('ai-feedback').textContent);
 assert.equal(h.requests[0][1].headers['x-goog-user-project'],'my-project-123');assert.equal(h.requests[0][1].headers.Authorization,'Bearer test-access');
 assert.equal(get('ai-chat-messages').querySelectorAll('img').length,0);assert.match(get('ai-chat-messages').textContent,/<img/);
 const payload=JSON.parse(JSON.parse(h.requests[0][1].body).contents[0].parts[0].text);
 const expected=w.GeminiAnalysis.buildPayload('分析',w.getAIWishes(),h.user);
 assert.deepEqual(payload,JSON.parse(JSON.stringify(expected)));
 assert.equal(payload.stats.budget.meanMidpoint,200);assert.deepEqual(payload.stats.brands,[{brand:'nike',count:1}]);
 assert.deepEqual(payload.wishes,[{alias:'W001',title:'',budget:{min:100,max:300},expectation:'需要防水'}]);
 assert.doesNotMatch(JSON.stringify(payload),/private-id|secret|Private Person|real@example.com|real-user/);
 for(const id of ['ai-status','ai-payload-preview','ai-local-stats'])assert.equal(get(id),null);
 assert.doesNotMatch(get('ai-chat-messages').textContent,/預覽/);
 assert.equal(get('ai-submit-btn').disabled,false);await h.login(null);assert.equal(get('ai-consent').checked,false);
 await h.login();get('ai-consent').checked=true;await w.handleAISubmit();assert.equal(h.requests.length,1);
 w.close();
});
test('wish card uses the requested Pinterest image as local no-reference fallback',()=>{
 const {w}=page();
 w.__setWishes([{id:'no-image-wish',type:'必要',title:'測試願望',expectation:'測試期待',priceMin:10,priceMax:20,
  createdDate:'2026/10/25',deadline:'2027/10/25',category:'用品',kw1:'測試',kw2:'',kw3:'',brand1:'',brand2:'',brand3:'',imgUrl:'',status:'待磋商',wisherName:'測試者'}]);
 w.renderWishes();
 const img=w.document.querySelector('#wishes-grid-container img');
 assert.ok(img,'wish card should render an image element');
 assert.equal(img.getAttribute('src'),'assets/no-reference-image.jpg');
 assert.match(img.getAttribute('alt'),/無參考圖/);
 const bytes=fs.readFileSync('assets/no-reference-image.jpg');
 assert.equal(bytes[0],0xff);assert.equal(bytes[1],0xd8);
 w.close();
});
test('platform-ideas copy matches GitHub Pages wording while preserving Firebase page structure',()=>{
 const {w}=page();const hero=w.document.getElementById('page-hero');
 const intro=hero.querySelector('h1').nextElementSibling.textContent.split(/\s+/).join(' ').trim();
 assert.equal(intro,'擺脫廣告中介束縛，讓用戶自主公開個人喜好。 讓商家直接找到對產品感興趣的你，將省下的廣告行銷費用，全數化為 SurveyCoin 回饋給你！');
 const cards=[...hero.querySelectorAll('.grid.grid-cols-1.md\\:grid-cols-3 > div')];
 assert.equal(cards.length,3);
 const copy=cards.map(card=>({heading:card.querySelector('h3').textContent.trim(),items:[...card.querySelectorAll('li')].map(li=>li.textContent.trim().split(String.fromCharCode(10)).map(s=>s.trim()).join(' '))}));
 assert.deepEqual(copy,[
  {heading:'痛點與目標',items:['• 廣告霸權：Google利用用戶隱私作為主要廣告營收。','• 成本轉嫁：商家將廣告成本轉嫁到商品售價上。','• 資源浪費：供需失衡導致過季(過期)商品被燒毀/棄置。']},
  {heading:'運作機制',items:['• 隱私自主：用戶自願公開「想要/必要」購物需求。','• 去中間人：商家直接找到對其產品感興趣的買家。','• 精準供應：商家事前精準掌握人數，避免過度生產。']},
  {heading:'SurveyPool & SurveyCoin(SC)',items:['• SurveyPool：承載大眾願望清單的公開媒合平台。','• SurveyCoin：1 SC = NTD $1 現金折抵無上限。','• 互動磋商：使用者可同時扮演需求方與供給方。']}
 ]);
 w.close();
});
test('Firebase trend page adopts GitHub trend copy and keeps the Firebase AI analyzer',()=>{
 const {w}=page();const trend=w.document.getElementById('page-trend');
 const header=trend.children[0];
 assert.equal(header.querySelector('.inline-block').textContent.trim(),'願望風向球');
 assert.equal(header.querySelector('h2').textContent.trim(),'看看大家最近都在許什麼願');
 assert.equal(header.querySelector('p').textContent.split(String.fromCharCode(10)).map(s=>s.trim()).filter(Boolean).join(' '),
  '彙整目前許願池上所有願望的「三個關鍵字」與「品牌偏好」，字體越大代表出現次數越多，隨著願望數量增加即時動態更新。亦可透過與【AI 神燈精靈】對話來獲取最新的願望洞察！');
 const keyword=trend.querySelector('#keyword-cloud-container').previousElementSibling.textContent;
 assert.ok(keyword.includes('資料來源：所有願望的關鍵字（滑鼠移到文字上可看總次數）'));
 const brand=trend.querySelector('#brand-cloud-container').previousElementSibling.textContent;
 assert.ok(brand.includes('資料來源：所有願望的品牌偏好（滑鼠移到文字上可看總次數）'));
 for(const id of ['ai-advanced-settings','ai-project-id','ai-model-id','ai-consent','ai-authorize-btn','ai-chat-messages','ai-prompt-input','ai-submit-btn','ai-feedback'])
  assert.ok(trend.querySelector(`#${id}`),`Firebase AI feature ${id} should remain`);
 w.close();
});
test('Firebase trend page applies the three annotated copy changes and preserves AI controls',()=>{
 const {w}=page();const trend=w.document.getElementById('page-trend');
 const intro=trend.children[0].querySelector('p').textContent.split(String.fromCharCode(10)).map(s=>s.trim()).filter(Boolean).join(' ');
 assert.equal(intro,'彙整目前許願池上所有願望的「三個關鍵字」與「品牌偏好」，字體越大代表出現次數越多，隨著願望數量增加即時動態更新。亦可透過與【AI 神燈精靈】對話來獲取最新的願望洞察！');
 const ai=trend.querySelector('#ai-advanced-settings').parentElement.parentElement;
 assert.equal(ai.querySelector('h3').textContent.trim(),'AI 神燈精靈');
 assert.equal(ai.querySelector('h3').nextElementSibling.textContent.trim(),'即時檢視數據資料庫，精準分析願望趨勢');
 for(const id of ['ai-project-id','ai-model-id','ai-consent','ai-authorize-btn','ai-chat-messages','ai-prompt-input','ai-submit-btn','ai-feedback'])
  assert.ok(trend.querySelector(`#${id}`),`AI feature ${id} should remain`);
 w.close();
});
test('real page brand cloud deduplicates normalized mentions and excludes built-in demo wishes from AI',()=>{
 const {w}=page();w.__setWishes([{id:'wish-101',expectation:'內建示範'}, {id:'user-wish',brand1:'ＮＩＫＥ',brand2:'nike',brand3:'Nike',expectation:'防水'}]);
 w.renderWishTrendClouds();const cloud=w.document.getElementById('brand-cloud-container');
 assert.equal(cloud.querySelectorAll('span').length,1);assert.equal(cloud.querySelector('span').title,'出現 1 次');
 assert.deepEqual(Array.from(w.getAIWishes(),x=>x.id),['user-wish']);w.close();
});
test('trend AI omits preset prompt buttons but retains manual analysis',()=>{
 const {w}=page();
 const trend=w.document.getElementById('page-trend');
 assert.ok(trend.querySelector('#ai-prompt-input'));
 assert.ok(trend.querySelector('#ai-submit-btn'));
 assert.equal(trend.textContent.includes('快速快捷提問'),false);
 assert.equal(trend.querySelectorAll('[onclick^="askAIPrompt("]').length,0);
 w.close();
});
test('IME confirmation Enter never sends an unfinished AI prompt; later Enter sends once',async()=>{
 const p=page(),h=connect(p);const get=await ready(p,h);await p.w.authorizeGemini();
 const input=get('ai-prompt-input');input.value='未完成的選字';
 for(const name of ['keydown','compositionstart','compositionend']) {
  const source=input.getAttribute(`on${name}`);
  if(source) input.addEventListener(name,p.w.Function('event',source));
 }
 function enter(extra={}) {input.dispatchEvent(new p.w.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true,...extra}));}
 enter({isComposing:true});assert.equal(h.requests.length,0,'isComposing Enter');
 enter({keyCode:229});assert.equal(h.requests.length,0,'keyCode 229 Enter');
 input.dispatchEvent(new p.w.CompositionEvent('compositionstart',{bubbles:true}));
 assert.equal(input.dataset.imeComposing,'true','composition state');
 enter();
 await new Promise(r=>setImmediate(r));
 assert.equal(h.requests.length,0);
 input.dispatchEvent(new p.w.CompositionEvent('compositionend',{bubbles:true}));
 input.value='完整問題';enter();
 await new Promise(r=>setImmediate(r));
 assert.equal(h.requests.length,1);
 const payload=JSON.parse(JSON.parse(h.requests[0][1].body).contents[0].parts[0].text);
 assert.equal(payload.question,'完整問題');
 p.w.close();
});
test('a second successful analysis replaces the previous result',async()=>{
 const p=page();let count=0;
 const h=connect(p,{fetch:async()=>({ok:true,json:async()=>({candidates:[{content:{parts:[{text:`第${++count}次洞察 [W001]`}]}}]})})});
 const get=await ready(p,h);await p.w.authorizeGemini();
 get('ai-prompt-input').value='第一個問題？';
 await p.w.handleAISubmit();assert.match(get('ai-chat-messages').textContent,/第1次洞察/);
 assert.match(get('ai-chat-messages').textContent,/Q[：:]\s*第一個問題/);
 assert.match(get('ai-chat-messages').textContent,/A[：:]/);
 get('ai-prompt-input').value='第二個問題？';
 await p.w.handleAISubmit();
 assert.equal(h.requests.length,2);
 assert.equal(get('ai-chat-messages').children.length,1);
 assert.match(get('ai-chat-messages').textContent,/Q[：:]\s*第二個問題/);
 assert.match(get('ai-chat-messages').textContent,/A[：:]/);
 assert.match(get('ai-chat-messages').textContent,/第2次洞察/);
 assert.doesNotMatch(get('ai-chat-messages').textContent,/第1次洞察/);
 assert.doesNotMatch(get('ai-chat-messages').textContent,/第一個問題/);
 p.w.close();
});
test('consent discloses anonymized titles and per-wish budget ranges sent to Google',()=>{
 const p=page();
 const disclosure=p.w.document.getElementById('ai-consent').closest('label').textContent;
 assert.match(disclosure,/標題/);
 assert.match(disclosure,/預算/);
 assert.match(disclosure,/Google/);
 p.w.close();
});
async function ready(p,h) {
 await h.login();const get=id=>p.w.document.getElementById(id);
 get('ai-project-id').value='my-project-123';get('ai-consent').checked=true;get('ai-prompt-input').value='分析';p.w.confirm=()=>true;
 return get;
}
test('UI consent alone never sends before OAuth authorization (mocked Firebase/API)',async()=>{
 const p=page(),h=connect(p);const get=await ready(p,h);await p.w.handleAISubmit();
 assert.equal(h.requests.length,0);assert.match(get('ai-feedback').textContent,/授權/);assert.equal(get('ai-submit-btn').disabled,false);p.w.close();
});
test('UI aborts on logout, suppresses stale response and ignores duplicate click (mocked Firebase/API)',async()=>{
 let finish,signal;const p=page(),h=connect(p,{fetch:(_,o)=>{signal=o.signal;return new Promise(r=>{finish=r;});}});const get=await ready(p,h);
 await p.w.authorizeGemini();const pending=p.w.handleAISubmit();await p.w.handleAISubmit();assert.equal(h.requests.length,1);assert.equal(get('ai-submit-btn').disabled,true);
 await h.login(null);assert.equal(signal.aborted,true);await pending;
 finish({ok:true,json:async()=>({candidates:[{content:{parts:[{text:'STALE [W001]'}]}}]})});await new Promise(r=>setImmediate(r));
 assert.ok(!get('ai-chat-messages').textContent.includes('STALE'));assert.equal(get('ai-submit-btn').disabled,false);assert.equal(get('ai-consent').checked,false);p.w.close();
});
test('UI account switch and project change clear consent and prior authorization (mocked Firebase/API)',async()=>{
 const p=page(),h=connect(p);const get=await ready(p,h);await p.w.authorizeGemini();
 await h.login({...h.user,uid:'other-google'});assert.equal(get('ai-consent').checked,false);
 get('ai-consent').checked=true;await p.w.handleAISubmit();assert.equal(h.requests.length,0);
 await p.w.authorizeGemini();get('ai-project-id').value='another-project';get('ai-project-id').dispatchEvent(new p.w.Event('input'));
 assert.equal(get('ai-consent').checked,false);get('ai-consent').checked=true;await p.w.handleAISubmit();assert.equal(h.requests.length,0);p.w.close();
});
for(const code of [401,403,429])test(`UI HTTP ${code} error restores controls without fake output (mocked Firebase/API)`,async()=>{
 const p=page(),h=connect(p,{fetch:async()=>({ok:false,status:code})});const get=await ready(p,h);await p.w.authorizeGemini();await p.w.handleAISubmit();
 assert.match(get('ai-feedback').textContent,new RegExp(String(code)));assert.equal(get('ai-submit-btn').disabled,false);assert.equal(get('ai-chat-messages').children.length,0);
 if(code===401){await p.w.handleAISubmit();assert.equal(h.requests.length,1);}p.w.close();
});
test('UI popup cancellation does not fetch or leak error details (mocked Firebase/API)',async()=>{
 const p=page(),h=connect(p,{popupError:Object.assign(new Error('SECRET'),{code:'auth/popup-closed-by-user'})});const get=await ready(p,h);
 await p.w.authorizeGemini();assert.match(get('ai-feedback').textContent,/取消/);assert.ok(!get('ai-feedback').textContent.includes('SECRET'));assert.equal(get('ai-authorize-btn').disabled,false);assert.equal(h.requests.length,0);p.w.close();
});
test('remembered project survives reload but real OAuth token, consent and identity do not (mocked Firebase/API)',async()=>{
 const key='surveypool.gemini.quotaProjectId.v1';
 const p=page(),h=connect(p),get=await ready(p,h);
 get('ai-project-id').dispatchEvent(new p.w.Event('input'));get('ai-consent').checked=true;
 await p.w.authorizeGemini();assert.equal(h.popups.length,1);
 assert.deepEqual(Object.keys(p.w.localStorage),[key]);assert.equal(p.w.localStorage.getItem(key),'my-project-123');
 assert.equal(p.w.sessionStorage.length,0);
 const next=page();next.w.localStorage.setItem(key,p.w.localStorage.getItem(key));const h2=connect(next);await h2.login();
 assert.equal(next.w.document.getElementById('ai-project-id').value,'my-project-123');
 assert.equal(next.w.document.getElementById('ai-consent').checked,false);
 next.w.document.getElementById('ai-consent').checked=true;next.w.document.getElementById('ai-prompt-input').value='分析';next.w.confirm=()=>true;
 await next.w.handleAISubmit();assert.equal(h2.requests.length,0);assert.equal(h2.popups.length,0);
 assert.match(next.w.document.getElementById('ai-feedback').textContent,/授權/);
 p.w.close();next.w.close();
});
test('mounted guest/non-Google guards never open application dialogs',async()=>{
 const p=page(),h=connect(p);await h.login({...h.user,providerData:[]});
 await p.w.geminiUI.submit();await p.w.geminiUI.authorize();
 assert.equal(p.alerts.length,0);assert.equal(h.requests.length,0);assert.equal(h.popups.length,0);
 assert.match(p.w.document.getElementById('ai-feedback').textContent,/Google.*登入/);
 assert.doesNotMatch(fs.readFileSync('gemini-analysis.js','utf8'),/\b(?:alert|confirm)\s*\(/);
 assert.doesNotMatch(html,/\b(?:alert|confirm)\s*\(/);
 p.w.close();
});
test('authorization and analysis show short inline pending feedback (mocked Firebase/API)',async()=>{
 const p=page();let resolveFetch;
 const h=connect(p,{fetch:()=>new Promise(r=>{resolveFetch=r;})});const get=await ready(p,h);
 const authorization=p.w.authorizeGemini();
 assert.match(get('ai-feedback').textContent,/正在.*授權|等待.*授權/);assert.equal(get('ai-authorize-btn').disabled,true);
 await authorization;assert.match(get('ai-feedback').textContent,/已授權/);
 const submission=p.w.handleAISubmit();assert.match(get('ai-feedback').textContent,/正在分析/);
 assert.ok(get('ai-feedback').textContent.length<100);assert.equal(get('ai-submit-btn').disabled,true);
 resolveFetch({ok:true,json:async()=>({candidates:[{content:{parts:[{text:'防水 [W001]'}]}}]})});await submission;
 assert.equal(get('ai-feedback').textContent,'分析完成。');assert.equal(get('ai-submit-btn').disabled,false);p.w.close();
});
module.exports={page};
