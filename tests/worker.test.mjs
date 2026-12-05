import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker,{limitedBody} from '../.build/worker.mjs';
const origin='https://admin.example';
const initial={version:1,updatedAt:null,worlds:[{id:'world-1',name:'세계관'}],characters:[],personas:[]};
const revision='a'.repeat(40);
function environment(){const values=new Map();return{ADMIN_PASSWORD:'test-only-password',SESSION_SECRET:'test-only-secret-with-more-than-thirty-two-bytes',CONFIG:{get:async key=>values.get(key)||null,put:async(key,value)=>values.set(key,value)},LOGIN_LIMITER:{limit:async()=>({success:true})}};}
async function request(env,path,body,session={},extra={}){return worker.fetch(new Request(origin+path,{method:body===undefined?'GET':'POST',headers:{Origin:origin,...(body===undefined?{}:{'Content-Type':'application/json'}),...(session.cookie?{Cookie:session.cookie}:{}),...(session.csrf?{'X-CSRF-Token':session.csrf}:{}),...extra},...(body===undefined?{}:{body:JSON.stringify(body)})}),env);}
async function login(env){const r=await request(env,'/api/login',{password:env.ADMIN_PASSWORD});assert.equal(r.status,200);const cookie=r.headers.get('set-cookie');assert.match(cookie,/HttpOnly/);assert.match(cookie,/Secure/);assert.match(cookie,/SameSite=Strict/);return{cookie:cookie.split(';')[0],...(await r.json())};}
function mockGithub({conflict=false,failBlob=false,failReleaseAsset=false,catalog=initial}={}){const calls=[];return{calls,fetch:async(url,options={})=>{const path=new URL(url).pathname,body=options.body?JSON.parse(options.body):null;calls.push({path,method:options.method||'GET',body});let value;
  if(path.endsWith('/git/ref/heads/main'))value={object:{sha:conflict?'b'.repeat(40):revision}};
  else if(/\/git\/commits\/[ab]{40}$/.test(path))value={tree:{sha:'old-tree'}};
  else if(path.endsWith('/contents/docs/data/catalog.json'))return new Response(JSON.stringify(catalog));
  else if(path.endsWith('/git/blobs')){if(failBlob||(failReleaseAsset&&body.content.startsWith('<!doctype html>')))return Response.json({message:'error'},{status:500});value={sha:'blob-sha'};}
  else if(path.endsWith('/git/trees'))value={sha:'new-tree'};
  else if(path.endsWith('/git/commits'))value={sha:'c'.repeat(40)};
  else if(path.endsWith('/git/refs/heads/main'))value={object:{sha:body.sha}};
  else if(path.endsWith('/chatssi-friend'))value={full_name:'vatip13-spec/chatssi-friend',permissions:{push:true}};
  else throw new Error('Unexpected GitHub call: '+path);
  return Response.json(value);
}};}
test('unauthorized writes and foreign origins are rejected',async()=>{const env=environment();assert.equal((await request(env,'/api/publish',{})).status,401);assert.equal((await request(env,'/api/login',{password:env.ADMIN_PASSWORD},{},{Origin:'https://evil.example'})).status,403);assert.equal((await request(env,'/api/login',{password:'wrong'})).status,401);});
test('rate limiting, signed session, tampering, CSRF and logout',async()=>{const env=environment();const session=await login(env);assert.equal((await request(env,'/api/session',undefined,session)).status,200);assert.equal((await (await request(env,'/api/session',undefined,{cookie:session.cookie+'tamper'})).json()).authenticated,false);assert.equal((await request(env,'/api/publish',{}, {cookie:session.cookie})).status,403);assert.equal((await request(env,'/api/publish',{}, {...session,csrf:'%%%'})).status,403);const logout=await request(env,'/api/logout',{},session);assert.match(logout.headers.get('set-cookie'),/Max-Age=0/);env.LOGIN_LIMITER.limit=async()=>({success:false});assert.equal((await request(env,'/api/login',{password:env.ADMIN_PASSWORD})).status,429);});
test('bounded stream rejects oversized bodies even without Content-Length',async()=>{await assert.rejects(()=>limitedBody(new Request(origin,{method:'POST',body:'x'.repeat(20)}),10),{status:413});});
test('before GitHub connection, catalog loads through public raw files without REST limits',async()=>{const env=environment(),session=await login(env),original=globalThis.fetch;globalThis.fetch=async url=>{assert.equal(new URL(url).hostname,'raw.githubusercontent.com');return Response.json(initial);};try{const r=await request(env,'/api/catalog',undefined,session);assert.equal(r.status,200);const data=await r.json();assert.equal(data.connected,false);assert.equal(data.revision,null);assert.deepEqual(data.catalog,initial);}finally{globalThis.fetch=original;}});
test('connection stores only an encrypted GitHub credential',async()=>{const env=environment(),session=await login(env),original=globalThis.fetch,mock=mockGithub();globalThis.fetch=mock.fetch;try{const token='github_pat_test_example_credential';const r=await request(env,'/api/connection',{token},session);assert.equal(r.status,200);const stored=await env.CONFIG.get('github-token');assert.ok(stored);assert.ok(!stored.includes(token));assert.ok(JSON.parse(stored).iv);}finally{globalThis.fetch=original;}});
test('publish uses a single fast-forward ref update after all blobs, tree and commit',async()=>{const env=environment(),session=await login(env),original=globalThis.fetch,mock=mockGithub();env.GITHUB_TOKEN='test-token';globalThis.fetch=mock.fetch;try{const r=await request(env,'/api/publish',{revision,catalog:initial,images:[]},session);assert.equal(r.status,200);const result=await r.json();assert.equal(result.revision,'c'.repeat(40));const writes=mock.calls.filter(c=>c.method!=='GET');assert.deepEqual(writes.map(c=>c.path.split('/git/')[1]),['blobs','trees','commits','refs/heads/main']);assert.equal(writes.at(-1).body.force,false);assert.deepEqual(writes[2].body.parents,[revision]);assert.equal(writes[1].body.tree[0].path,'docs/data/catalog.json');}finally{globalThis.fetch=original;}});
test('conflicting revisions and failed uploads never update the public branch',async()=>{for(const config of [{conflict:true},{failBlob:true}]){const env=environment(),session=await login(env),original=globalThis.fetch,mock=mockGithub(config);env.GITHUB_TOKEN='test-token';globalThis.fetch=mock.fetch;try{const r=await request(env,'/api/publish',{revision,catalog:initial,images:[]},session);assert.ok(r.status>=400);assert.equal(mock.calls.filter(c=>c.path.endsWith('/git/refs/heads/main')).length,0);}finally{globalThis.fetch=original;}}});
test('image references require actual uploads and HTML assets cannot execute inline code',async()=>{const env=environment(),session=await login(env),original=globalThis.fetch,mock=mockGithub();env.GITHUB_TOKEN='test-token';globalThis.fetch=mock.fetch;try{const catalog={...initial,personas:[{id:'p1',name:'persona',worldId:'world-1',characterId:null,description:'',sheet:'test',keywords:[],tokens:null,image:'images/'+'a'.repeat(64)+'.webp'}]};assert.equal((await request(env,'/api/publish',{revision,catalog,images:[]},session)).status,400);assert.equal(mock.calls.some(c=>c.method==='POST'),false);const html=await worker.fetch(new Request(origin),env);assert.equal(html.status,200);assert.match(html.headers.get('Content-Security-Policy'),/script-src 'self'/);assert.doesNotMatch(await html.text(),/onclick=|<script>(?!<)/);}finally{globalThis.fetch=original;}});

