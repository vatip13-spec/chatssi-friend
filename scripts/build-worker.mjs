import {readFile,writeFile,mkdir} from 'node:fs/promises';
const root=new URL('../',import.meta.url);
const read=path=>readFile(new URL(path,root),'utf8');
const assets={};
for(const [path,file,type] of [
  ['/','admin/index.html','text/html; charset=utf-8'],
  ['/admin.css','admin/admin.css','text/css; charset=utf-8'],
  ['/admin.js','admin/admin.js','text/javascript; charset=utf-8'],
  ['/shared.js','docs/shared.js','text/javascript; charset=utf-8'],
  ['/preview','preview/index.html','text/html; charset=utf-8'],
  ['/preview/','preview/index.html','text/html; charset=utf-8'],
  ['/preview/app.js','preview/app.js','text/javascript; charset=utf-8'],
  ['/preview/shared.js','preview/shared.js','text/javascript; charset=utf-8']
])assets[path]={body:await read(file),type};
assets['/preview/style.css']={body:(await read('docs/style.css'))+'\n'+await read('preview/style.css'),type:'text/css; charset=utf-8'};
const parts=[`const ASSETS=${JSON.stringify(assets)};`,await read('docs/shared.js'),await read('worker/model.js'),await read('worker/index.js')];
const source=parts.map(part=>part.replace(/^import .*?;\n/gm,'')).join('\n');
await mkdir(new URL('.build/',root),{recursive:true});
await writeFile(new URL('.build/worker.mjs',root),source);
console.log(`Worker built: ${Buffer.byteLength(source).toLocaleString()} bytes`);
