import {IMAGE_PATH} from '../docs/shared.js';
import {HttpError,check,cleanCatalog,webpDimensions} from './model.js';
import {ASSETS} from './assets.js';
import {RELEASE_BUNDLE} from './release-bundle.js';
const REPO='vatip13-spec/chatssi-friend', BRANCH='main', CATALOG_PATH='docs/data/catalog.json';
const PUBLIC_URL='https://vatip13-spec.github.io/chatssi-friend/';
const COOKIE='__Host-persona_session',SESSION_SECONDS=8*60*60;
const encoder=new TextEncoder(),decoder=new TextDecoder();
const securityHeaders={
  'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
  'Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security':'max-age=31536000; includeSubDomains',
  'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: https://vatip13-spec.github.io; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
};
function response(data,status=200,extra={}){return Response.json(data,{status,headers:{...securityHeaders,...extra}});}
function encode64(bytes){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);}
function decode64(text){return Uint8Array.from(atob(text),x=>x.charCodeAt(0));}
function url64(bytes){return encode64(bytes).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function unurl64(text){return decode64(text.replace(/-/g,'+').replace(/_/g,'/'));}
async function hmacKey(secret){return crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);}
async function signature(secret,message){return new Uint8Array(await crypto.subtle.sign('HMAC',await hmacKey(secret),encoder.encode(message)));}
async function verifySignature(secret,message,sig){try{return await crypto.subtle.verify('HMAC',await hmacKey(secret),sig,encoder.encode(message));}catch{return false;}}
async function sessionFrom(request,env){
  const value=request.headers.get('Cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);if(!value||value.length>1000)return null;
  try{const [payload,sig,extra]=value.split('.');if(extra||!sig||!await verifySignature(env.SESSION_SECRET,`session:${payload}`,unurl64(sig)))return null;const data=JSON.parse(decoder.decode(unurl64(payload)));if(!Number.isInteger(data.exp)||data.exp<Date.now()/1000||typeof data.nonce!=='string')return null;return{...data,csrf:url64(await signature(env.SESSION_SECRET,`csrf:${data.nonce}`))};}catch{return null;}
}
async function newSession(env){const nonce=crypto.randomUUID(),exp=Math.floor(Date.now()/1000)+SESSION_SECONDS;const payload=url64(encoder.encode(JSON.stringify({nonce,exp})));return{cookie:`${COOKIE}=${payload}.${url64(await signature(env.SESSION_SECRET,`session:${payload}`))}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_SECONDS}`,csrf:url64(await signature(env.SESSION_SECRET,`csrf:${nonce}`))};}
async function encryptionKey(env){return crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',encoder.encode('github-token:'+env.SESSION_SECRET)),{name:'AES-GCM'},false,['encrypt','decrypt']);}
async function encryptToken(token,env){const iv=crypto.getRandomValues(new Uint8Array(12));return JSON.stringify({iv:encode64(iv),value:encode64(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},await encryptionKey(env),encoder.encode(token))))});}
async function githubToken(env){if(env.GITHUB_TOKEN)return env.GITHUB_TOKEN;const stored=await env.CONFIG.get('github-token');if(!stored)return null;const data=JSON.parse(stored);return decoder.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:decode64(data.iv)},await encryptionKey(env),decode64(data.value)));}
export async function limitedBody(request,limit){
  if(Number(request.headers.get('content-length'))>limit)throw new HttpError(413,'전송할 데이터가 너무 큽니다. 내용을 나누어 게시해 주세요.');
  if(!request.body)return '';const reader=request.body.getReader(),chunks=[];let length=0;
  try{for(;;){const {value,done}=await reader.read();if(done)break;length+=value.byteLength;if(length>limit){await reader.cancel();throw new HttpError(413,'전송할 데이터가 너무 큽니다.');}chunks.push(value);}}finally{reader.releaseLock();}
  const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}return decoder.decode(bytes);
}
async function jsonBody(request,limit=4096){try{return JSON.parse(await limitedBody(request,limit));}catch(e){if(e instanceof HttpError)throw e;throw new HttpError(400,'요청 내용을 읽지 못했습니다.');}}
async function github(token,path,options={}){
  const {method='GET',body,raw=false,binary=false}=options;
  const r=await fetch(`https://api.github.com/repos/${REPO}${path}`,{method,headers:{'Accept':raw||binary?'application/vnd.github.raw+json':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'chatssi-friend-admin',...(token?{Authorization:`Bearer ${token}`} : {}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(25000)});
  if(!r.ok){await r.body?.cancel();if(r.status===401)throw new HttpError(422,'GitHub 토큰이 만료되었거나 유효하지 않습니다. 연결 및 설정에서 다시 연결해 주세요.');if(r.status===403)throw new HttpError(422,'GitHub 권한 또는 API 사용 한도를 확인해 주세요. 저장소 Contents 읽기·쓰기 권한이 필요합니다.');if(r.status===404)throw new HttpError(422,'저장소 또는 파일을 찾지 못했습니다. 토큰의 저장소 접근 권한을 확인해 주세요.');if(r.status===409||r.status===422)throw new HttpError(409,'GitHub에 새 변경사항이 있거나 게시가 충돌했습니다. 백업을 내려받은 뒤 최신 내용을 다시 불러와 주세요.');throw new HttpError(502,'GitHub 응답이 지연되거나 요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.');}
  if(r.status===204)return null;if(binary)return r;if(raw)return limitedBody(r,1100000);return r.json();
}
async function snapshot(token){const ref=await github(token,`/git/ref/heads/${BRANCH}`);const revision=ref.object.sha;const commit=await github(token,`/git/commits/${revision}`);const text=await github(token,`/contents/${CATALOG_PATH}?ref=${revision}`,{raw:true});return{revision,tree:commit.tree.sha,catalog:JSON.parse(text)};}
async function privateCatalog(env, publicCatalog){if(!publicCatalog.privateKey)return publicCatalog;const text=await env.CONFIG.get('catalog:'+publicCatalog.privateKey);if(!text)throw new HttpError(503,'비공개 내용을 불러올 수 없습니다. 잠시 후 다시 시도해 주세요.');return JSON.parse(text);}
async function connect(request,env){const body=await jsonBody(request);check(typeof body.token==='string'&&body.token.length>=20&&body.token.length<=255,'저장소 전용 토큰을 입력해 주세요.');const info=await github(body.token,'');check(info.full_name===REPO&&info.permissions?.push===true,'chatssi-friend 저장소의 읽기·쓰기 권한을 확인해 주세요.');const current=await snapshot(body.token);await env.CONFIG.put('github-token',await encryptToken(body.token,env));return response({connected:true,catalog:await privateCatalog(env,current.catalog),revision:current.revision});}
async function publicSnapshot(){const r=await fetch(`https://raw.githubusercontent.com/${REPO}/${BRANCH}/${CATALOG_PATH}`,{headers:{'User-Agent':'chatssi-friend-admin'},cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok){await r.body?.cancel();throw new HttpError(502,'목록을 불러오지 못했습니다. 잠시 후 다시 불러오기를 눌러 주세요.');}return{revision:null,catalog:JSON.parse(await limitedBody(r,1100000))};}
async function publish(request,env){
  const token=await githubToken(env);if(!token)throw new HttpError(422,'연결 및 설정에서 GitHub 토큰을 먼저 연결해 주세요.');
  const input=await jsonBody(request,6000000);check(typeof input.revision==='string'&&/^[a-f0-9]{40}$/.test(input.revision),'게시 기준 버전이 없습니다. 최신 내용을 다시 불러와 주세요.');
  check(Array.isArray(input.images)&&input.images.length<=8,'한 번에 새 이미지 8개까지 게시할 수 있습니다.');
  const before=await snapshot(token);if(before.revision!==input.revision)throw new HttpError(409,'다른 창 또는 GitHub에서 내용이 변경되었습니다. 현재 내용을 백업한 뒤 다시 불러와 주세요.');
  const previous=await privateCatalog(env,before.catalog);
  const candidate=input.releaseAll===true&&Array.isArray(input.catalog?.personas)
    ? {...input.catalog,personas:input.catalog.personas.map(p=>({...p,released:true}))}
    : input.catalog;
  const catalog=cleanCatalog(candidate,previous);
  const previousById=new Map(previous.personas.map(p=>[p.id,p]));
  const newlyReleased=catalog.personas.some(p=>p.released&&(!previousById.has(p.id)||previousById.get(p.id).released===false));
  if(input.releaseAll===true||newlyReleased)check(input.releaseConfirmation?.contents===true&&input.releaseConfirmation?.publicAccess===true,'전체공개하려면 두 확인 항목을 모두 선택해 주세요.');
  const siteVersion=input.releaseAll===true?RELEASE_BUNDLE.version:(previous.siteVersion||before.catalog.siteVersion);
  if(siteVersion)catalog.siteVersion=siteVersion;
  const privateKey=crypto.randomUUID();
  const publicCatalog={...catalog,privateKey,personas:catalog.personas.map(p=>{const {tokens,...withoutTokens}=p;return p.released?(siteVersion?p:withoutTokens):(({sheet,translation,introduction,keywords,...visible})=>visible)(withoutTokens);})};
  const oldImages=new Set(before.catalog.personas.map(p=>p.image).filter(Boolean));const usedImages=new Set(catalog.personas.map(p=>p.image).filter(Boolean));const uploaded=new Set();const validated=[];
  for(const image of input.images){check(image&&IMAGE_PATH.test(image.path)&&usedImages.has(image.path)&&!uploaded.has(image.path),'사용할 이미지 경로를 확인해 주세요.');check(typeof image.base64==='string'&&image.base64.length<=480000&&/^[A-Za-z0-9+/]+={0,2}$/.test(image.base64),'이미지 파일이 너무 크거나 잘못되었습니다.');let bytes;try{bytes=decode64(image.base64);}catch{throw new HttpError(400,'이미지 파일을 읽지 못했습니다.');}check(bytes.length<=350*1024,'이미지는 350KB 이하여야 합니다.');webpDimensions(bytes);const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');check(image.path===`images/${hash}.webp`,'이미지 내용이 파일 이름과 일치하지 않습니다.');uploaded.add(image.path);validated.push(image);}
  for(const image of usedImages)check(oldImages.has(image)||uploaded.has(image),'새 이미지 파일이 빠졌습니다. 이미지를 다시 선택해 주세요.');
  const tree=[];
  // Sequential writes stay below API concurrency limits and never update the branch until all files exist.
  for(const image of validated){if(oldImages.has(image.path))continue;const blob=await github(token,'/git/blobs',{method:'POST',body:{content:image.base64,encoding:'base64'}});tree.push({path:`docs/${image.path}`,mode:'100644',type:'blob',sha:blob.sha});}
  await env.CONFIG.put('catalog:'+privateKey,JSON.stringify(catalog));
  const blob=await github(token,'/git/blobs',{method:'POST',body:{content:JSON.stringify(publicCatalog,null,2)+'\n',encoding:'utf-8'}});
  tree.push({path:CATALOG_PATH,mode:'100644',type:'blob',sha:blob.sha});
  if(input.releaseAll===true){
    for(const [path,content] of Object.entries(RELEASE_BUNDLE.files)){
      const asset=await github(token,'/git/blobs',{method:'POST',body:{content,encoding:'utf-8'}});
      tree.push({path,mode:'100644',type:'blob',sha:asset.sha});
    }
  }
  for(const image of oldImages)if(IMAGE_PATH.test(image)&&!usedImages.has(image))tree.push({path:`docs/${image}`,mode:'100644',type:'blob',sha:null});
  const nextTree=await github(token,'/git/trees',{method:'POST',body:{base_tree:before.tree,tree}});
  const commit=await github(token,'/git/commits',{method:'POST',body:{message:input.releaseAll===true?`Publish tested persona page and full catalog (${catalog.personas.length} personas)`:`Publish persona catalog (${catalog.personas.length} personas)`,tree:nextTree.sha,parents:[before.revision]}});
  await github(token,`/git/refs/heads/${BRANCH}`,{method:'PATCH',body:{sha:commit.sha,force:false}});
  console.log(JSON.stringify({event:'catalog_published',revision:commit.sha,personas:catalog.personas.length,images:validated.length}));
  return response({catalog,revision:commit.sha,url:PUBLIC_URL});
}
export default {async fetch(request,env){
  const url=new URL(request.url);
  try{
    if(request.method==='GET'&&ASSETS[url.pathname]){const asset=ASSETS[url.pathname];return new Response(asset.body,{headers:{...securityHeaders,'Content-Type':asset.type}});}
    if(!url.pathname.startsWith('/api/'))return response({error:'페이지를 찾을 수 없습니다.'},404);
    if(!env.ADMIN_PASSWORD||!env.SESSION_SECRET||!env.CONFIG||!env.LOGIN_LIMITER)return response({error:'관리자 서버 설정을 완료해 주세요.'},503);
    if(request.method==='POST'){
      if(request.headers.get('Origin')!==url.origin||!request.headers.get('Content-Type')?.startsWith('application/json'))return response({error:'허용되지 않은 요청입니다.'},403);
    }else if(request.method!=='GET')return response({error:'지원하지 않는 요청입니다.'},405);
    if(url.pathname==='/api/login'&&request.method==='POST'){
      const rate=await env.LOGIN_LIMITER.limit({key:`login:${request.headers.get('CF-Connecting-IP')||'unknown'}`});if(!rate.success)return response({error:'로그인 시도가 많습니다. 1분 후 다시 시도해 주세요.'},429,{'Retry-After':'60'});
      const body=await jsonBody(request);if(typeof body.password!=='string'||body.password.length>200)throw new HttpError(400,'비밀번호를 입력해 주세요.');
      const expected=await signature(env.SESSION_SECRET,`password:${env.ADMIN_PASSWORD}`);if(!await verifySignature(env.SESSION_SECRET,`password:${body.password}`,expected))return response({error:'비밀번호가 맞지 않습니다.'},401);
      const session=await newSession(env);return response({authenticated:true,csrf:session.csrf},200,{'Set-Cookie':session.cookie});
    }
    const session=await sessionFrom(request,env);
    if(url.pathname==='/api/session'&&request.method==='GET')return response(session?{authenticated:true,csrf:session.csrf}:{authenticated:false});
    if(!session)return response({error:'관리자 로그인이 필요합니다.'},401);
    if(request.method==='POST'){
      const provided=request.headers.get('X-CSRF-Token')||'';let sig;try{sig=unurl64(provided);}catch{return response({error:'보안 확인에 실패했습니다.'},403);}if(!await verifySignature(env.SESSION_SECRET,`csrf:${session.nonce}`,sig))return response({error:'보안 확인에 실패했습니다. 새로고침 후 로그인해 주세요.'},403);
    }
    if(url.pathname.startsWith('/api/image/')&&request.method==='GET'){const path=url.pathname.slice('/api/image/'.length);check(IMAGE_PATH.test(path),'잘못된 이미지 경로입니다.');const r=await github(await githubToken(env),`/contents/docs/${path}?ref=${BRANCH}`,{binary:true});return new Response(r.body,{headers:{...securityHeaders,'Content-Type':'image/webp'}});}
    if(url.pathname==='/api/logout'&&request.method==='POST')return response({ok:true},200,{'Set-Cookie':`${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`});
    if(url.pathname==='/api/connection'&&request.method==='POST')return await connect(request,env);
    if(url.pathname==='/api/preview/catalog'&&request.method==='GET'){
      const token=await githubToken(env),current=token?await snapshot(token):await publicSnapshot();
      const full=await privateCatalog(env,current.catalog);
      const catalog={version:full.version,updatedAt:full.updatedAt,worlds:full.worlds,characters:full.characters,
        personas:full.personas.map(p=>({...p,released:true}))};
      return response({catalog,preview:true});
    }
    if(url.pathname==='/api/catalog'&&request.method==='GET'){const token=await githubToken(env);const current=token?await snapshot(token):await publicSnapshot();return response({...current,catalog:await privateCatalog(env,current.catalog),tree:undefined,connected:!!token});}
    if(url.pathname==='/api/publish'&&request.method==='POST')return await publish(request,env);
    return response({error:'페이지를 찾을 수 없습니다.'},404);
  }catch(error){
    if(error instanceof HttpError)return response({error:error.message},error.status);
    // Never log credentials, request bodies, cookie values, or GitHub responses.
    console.error(JSON.stringify({event:'request_failed',path:url.pathname,name:error?.name||'Error'}));
    return response({error:'요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.'},502);
  }
}};
