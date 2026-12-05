import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {buildPublicBundle} from '../scripts/release-bundle.mjs';
import {escapeHtml as esc,IMAGE_PATH,makeLorebook,lorebookFilename} from '../preview/shared.js';
const root=new URL('../',import.meta.url),read=path=>readFile(new URL(path,root),'utf8');
async function inputs(){return{html:await read('preview/index.html'),app:await read('preview/app.js'),shared:await read('preview/shared.js'),style:(await read('docs/style.css'))+'\n'+await read('preview/style.css')};}
test('release is generated from the current preview and omits login and test controls',async()=>{
  const source=await inputs(),bundle=buildPublicBundle(source),html=bundle.files['docs/index.html'],app=bundle.files['docs/app.js'];
  assert.deepEqual(Object.keys(bundle.files).sort(),['docs/.nojekyll','docs/app.js','docs/index.html','docs/shared.js','docs/style.css']);
  assert.equal(bundle.files['docs/shared.js'],source.shared);assert.equal(bundle.files['docs/style.css'],source.style);
  assert.match(html,/id="storeView">/);assert.doesNotMatch(html,/loginView|type="password"|preview-banner|noindex|\/preview\//);
  assert.doesNotMatch(app,/\/api\/|\/preview\/|readApi|csrf|showLogin/);
  assert.match(app,/cartTokenTotal/);assert.match(app,/data-cart-name/);assert.match(app,/data-cart-keywords/);
  assert.match(html,new RegExp('app.js\\?v='+bundle.version));assert.match(app,new RegExp('shared.js\\?v='+bundle.version));
});
test('subsequent preview edits automatically change the bundled public version',async()=>{
  const source=await inputs(),before=buildPublicBundle(source),after=buildPublicBundle({...source,style:source.style+'\n.new-test-style{color:red}'});
  assert.notEqual(before.version,after.version);assert.match(after.files['docs/style.css'],/new-test-style/);
  assert.throws(()=>buildPublicBundle({...source,app:source.app.replace('// PREVIEW_SESSION_START','')}));
});
test('generated GitHub page renders the tested cart, totals, edited names and keywords',async()=>{
  const bundle=buildPublicBundle(await inputs());const nodes=new Map(),events=new Map();
  const get=id=>{if(!nodes.has(id))nodes.set(id,{value:'',textContent:'',innerHTML:'',hidden:false,style:{},scrollLeft:0,addEventListener(){},querySelectorAll(){return[];},classList:{contains(){return false;},add(){},remove(){}},focus(){}});return nodes.get(id);};
  const document={getElementById:get,addEventListener(type,handler){events.set(type,handler);},body:{style:{}}};get('sort').value='new';
  const catalog={worlds:[],characters:[],personas:[{id:'p0',name:'First',keywords:['old'],sheet:'Original text',tokens:400,released:true,createdAt:'2026-12-05'},{id:'p1',name:'Second',keywords:[],sheet:'Second text',tokens:600,released:true,createdAt:'2026-12-05'}]};
  const context=vm.createContext({document,esc,IMAGE_PATH,makeLorebook,lorebookFilename,setTimeout:()=>0,clearTimeout(){},fetch:async path=>{assert.equal(path,'./data/catalog.json');return Response.json(catalog);}});
  const app=bundle.files['docs/app.js'].replace(/^import .*;\n/,'').replace('void load();','globalThis.ready=load();');vm.runInContext(app,context);await context.ready;
  vm.runInContext("cart.add('p0');cart.add('p1');openCart();",context);assert.match(get('content').innerHTML,/1,000 T/);
  events.get('input')({target:{dataset:{cartName:'p0'},value:'New Full Name'}});events.get('input')({target:{dataset:{cartKeywords:'p0'},value:'New Key, 새 키'}});
  const book=JSON.parse(vm.runInContext("JSON.stringify(makeLorebook(selectedForExport(),'책'))",context));assert.equal(book.entries[0].comment,'New Full Name');assert.deepEqual(book.entries[0].key,['New Full Name','New Key','새 키']);assert.equal(book.entries[0].content,'Original text');
});