test('intro-only publication keeps all private text out of GitHub payload',async()=>{const env=environment(),session=await login(env),original=globalThis.fetch,mock=mockGithub();env.GITHUB_TOKEN='test-token';globalThis.fetch=mock.fetch;try{const catalog={...initial,personas:[{id:'private1',name:'샘플',worldId:'world-1',characterId:null,description:'공개 소개',sheet:'PRIVATE ORIGINAL SECRET',translation:'PRIVATE TRANSLATION SECRET',introduction:'PRIVATE INTRO SECRET',released:false,keywords:['PRIVATE KEYWORD'],tokens:null,image:null}]};const result=await request(env,'/api/publish',{revision,catalog,images:[]},session);assert.equal(result.status,200);const writes=mock.calls.filter(c=>c.method!=='GET');const blob=writes.find(c=>c.path.endsWith('/git/blobs')).body.content;assert.ok(blob.includes('공개 소개'));assert.ok(!blob.includes('PRIVATE'));const data=JSON.parse(blob);assert.ok(data.privateKey);const privateData=await env.CONFIG.get('catalog:'+data.privateKey);assert.ok(privateData.includes('PRIVATE ORIGINAL SECRET'));}finally{globalThis.fetch=original;}});

test('bulk release publishes every world and includes token counts in the public release',async()=>{
  const env=environment(),session=await login(env),original=globalThis.fetch,mock=mockGithub();
  env.GITHUB_TOKEN='test-token';globalThis.fetch=mock.fetch;
  try{
    const catalog={...initial,worlds:[...initial.worlds,{id:'world-2',name:'다른 세계관'}],personas:[0,1,2].map(i=>({id:'p'+i,name:'페르소나 '+i,worldId:i===2?'world-2':'world-1',characterId:null,description:'소개 '+i,sheet:'ORIGINAL '+i,translation:'TRANSLATION '+i,introduction:'INTRO '+i,released:i===1,keywords:['KEY '+i],tokens:1000+i,image:null}))};
    const r=await request(env,'/api/publish',{revision,catalog,images:[],releaseAll:true,releaseConfirmation:{contents:true,publicAccess:true}},session);
    assert.equal(r.status,200);
    const result=await r.json();assert.ok(result.catalog.personas.every(p=>p.released));
    const publicData=JSON.parse(mock.calls.find(c=>c.path.endsWith('/git/blobs')).body.content);
    assert.equal(publicData.personas.length,3);
    for(const [i,p] of publicData.personas.entries()){
      assert.equal(p.released,true);assert.equal(p.sheet,'ORIGINAL '+i);
      assert.equal(p.translation,'TRANSLATION '+i);assert.equal(p.introduction,'INTRO '+i);
      assert.equal(p.tokens,1000+i);
    }
    const privateData=JSON.parse(await env.CONFIG.get('catalog:'+publicData.privateKey));
    assert.equal(privateData.personas[2].tokens,1002);
    assert.equal(mock.calls.filter(c=>c.path.endsWith('/git/refs/heads/main')).length,1);
  }finally{globalThis.fetch=original;}
});

