import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {escapeHtml} from '../docs/shared.js';
import {makeLorebook,lorebookFilename} from '../preview/shared.js';

function page(){
  const elements=new Map(),events=new Map(),documentEvents=new Map();
  const get=id=>{if(!elements.has(id))elements.set(id,{value:'',textContent:'',innerHTML:'',hidden:false,style:{},scrollLeft:0,
    addEventListener(type,handler){events.set(id+':'+type,handler);},querySelectorAll(){return[];},
    classList:{toggle(){},contains(){return false;},add(){},remove(){}},focus(){}});return elements.get(id);};
  return{get,events,documentEvents,document:{getElementById:get,querySelectorAll:()=>[],addEventListener(type,handler){documentEvents.set(type,handler);},body:{style:{}}}};
}
const fixture={version:1,worlds:[{id:'w1',name:'세계 A'},{id:'w2',name:'세계 B'}],characters:[],personas:[0,1,2].map(i=>({id:'p'+i,name:'Name '+i,worldId:i===2?'w2':'w1',characterId:null,description:'소개',released:false,sheet:'Original '+i,tokens:123456,createdAt:'2026-12-04'}))};
async function admin(fail=false){
  const ui=page(),calls=[];
  const context=vm.createContext({document:ui.document,window:{addEventListener(){}},esc:escapeHtml,URL,Blob,crypto,setTimeout:()=>0,clearTimeout(){},
    fetch:async(path,options)=>{
      if(path==='/api/session')return Response.json({authenticated:true,csrf:'csrf'});
      if(path==='/api/catalog')return Response.json({catalog:structuredClone(fixture),revision:'a'.repeat(40),connected:true});
      assert.equal(path,'/api/publish');const body=JSON.parse(options.body);calls.push(body);
      if(fail)return Response.json({error:'게시 실패'},{status:409});
      return Response.json({catalog:{...body.catalog,personas:body.catalog.personas.map(p=>({...p,released:body.releaseAll||p.released}))},revision:'b'.repeat(40)});
    }});
  const source=(await readFile(new URL('../admin/admin.js',import.meta.url),'utf8')).replace(/^import .*;\n/,'').replace('void start();','globalThis.ready=start();');
  vm.runInContext(source,context);await context.ready;return{...ui,context,calls};
}
test('top release button includes hidden search results and publishes once',async()=>{
  const ui=await admin();ui.get('adminSearch').value='Name 0';await ui.events.get('adminSearch:input')();
  assert.doesNotMatch(ui.get('personaList').innerHTML,/Name 1|data-release=/);
  assert.equal(ui.get('releaseAll').disabled,true);
  ui.get('confirmReleaseContent').checked=true;await ui.events.get('confirmReleaseContent:change')();
  assert.equal(ui.get('releaseAll').disabled,true);
  ui.get('confirmReleasePublic').checked=true;await ui.events.get('confirmReleasePublic:change')();
  assert.equal(ui.get('releaseAll').disabled,false);
  await ui.events.get('releaseAll:click')();
  assert.equal(ui.calls.length,1);assert.equal(ui.calls[0].releaseAll,true);assert.equal(ui.calls[0].catalog.personas.length,3);
  assert.equal(ui.get('releaseAll').disabled,true);assert.equal(ui.get('releaseAll').textContent,'전체공개 업데이트');
});
test('failed bulk publication keeps unpublished release states and allows retry',async()=>{
  const ui=await admin(true);ui.get('confirmReleaseContent').checked=true;ui.get('confirmReleasePublic').checked=true;await ui.events.get('releaseAll:click')();
  assert.equal(ui.get('globalError').textContent,'게시 실패');assert.equal(ui.get('releaseAll').disabled,true);
  assert.equal(ui.get('confirmReleaseContent').checked,false);assert.equal(ui.get('confirmReleasePublic').checked,false);
  assert.equal(vm.runInContext('catalog.personas.every(p=>p.released===false)',ui.context),true);
});
test('public cards and cart omit token counts even when legacy data includes them',async()=>{
  const ui=page();ui.get('sort').value='new';
  const context=vm.createContext({document:ui.document,esc:escapeHtml,IMAGE_PATH:/^images\//,setTimeout:()=>0,clearTimeout(){},
    fetch:async()=>Response.json(fixture)});
  const source=(await readFile(new URL('../docs/app.js',import.meta.url),'utf8')).replace(/^import .*;\n/,'').replace('void load();','globalThis.ready=load();');
  vm.runInContext(source,context);await context.ready;
  assert.doesNotMatch(ui.get('grid').innerHTML,/123[,.]?456|토큰|class="token"/);
  vm.runInContext("cart.add('p0');openCart();",context);
  assert.doesNotMatch(ui.get('content').innerHTML,/123[,.]?456|토큰/);
  const html=await readFile(new URL('../docs/index.html',import.meta.url),'utf8');assert.doesNotMatch(html,/토큰|value="tokens"/);
});

