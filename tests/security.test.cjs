const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
test('legacy analyzeWishes fails closed without loading upstream SDK or database',async()=>{
 const source=fs.readFileSync('functions/index.js','utf8');
 const sandbox={exports:{},require:name=>{assert.equal(name,'firebase-functions','only HTTPS wrapper may load');return {https:{onRequest:fn=>fn}};}};
 assert.doesNotThrow(()=>vm.runInNewContext(source,sandbox),'legacy entry must parse and fail closed');
 for(const method of ['GET','POST','OPTIONS']){
  let status,body;const res={set(){},status(n){status=n;return this;},json(x){body=x;return this;},send(x){body=x;return this;}};
  await sandbox.exports.analyzeWishes({method,body:{prompt:'bypass'}},res);
  assert.equal(status,410);assert.match(JSON.stringify(body),/retired|停用/);
 }
});
test('hosting public root excludes functions, test artifacts and setup docs',()=>{
 const ignore=JSON.parse(fs.readFileSync('firebase.json','utf8')).hosting.ignore;
 for(const path of ['functions/**','tests/**','docs/**'])assert.ok(ignore.includes(path),path);
});