test('preview data requires a password session and its HTML contains only a login shell',async()=>{
  const env=environment();
  assert.equal((await request(env,'/api/preview/catalog')).status,401);
  const html=await request(env,'/preview');assert.equal(html.status,200);
  assert.equal(html.headers.get('Cache-Control'),'no-store');
  const text=await html.text();assert.match(text,/type="password"/);assert.match(text,/id="storeView" hidden/);
  assert.doesNotMatch(text,/PRIVATE ORIGINAL|catalog:\{|"personas":/);
});
test('full preview reads private contents without publishing or changing any release state',async()=>{
  const env=environment(),session=await login(env),original=globalThis.fetch,mock=mockGithub();env.GITHUB_TOKEN='test-token';
  const full={...initial,personas:[{id:'p1',name:'Name',sheet:'PRIVATE ORIGINAL',introduction:'PRIVATE INTRO',translation:'PRIVATE KOREAN',keywords:['PRIVATE KEY'],released:false,tokens:999,image:null}]};
  const saved=JSON.stringify(full);await env.CONFIG.put('catalog:preview-key',saved);
  globalThis.fetch=(url,options)=>new URL(url).pathname.endsWith('/contents/docs/data/catalog.json')
    ? Promise.resolve(Response.json({...initial,privateKey:'preview-key',personas:[{id:'p1',name:'Name',released:false}]})):mock.fetch(url,options);
  try{
    const r=await request(env,'/api/preview/catalog',undefined,session);assert.equal(r.status,200);
    const result=await r.json();assert.equal(result.preview,true);assert.equal(result.catalog.personas[0].released,true);
    assert.equal(result.catalog.personas[0].sheet,'PRIVATE ORIGINAL');assert.equal(result.catalog.personas[0].translation,'PRIVATE KOREAN');assert.deepEqual(result.catalog.personas[0].keywords,['PRIVATE KEY']);
    assert.equal(result.catalog.personas[0].tokens,999);assert.equal(Object.hasOwn(result.catalog,'privateKey'),false);
    assert.equal(await env.CONFIG.get('catalog:preview-key'),saved);assert.ok(mock.calls.every(c=>c.method==='GET'));
    assert.equal(r.headers.get('Cache-Control'),'no-store');
  }finally{globalThis.fetch=original;}
});
test('preview fails closed when private catalog contents are unavailable',async()=>{
  const env=environment(),session=await login(env),original=globalThis.fetch;
  globalThis.fetch=async()=>Response.json({...initial,privateKey:'missing-private-data'});
  try{const r=await request(env,'/api/preview/catalog',undefined,session);assert.equal(r.status,503);assert.equal((await r.json()).catalog,undefined);}finally{globalThis.fetch=original;}
});

test('server refuses release without both confirmations, including ordinary publish requests',async()=>{
  const env=environment(),session=await login(env),original=globalThis.fetch,mock=mockGithub();env.GITHUB_TOKEN='test-token';globalThis.fetch=mock.fetch;
  const catalog={...initial,personas:[{id:'new-persona',name:'Name',worldId:'world-1',characterId:null,description:'',sheet:'PRIVATE SHEET',keywords:[],tokens:null,image:null,released:true}]};
  try{
    for(const releaseAll of [true,false])for(const releaseConfirmation of [undefined,{contents:true},{publicAccess:true},{contents:true,publicAccess:false}]){
      const r=await request(env,'/api/publish',{revision,catalog,images:[],releaseAll,releaseConfirmation},session);
      assert.equal(r.status,400);assert.match((await r.json()).error,/두 확인 항목/);
    }
    assert.ok(mock.calls.every(c=>c.method==='GET'));
  }finally{globalThis.fetch=original;}
});

test('full release writes tested page files and catalog in one final branch update',async()=>{
  const env=environment(),session=await login(env),original=globalThis.fetch,mock=mockGithub();env.GITHUB_TOKEN='test-token';globalThis.fetch=mock.fetch;
  try{
    const r=await request(env,'/api/publish',{revision,catalog:initial,images:[],releaseAll:true,releaseConfirmation:{contents:true,publicAccess:true}},session);assert.equal(r.status,200);
    const result=await r.json();assert.match(result.catalog.siteVersion,/^[a-f0-9]{64}$/);
    const tree=mock.calls.find(c=>c.path.endsWith('/git/trees')).body.tree;
    assert.deepEqual(tree.map(f=>f.path).sort(),['docs/.nojekyll','docs/app.js','docs/data/catalog.json','docs/index.html','docs/shared.js','docs/style.css']);
    const blobs=mock.calls.filter(c=>c.path.endsWith('/git/blobs')).map(c=>c.body.content);
    const html=blobs.find(b=>b.startsWith('<!doctype html>'));assert.ok(html);assert.doesNotMatch(html,/type="password"|preview-banner|noindex/);
    const app=blobs.find(b=>b.startsWith('import '));assert.match(app,/cartTokenTotal/);assert.match(app,/data-cart-name/);assert.doesNotMatch(app,/\/api\/preview|showLogin/);
    assert.equal(mock.calls.filter(c=>c.path.endsWith('/git/refs/heads/main')).length,1);assert.ok(mock.calls.at(-1).path.endsWith('/git/refs/heads/main'));
  }finally{globalThis.fetch=original;}
});
test('page asset upload failure leaves the public page and branch untouched',async()=>{
  const env=environment(),session=await login(env),original=globalThis.fetch,mock=mockGithub({failReleaseAsset:true});env.GITHUB_TOKEN='test-token';globalThis.fetch=mock.fetch;
  try{const r=await request(env,'/api/publish',{revision,catalog:initial,images:[],releaseAll:true,releaseConfirmation:{contents:true,publicAccess:true}},session);assert.ok(r.status>=400);assert.equal(mock.calls.some(c=>c.path.endsWith('/git/refs/heads/main')),false);assert.equal(mock.calls.some(c=>c.path.endsWith('/git/trees')),false);}finally{globalThis.fetch=original;}
});
test('ordinary saves after release preserve the public version and token totals without deploying new page files',async()=>{
  const previous={...initial,siteVersion:'previous-release-version',personas:[{id:'p1',name:'Name',worldId:'world-1',characterId:null,description:'',sheet:'Released',keywords:['Name'],tokens:321,image:null,released:true}]};
  const env=environment(),session=await login(env),original=globalThis.fetch,mock=mockGithub({catalog:previous});env.GITHUB_TOKEN='test-token';globalThis.fetch=mock.fetch;
  try{const r=await request(env,'/api/publish',{revision,catalog:{...previous,siteVersion:'forged-client-version'},images:[]},session);assert.equal(r.status,200);
    const data=JSON.parse(mock.calls.find(c=>c.path.endsWith('/git/blobs')).body.content);assert.equal(data.siteVersion,'previous-release-version');assert.equal(data.personas[0].tokens,321);
    const tree=mock.calls.find(c=>c.path.endsWith('/git/trees')).body.tree;assert.deepEqual(tree.map(f=>f.path),['docs/data/catalog.json']);
  }finally{globalThis.fetch=original;}
});