test('bulk release cannot be triggered without both checks and editing resets them',async()=>{
  const ui=await admin();await ui.events.get('releaseAll:click')();assert.equal(ui.calls.length,0);
  ui.get('confirmReleaseContent').checked=true;await ui.events.get('releaseAll:click')();assert.equal(ui.calls.length,0);
  ui.get('confirmReleasePublic').checked=true;vm.runInContext('markDirty()',ui.context);
  assert.equal(ui.get('confirmReleaseContent').checked,false);assert.equal(ui.get('confirmReleasePublic').checked,false);assert.equal(ui.get('releaseAll').disabled,true);
});
test('cart edits survive reopening and modify only exported entry name and keywords on both pages',async()=>{
  for(const file of ['docs/app.js','preview/app.js']){
    const ui=page();ui.get('sort').value='new';const data=structuredClone(fixture);data.personas.forEach(p=>p.released=true);
    const context=vm.createContext({document:ui.document,esc:escapeHtml,IMAGE_PATH:/^images\//,makeLorebook,lorebookFilename,setTimeout:()=>0,clearTimeout(){},
      fetch:async path=>Response.json(path==='/api/session'?{authenticated:true,csrf:'csrf'}:path==='/api/preview/catalog'?{catalog:data}:data)});
    let source=(await readFile(new URL('../'+file,import.meta.url),'utf8')).replace(/^import .*;\n/,'');
    source=source.replace('void load();','globalThis.ready=load();').replace('void start();','globalThis.ready=start();');
    vm.runInContext(source,context);await context.ready;
    vm.runInContext("cart.add('p0');cart.add('p1');openCart();",context);
    assert.match(ui.get('content').innerHTML,/페르소나 전체 이름|data-cart-keywords/);
    ui.documentEvents.get('input')({target:{dataset:{cartName:'p0'},value:'New Full Name'}});
    ui.documentEvents.get('input')({target:{dataset:{cartKeywords:'p0'},value:'별칭, Alias\n한글키워드'}});
    ui.documentEvents.get('input')({target:{id:'filename',value:'나의 수정 모음'}});
    vm.runInContext("cart.delete('p1');openCart();",context);
    assert.match(ui.get('content').innerHTML,/New Full Name/);assert.match(ui.get('content').innerHTML,/나의 수정 모음/);
    const exported=JSON.parse(vm.runInContext("JSON.stringify(makeLorebook(selectedForExport(),'책'))",context));
    assert.equal(exported.entries[0].comment,'New Full Name');assert.deepEqual(exported.entries[0].key,['New Full Name','별칭','Alias','한글키워드']);
    assert.equal(exported.entries[0].content,'Original 0');assert.equal(vm.runInContext('catalog.personas[0].name',context),'Name 0');
  }
});

test('preview cart displays per-persona tokens and sums only selected registered values',async()=>{
  const ui=page();ui.get('sort').value='new';const data=structuredClone(fixture);
  data.personas.forEach(p=>p.released=true);data.personas[0].tokens=1234;data.personas[1].tokens=567;data.personas[2].tokens=null;
  const context=vm.createContext({document:ui.document,esc:escapeHtml,IMAGE_PATH:/^images\//,makeLorebook,lorebookFilename,setTimeout:()=>0,clearTimeout(){},
    fetch:async path=>Response.json(path==='/api/session'?{authenticated:true,csrf:'csrf'}:{catalog:data})});
  const source=(await readFile(new URL('../preview/app.js',import.meta.url),'utf8')).replace(/^import .*;\n/,'').replace('void start();','globalThis.ready=start();');
  vm.runInContext(source,context);await context.ready;
  vm.runInContext("cart.add('p0');cart.add('p1');openCart();",context);
  let html=ui.get('content').innerHTML;assert.match(html,/1,234 T/);assert.match(html,/567 T/);assert.match(html,/1,801 T/);
  assert.ok(html.indexOf('id="cartTokenTotal"')<html.indexOf('id="download"'));
  vm.runInContext("cart.add('p2');openCart();",context);html=ui.get('content').innerHTML;
  assert.match(html,/미입력/);assert.match(html,/1,801 T/);assert.match(html,/1개 항목은 토큰 미입력/);
  vm.runInContext("cart.delete('p0');openCart();",context);html=ui.get('content').innerHTML;assert.doesNotMatch(html,/1,801 T|1,234 T/);assert.match(html,/567 T/);
  vm.runInContext("catalog.personas[1].tokens=0;openCart();",context);assert.match(ui.get('content').innerHTML,/0 T/);assert.match(ui.get('content').innerHTML,/1개 항목은 토큰 미입력/);
  vm.runInContext("cart.clear();openCart();",context);assert.match(ui.get('content').innerHTML,/0 T/);assert.match(ui.get('content').innerHTML,/id="download" disabled/);
});
