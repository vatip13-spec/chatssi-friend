import {escapeHtml as esc, IMAGE_PATH, makeLorebook, lorebookFilename} from '/preview/shared.js';
const $ = id => document.getElementById(id);
let catalog = {worlds:[],characters:[],personas:[]};
let world = '', character = '', active = null, timer, previousFocus;
const expanded = new Set(), cart = new Set(), cartEdits = new Map();
let lorebookName='나의 페르소나 모음';
const worldName = id => catalog.worlds.find(w => w.id === id)?.name || '';
const characterName = id => catalog.characters.find(c => c.id === id)?.name || '';
const photo = p => p.image && IMAGE_PATH.test(p.image)
  ? `<img src="/api/image/${p.image}" alt="${esc(p.name)}" loading="lazy" decoding="async">`
  : '<span class="placeholder" aria-hidden="true">p.</span>';
const action = (label, attrs, cls = '') => `<button class="${cls}" ${attrs}>${label}</button>`;
function choose(w = '', c = '') {
  if (world !== w) $('mobileCharacter').scrollLeft = 0;
  world = w; character = c; if(w) expanded.add(w); render();
}
function render() {
  const q = $('search').value.trim().toLocaleLowerCase();
  const list = catalog.personas.filter(p => (!world || p.worldId === world) && (!character || p.characterId === character)
    && [p.name, worldName(p.worldId), characterName(p.characterId), p.description, ...(p.keywords || [])].join(' ').toLocaleLowerCase().includes(q));
  if ($('sort').value === 'name') list.sort((a,b) => a.name.localeCompare(b.name, 'ko'));
  else list.sort((a,b) => b.createdAt.localeCompare(a.createdAt));
  const countWorld = w => catalog.personas.filter(p=>!w || p.worldId===w).length;
  const chooseButton = (w,c,label,cls) => action(label, `data-world="${esc(w)}" data-character="${esc(c)}"`,cls);
  $('nav').innerHTML = chooseButton('','','전체 <span>'+catalog.personas.length+'</span>',`category ${!world?'active':''}`)
    + catalog.worlds.map(w => `<div class="worldgroup"><div class="worldrow">${chooseButton(w.id,'',`${esc(w.name)} <span>${countWorld(w.id)}</span>`,`category ${world===w.id&&!character?'active':''}`)}${action(expanded.has(w.id)?'−':'+',`data-expand="${esc(w.id)}" aria-label="${esc(w.name)} 소분류 열기 또는 닫기" aria-expanded="${expanded.has(w.id)}"`,'expand')}</div>${expanded.has(w.id)?`<div class="subcats">${catalog.characters.filter(c=>c.worldId===w.id).map(c=>chooseButton(w.id,c.id,`${esc(c.name)} <span>${catalog.personas.filter(p=>p.characterId===c.id).length}</span>`,`category ${character===c.id?'active':''}`)).join('')}</div>`:''}</div>`).join('');
  const mx = $('mobileWorld').scrollLeft, cx = $('mobileCharacter').scrollLeft;
  $('mobileWorld').innerHTML = [{id:'',name:'전체'},...catalog.worlds].map(w=>chooseButton(w.id,'',`${esc(w.name)} <span>${countWorld(w.id)}</span>`,world===w.id?'active':'')).join('');
  $('mobileCharacter').innerHTML = chooseButton(world,'','전체 소분류',!character?'active':'') + catalog.characters.filter(c=>!world || c.worldId===world).map(c=>chooseButton(c.worldId,c.id,esc(c.name),character===c.id?'active':'')).join('');
  $('mobileWorld').scrollLeft=mx; $('mobileCharacter').scrollLeft=cx;
  $('heading').textContent = characterName(character) || worldName(world) || '전체 페르소나';
  $('breadcrumb').textContent=['전체',worldName(world),characterName(character)].filter(Boolean).join(' / ');
  $('selectionLabel').textContent = '페르소나 목록';
  $('result').textContent=`${list.length}명`; $('count').textContent=cart.size;
  $('grid').innerHTML = list.map(p=>`<article>${action(`${photo(p)}<span class="tag">${esc(worldName(p.worldId))}</span>`,`data-detail="${esc(p.id)}" aria-label="${esc(p.name)} 상세 보기"`,'photo')}<div class="info"><h3>${action(esc(p.name),`data-detail="${esc(p.id)}"`,'namebutton')}</h3><div class="meta"><span class="muted">${esc(p.description || characterName(p.characterId))}</span></div><span class="release-status ${p.released===false?'':'open'}">${p.released===false?'소개 공개':'전체 공개'}</span>${p.released===false?action('소개 보기',`data-detail="${esc(p.id)}"`,'cardbag'):action(cart.has(p.id)?'✓ 담기 완료':'+ 장바구니 담기',`data-toggle="${esc(p.id)}" aria-pressed="${cart.has(p.id)}"`,`cardbag ${cart.has(p.id)?'chosen':''}`)}</div></article>`).join('') || `<div class="empty">${catalog.personas.length?'검색 결과가 없습니다.':'아직 등록된 페르소나가 없습니다.'}</div>`;
}
function notify(message) { $('toast').textContent=message; $('toast').hidden=false; $('toast').style.display='block';clearTimeout(timer);timer=setTimeout(()=>{$('toast').hidden=true;$('toast').style.display='none';},2400); }
function toggle(id) { const p=catalog.personas.find(p=>p.id===id);if(!p||p.released===false)return;if(cart.has(id)){cart.delete(id);notify('장바구니에서 뺐습니다.');}else{cart.add(id);notify('장바구니에 담았습니다.');}render(); if(active==='cart')openCart();else if(active)openDetail(active); }
function showModal() {
  if (!$('overlay').classList.contains('open')) previousFocus=document.activeElement;
  $('overlay').classList.add('open'); document.body.style.overflow='hidden'; $('closeModal').focus();
}
function closeModal() { $('overlay').classList.remove('open');document.body.style.overflow='';active=null;previousFocus?.focus(); }
function openDetail(id) {
  const p=catalog.personas.find(p=>p.id===id); if(!p)return; active=id;
  $('content').innerHTML=`<div class="persona-profile"><div class="persona-photo">${photo(p)}</div><div class="persona-summary"><div class="eyebrow">${esc([worldName(p.worldId),characterName(p.characterId)].filter(Boolean).join(' / '))}</div><h2 id="modalTitle">${esc(p.name)}</h2><span class="release-status ${p.released===false?'':'open'}">${p.released===false?'소개 공개':'전체 공개'}</span><p class="persona-description">${esc(p.description)}</p>${p.released===false?'<div class="release-notice"><b>전체 공개를 준비하고 있어요.</b><br>지금은 간단한 소개만 보실 수 있습니다.</div>':''}</div></div>${p.released===false?'':`<section class="persona-intro"><h3>페르소나 소개</h3><div>${esc(p.introduction||'')}</div></section><div class="sheet-heading"><h3>페르소나 내용</h3><span class="muted">원문과 한국어 번역본을 각각 확인하세요.</span></div><div class="sheet-columns"><section class="sheet-panel"><div class="sheet-top"><h4>원문 <span>ORIGINAL</span></h4>${action('복사',`data-copy="${esc(p.id)}"`,'copy-sheet')}</div><div class="sheet-body">${esc(p.sheet||'')}</div></section><section class="sheet-panel"><div class="sheet-top"><h4>한국어 번역본 <span>KOREAN</span></h4>${p.translation?action('복사',`data-copy-translation="${esc(p.id)}"`,'copy-sheet'):''}</div><div class="sheet-body">${esc(p.translation||'아직 등록된 한국어 번역본이 없습니다.')}</div></section></div><div class="detail-actions">${action(cart.has(id)?'장바구니에서 빼기':'장바구니 담기',`data-toggle="${esc(p.id)}"`,'black')}</div>`}`;showModal();
}
function cartPersona(p){const edit=cartEdits.get(p.id);return edit?{...p,name:edit.name.trim(),keywords:edit.keywords.split(/[,，\r\n]+/).map(k=>k.trim()).filter(Boolean)}:p;}
function selectedForExport(){return[...cart].map(id=>catalog.personas.find(p=>p.id===id&&p.released!==false)).filter(Boolean).map(cartPersona);}
const cartTokenCount=p=>Number.isSafeInteger(p.tokens)&&p.tokens>=0?p.tokens:null;
function openCart() {
  active='cart';const list=[...cart].map(id=>catalog.personas.find(p=>p.id===id&&p.released!==false)).filter(Boolean);
  const known=list.filter(p=>cartTokenCount(p)!==null),total=known.reduce((sum,p)=>sum+cartTokenCount(p),0),unknown=list.length-known.length;
  $('content').innerHTML=`<h2 id="modalTitle">장바구니 (${list.length})</h2><p class="muted">전체 이름과 키워드를 수정할 수 있습니다. 수정한 값은 내려받을 로어북에만 적용되며 등록된 원문은 유지됩니다. 전체 이름은 기본 키워드에 자동으로 포함됩니다.</p>${list.map(p=>{const edit=cartEdits.get(p.id)||{name:p.name,keywords:(p.keywords||[]).join(', ')};return `<div class="cartrow cart-editor">${photo(p)}<div class="cart-fields"><div class="muted">${esc(worldName(p.worldId))} · ${esc(characterName(p.characterId))}</div><div class="cart-token">토큰: <strong>${cartTokenCount(p)===null?'미입력':cartTokenCount(p).toLocaleString('ko-KR')+' T'}</strong></div><label for="cart-name-${esc(p.id)}">페르소나 전체 이름</label><input id="cart-name-${esc(p.id)}" data-cart-name="${esc(p.id)}" value="${esc(edit.name)}" maxlength="200" autocomplete="off"><label for="cart-keys-${esc(p.id)}">키워드</label><textarea id="cart-keys-${esc(p.id)}" data-cart-keywords="${esc(p.id)}" rows="2" maxlength="10000" placeholder="쉼표 또는 줄바꿈으로 구분">${esc(edit.keywords)}</textarea></div>${action('삭제 ×',`data-toggle="${esc(p.id)}"`,'remove')}</div>`;}).join('')||'<p class="empty">아직 담은 페르소나가 없습니다.</p>'}<label for="filename">로어북 이름</label><input id="filename" placeholder="로어북 이름" value="${esc(lorebookName)}"><div class="cart-token-total" id="cartTokenTotal" aria-live="polite"><div><span>${unknown?'등록된 토큰 합계':'총 토큰'}</span><strong>${total.toLocaleString('ko-KR')} T</strong></div><p>관리자에 등록된 원문 토큰 수 기준입니다.${unknown?` ${unknown}개 항목은 토큰 미입력으로 합계에서 제외되었습니다.`:''}</p></div><button class="black" id="download" ${list.length?'':'disabled'}>로어북 JSON 내려받기</button><p class="muted download-note">캐릭터 정의 전 · 초록불 · 대소문자 구분 아니오 · Whole word 아니오 · 재귀 활성화/추가 재귀 금지</p>`;showModal();
}
document.addEventListener('input',e=>{const target=e.target;if(target.id==='filename'){lorebookName=target.value;return;}const id=target.dataset?.cartName||target.dataset?.cartKeywords;if(!id)return;const p=catalog.personas.find(p=>p.id===id);if(!p)return;const edit=cartEdits.get(id)||{name:p.name,keywords:(p.keywords||[]).join(', ')};if(target.dataset.cartName)edit.name=target.value;else edit.keywords=target.value;cartEdits.set(id,edit);});
async function copySheet(id,translation=false) {
  const p=catalog.personas.find(p=>p.id===id); if(!p||p.released===false)return;
  try { await navigator.clipboard.writeText(translation?p.translation:p.sheet);notify('시트를 복사했습니다.'); }
  catch {const textarea=document.createElement('textarea');textarea.value=translation?p.translation:p.sheet;document.body.append(textarea);textarea.select();let ok=false;try{ok=document.execCommand('copy');}catch{}textarea.remove();notify(ok?'시트를 복사했습니다.':'시트 본문을 직접 복사해 주세요.');}
}
function download() {
  const list=selectedForExport();if(!list.length)return;
  try{const name=$('filename').value.trim()||'나의 페르소나 모음';const book=makeLorebook(list,name);
    const url=URL.createObjectURL(new Blob([JSON.stringify(book,null,2)+'\n'],{type:'application/json;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download=lorebookFilename(name);document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);notify(list.length+'개 항목의 로어북을 만들었습니다.');
  }catch(error){notify(error.message);}
}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-world'))choose(b.dataset.world,b.dataset.character);
  if(b.dataset.expand){expanded.has(b.dataset.expand)?expanded.delete(b.dataset.expand):expanded.add(b.dataset.expand);render();}
  if(b.dataset.detail)openDetail(b.dataset.detail);if(b.dataset.toggle)toggle(b.dataset.toggle);if(b.dataset.copy)void copySheet(b.dataset.copy);if(b.dataset.copyTranslation)void copySheet(b.dataset.copyTranslation,true);if(b.id==='download')download();
});
$('search').addEventListener('input',render);$('sort').addEventListener('change',render);$('openCart').addEventListener('click',openCart);$('closeModal').addEventListener('click',closeModal);
$('overlay').addEventListener('click',e=>{if(e.target===$('overlay'))closeModal();});
document.addEventListener('keydown',e=>{if(!$('overlay').classList.contains('open'))return;if(e.key==='Escape')closeModal();if(e.key==='Tab'){const nodes=[...$('overlay').querySelectorAll('button:not(:disabled),input,textarea,[tabindex="0"]')];const first=nodes[0],last=nodes.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}});
// PREVIEW_SESSION_START
let csrf='';
function showLogin(){catalog={worlds:[],characters:[],personas:[]};cart.clear();cartEdits.clear();expanded.clear();active=null;$('grid').innerHTML='';$('content').innerHTML='';$('overlay').classList.remove('open');document.body.style.overflow='';$('storeView').hidden=true;$('loginView').hidden=false;$('password').focus();}
function showStore(){$('loginView').hidden=true;$('storeView').hidden=false;}
async function readApi(path,body){const r=await fetch(path,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'Content-Type':'application/json','X-CSRF-Token':csrf},credentials:'same-origin',cache:'no-store',...(body===undefined?{}:{body:JSON.stringify(body)})});const result=await r.json();if(!r.ok){if(r.status===401&&path!=='/api/login')showLogin();throw new Error(result.error||'내용을 불러오지 못했습니다.');}return result;}
async function load(){try{$('refreshCatalog').disabled=true;const data=await readApi('/api/preview/catalog');const next=data.catalog;if(!Array.isArray(next?.personas)||!Array.isArray(next.worlds)||!Array.isArray(next.characters))throw new Error('목록 형식이 올바르지 않습니다.');catalog=next;for(const id of cart)if(!catalog.personas.some(p=>p.id===id)){cart.delete(id);cartEdits.delete(id);}if(!catalog.worlds.some(w=>w.id===world))world='';if(!catalog.characters.some(c=>c.id===character))character='';render();if(active==='cart')openCart();else if(active){catalog.personas.some(p=>p.id===active)?openDetail(active):closeModal();}return true;}catch(error){if(!$('storeView').hidden)notify(error.message);else $('loginError').textContent=error.message;return false;}finally{$('refreshCatalog').disabled=false;}}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();$('loginButton').disabled=true;$('loginError').textContent='';try{const session=await readApi('/api/login',{password:$('password').value});$('password').value='';csrf=session.csrf;showStore();await load();}catch(error){$('loginError').textContent=error.message;}finally{$('loginButton').disabled=false;}});
$('refreshCatalog').addEventListener('click',()=>load());
$('selectAll').addEventListener('click',()=>{catalog.personas.forEach(p=>cart.add(p.id));render();notify('모든 페르소나를 담았습니다.');});
$('logoutPreview').addEventListener('click',async()=>{try{await readApi('/api/logout',{});csrf='';showLogin();}catch(error){notify(error.message);}});
async function start(){try{const session=await readApi('/api/session');if(!session.authenticated){showLogin();return;}csrf=session.csrf;showStore();await load();}catch(error){showLogin();$('loginError').textContent=error.message;}}
void start();
