import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {escapeHtml} from '../docs/shared.js';

function page(){
  const elements=new Map(),events=new Map();
  const get=id=>{if(!elements.has(id))elements.set(id,{value:'',textContent:'',innerHTML:'',hidden:false,style:{},scrollLeft:0,
    addEventListener(type,handler){events.set(id+':'+type,handler);},querySelectorAll(){return[];},
    classList:{toggle(){},contains(){return false;},add(){},remove(){}},focus(){}});return elements.get(id);};
  return{get,events,document:{getElementById:get,querySelectorAll:()=>[],addEventListener(){},body:{style:{}}}};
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
  assert.equal(ui.get('releaseAll').disabled,false);
  await ui.events.get('releaseAll:click')();
  assert.equal(ui.calls.length,1);assert.equal(ui.calls[0].releaseAll,true);assert.equal(ui.calls[0].catalog.personas.length,3);
  assert.equal(ui.get('releaseAll').disabled,true);assert.equal(ui.get('releaseAll').textContent,'전체공개 완료');
});
test('failed bulk publication keeps unpublished release states and allows retry',async()=>{
  const ui=await admin(true);await ui.events.get('releaseAll:click')();
  assert.equal(ui.get('globalError').textContent,'게시 실패');assert.equal(ui.get('releaseAll').disabled,false);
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
