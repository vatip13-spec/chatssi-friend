import {escapeHtml as esc} from '/shared.js';
const $=id=>document.getElementById(id);
let catalog={version:1,worlds:[],characters:[],personas:[]}, baseline='', revision='', csrf='', dirty=false, busy=false, loaded=false, imageBusy=false, connected=false, editId=null, editImage=null, editChanged=false, toastTimer, publishedAt=null;
const pendingImages=new Map();
const worldName=id=>catalog.worlds.find(w=>w.id===id)?.name||'';
const characterName=id=>catalog.characters.find(c=>c.id===id)?.name||'';
const liveImage=path=>path?`/api/image/${path}`:'';
const imageUrl=path=>pendingImages.get(path)?.url||liveImage(path);
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3000);}
function showError(error){$('globalError').textContent=error.message||String(error);}
async function api(path,body){const r=await fetch(path,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:body===undefined?undefined:JSON.stringify(body),credentials:'same-origin',cache:'no-store'});let result;try{result=await r.json();}catch{throw new Error('서버 응답을 읽지 못했습니다. 잠시 후 다시 시도해 주세요.');}if(!r.ok){if(r.status===401&&path!='/api/login'){if(dirty){toast('로그인이 만료되었습니다. 다시 로그인하면 편집 중인 내용을 이어갈 수 있습니다.');}showLogin();}throw new Error(result.error||'요청을 처리하지 못했습니다.');}return result;}
function showLogin(){resetReleaseChecks();$('loginView').hidden=false;$('appView').hidden=true;$('password').focus();}
function showApp(){$('loginView').hidden=true;$('appView').hidden=false;}
function updateState(){
  $('dirtyState').textContent=dirty?'미게시 변경사항이 있습니다':'게시된 내용과 같습니다';
  $('publish').disabled=!dirty||busy||!connected||!revision;
  $('publish').textContent=busy?'게시 중…':'게시하기';
  const unreleased=catalog.personas.filter(p=>p.released===false).length;
  $('releaseAll').disabled=!loaded||busy||!connected||!revision||catalog.personas.length===0||!releaseConfirmed();
  $('releaseAll').textContent=catalog.personas.length&&unreleased===0?'전체공개 업데이트':'전체공개';
  $('reload').disabled=busy;
  $('newPersona').disabled=!loaded||busy;
  $('addWorld').querySelectorAll('input,button').forEach(el=>el.disabled=!loaded||busy);
  $('personaCount').textContent=catalog.personas.length;
  $('publishState').textContent=publishedAt|| (catalog.updatedAt?`마지막 게시: ${new Date(catalog.updatedAt).toLocaleString('ko-KR')}`:'첫 페르소나를 등록해 주세요.');
  $('connectionState').textContent=connected?'✓ GitHub 자동 게시가 연결되어 있습니다.':'GitHub 연결이 필요합니다. 아래 안내에 따라 최초 한 번 연결해 주세요.';
  $('connectionState').className=connected?'ok':'';
  if(!connected)$('tokenHelp').open=true;
}
function releaseConfirmed(){return $('confirmReleaseContent').checked===true&&$('confirmReleasePublic').checked===true;}
function resetReleaseChecks(){$('confirmReleaseContent').checked=false;$('confirmReleasePublic').checked=false;}
function markDirty(){resetReleaseChecks();dirty=true;publishedAt=null;$('globalError').textContent='';updateState();}
function switchTab(name){document.querySelectorAll('[id^="tab-"]').forEach(el=>el.hidden=el.id!==`tab-${name}`);document.querySelectorAll('.tab').forEach(el=>el.classList.toggle('active',el.dataset.tab===name));}
function renderPersonas(){const q=$('adminSearch').value.toLocaleLowerCase().trim();const list=catalog.personas.filter(p=>[p.name,worldName(p.worldId),characterName(p.characterId)].join(' ').toLocaleLowerCase().includes(q));
  $('personaList').innerHTML=list.map(p=>`<article class="persona-row">${p.image?`<img src="${esc(imageUrl(p.image))}" alt="${esc(p.name)}" loading="lazy">`:'<span class="placeholder">p.</span>'}<div class="row-info"><b>${esc(p.name)}</b><div class="muted">${esc([worldName(p.worldId),characterName(p.characterId)].filter(Boolean).join(' / '))}</div><div class="muted">${esc(p.description)}${p.tokens!==null?` · ${p.tokens.toLocaleString()} T`:''}</div></div><div class="actions"><button data-preview="${esc(p.id)}">미리보기</button><span class="muted">${p.released===false?'소개 공개':'전체 공개'}</span><button data-edit="${esc(p.id)}">수정</button><button data-duplicate="${esc(p.id)}">복제</button><button class="danger" data-delete="${esc(p.id)}">삭제</button></div></article>`).join('')||`<div class="empty">${catalog.personas.length?'검색 결과가 없습니다.':'아직 등록된 페르소나가 없습니다.<br>세계관·소분류를 확인하고 첫 페르소나를 추가해 보세요.'}</div>`;
}
function renderCategories(){
  $('categoryList').innerHTML=catalog.worlds.map((w,index)=>`<article class="category-panel"><div class="category-heading"><h2>${esc(w.name)} <span class="muted">${catalog.personas.filter(p=>p.worldId===w.id).length}명</span></h2><div class="actions"><button data-move="${esc(w.id)}" data-direction="-1" ${index===0?'disabled':''} aria-label="${esc(w.name)} 위로 이동">위로</button><button data-move="${esc(w.id)}" data-direction="1" ${index===catalog.worlds.length-1?'disabled':''} aria-label="${esc(w.name)} 아래로 이동">아래로</button><button data-rename-world="${esc(w.id)}">이름 수정</button><button data-delete-world="${esc(w.id)}" class="danger">삭제</button></div></div>${catalog.characters.filter(c=>c.worldId===w.id).map(c=>`<div class="character-row"><span>${esc(c.name)} <span class="muted">${catalog.personas.filter(p=>p.characterId===c.id).length}명</span></span><div class="actions"><button data-rename-character="${esc(c.id)}">이름 수정</button><button class="danger" data-delete-character="${esc(c.id)}">삭제</button></div></div>`).join('')}<form class="add-character" data-add-character="${esc(w.id)}"><input name="name" placeholder="소분류 이름" aria-label="${esc(w.name)}에 추가할 소분류 이름" required maxlength="80"><button>소분류 추가</button></form></article>`).join('')||'<div class="empty">세계관부터 추가해 주세요.</div>';
}
function render(){renderPersonas();renderCategories();updateState();}
async function loadCatalog(){resetReleaseChecks();const data=await api('/api/catalog');catalog=data.catalog;baseline=JSON.stringify(data.catalog);revision=data.revision;connected=data.connected;loaded=true;dirty=false;publishedAt=null;for(const entry of pendingImages.values())URL.revokeObjectURL(entry.url);pendingImages.clear();render();}
function fillCharacters(selected=''){const list=catalog.characters.filter(c=>c.worldId===$('personaWorld').value);$('personaCharacter').innerHTML='<option value="">소분류 미지정</option>'+list.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');$('personaCharacter').value=selected;}
function renderImage(){if(editImage){$('imagePreview').innerHTML=`<img src="${esc(imageUrl(editImage.path))}" alt="선택한 이미지 미리보기">`;$('imageInfo').textContent=editImage.info||'등록된 이미지';}else{$('imagePreview').innerHTML='<span>이미지 없음</span>';$('imageInfo').textContent='JPG·PNG·WebP·AVIF / 원본 최대 20MB';}}
function openEditor(id=null,duplicate=false){if(!catalog.worlds.length){switchTab('categories');toast('먼저 세계관을 하나 추가해 주세요.');return;}const p=catalog.personas.find(p=>p.id===id);editId=duplicate?null:id;editImage=p?.image?{path:p.image,info:'등록된 이미지'}:null;editChanged=false;$('personaForm').reset();$('editorError').textContent='';$('editorTitle').textContent=p?(duplicate?'페르소나 복제':'페르소나 수정'):'새 페르소나';$('personaName').value=p?(p.name+(duplicate?' (복사본)':'')):'';$('personaWorld').innerHTML=catalog.worlds.map(w=>`<option value="${esc(w.id)}">${esc(w.name)}</option>`).join('');$('personaWorld').value=p?.worldId||catalog.worlds[0].id;fillCharacters(p?.characterId||'');$('personaDescription').value=p?.description||'';$('personaTokens').value=p?.tokens??'';$('personaKeywords').value=p?.keywords?.join(', ')||'';$('personaSheet').value=p?.sheet||'';$('personaIntro').value=p?.introduction||'';$('personaTranslation').value=p?.translation||'';renderImage();$('editor').showModal();$('personaName').focus();}
function closeEditor(){if(imageBusy){toast('이미지 변환이 끝날 때까지 기다려 주세요.');return;}if(editChanged&&!confirm('입력 중인 내용을 목록에 저장하지 않고 닫을까요?'))return;$('editor').close();editChanged=false;prunePending();}
function prunePending(){const used=new Set(catalog.personas.map(p=>p.image));for(const [path,entry] of pendingImages){if(!used.has(path)){URL.revokeObjectURL(entry.url);pendingImages.delete(path);}}}
async function resizeImage(file){
  if(file.size>20*1024*1024)throw new Error('원본 이미지는 20MB 이하로 선택해 주세요.');
  if(!['image/jpeg','image/png','image/webp','image/avif'].includes(file.type))throw new Error('JPG·PNG·WebP·AVIF 이미지를 선택해 주세요.');
  const sourceUrl=URL.createObjectURL(file);const image=new Image();
  try{image.src=sourceUrl;await image.decode();if(!image.naturalWidth||!image.naturalHeight)throw new Error('이미지를 읽지 못했습니다.');if(image.naturalWidth*image.naturalHeight>80000000)throw new Error('해상도가 너무 큽니다. 8천만 화소 이하의 이미지를 선택해 주세요.');
    const maximum=Number($('imageSize').value);const ratio=Math.min(1,maximum/Math.max(image.naturalWidth,image.naturalHeight));let width=Math.max(1,Math.round(image.naturalWidth*ratio)),height=Math.max(1,Math.round(image.naturalHeight*ratio)),quality=.84,blob;
    const canvas=document.createElement('canvas');
    for(let attempt=0;attempt<12;attempt++){canvas.width=width;canvas.height=height;canvas.getContext('2d').drawImage(image,0,0,width,height);blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',quality));if(!blob||blob.type!=='image/webp')throw new Error('이 브라우저에서는 WebP 저장을 지원하지 않습니다. 최신 Chrome 또는 Edge를 이용해 주세요.');if(blob.size<=350*1024)break;if(quality>.6)quality-=.1;else{width=Math.max(1,Math.floor(width*.85));height=Math.max(1,Math.floor(height*.85));}}
    if(blob.size>350*1024)throw new Error('이미지 용량을 충분히 줄이지 못했습니다. 다른 이미지를 선택해 주세요.');
    const bytes=new Uint8Array(await blob.arrayBuffer());const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');const path=`images/${hash}.webp`;
    let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    if(!pendingImages.has(path))pendingImages.set(path,{path,base64:btoa(binary),url:URL.createObjectURL(blob)});
    return{path,info:`${image.naturalWidth}×${image.naturalHeight} → ${width}×${height} · ${(blob.size/1024).toFixed(0)}KB · WebP`};
  }finally{URL.revokeObjectURL(sourceUrl);}
}
$('imageFile').addEventListener('change',async()=>{const file=$('imageFile').files[0];if(!file)return;imageBusy=true;$('savePersona').disabled=true;$('imageFile').disabled=true;$('editorError').textContent='';$('imageInfo').textContent='이미지를 줄이는 중입니다…';try{editImage=await resizeImage(file);editChanged=true;}catch(e){$('editorError').textContent=e.message;}finally{imageBusy=false;$('savePersona').disabled=false;$('imageFile').disabled=false;renderImage();}});
$('removeImage').addEventListener('click',()=>{if(imageBusy)return;editImage=null;$('imageFile').value='';editChanged=true;renderImage();});
$('personaWorld').addEventListener('change',()=>fillCharacters());
$('personaForm').addEventListener('input',()=>editChanged=true);
$('personaForm').addEventListener('submit',e=>{e.preventDefault();if(imageBusy)return;const old=catalog.personas.find(p=>p.id===editId),now=new Date().toISOString();const persona={released:old?.released??false,introduction:$('personaIntro').value,translation:$('personaTranslation').value,id:editId||crypto.randomUUID(),name:$('personaName').value.trim(),worldId:$('personaWorld').value,characterId:$('personaCharacter').value||null,description:$('personaDescription').value.trim(),sheet:$('personaSheet').value,tokens:$('personaTokens').value===''?null:Number($('personaTokens').value),keywords:$('personaKeywords').value.split(',').map(s=>s.trim()).filter(Boolean),image:editImage?.path||null,createdAt:old?.createdAt||now,updatedAt:now};if(!persona.name||!persona.sheet.trim()){$('editorError').textContent='이름과 페르소나 시트를 입력해 주세요.';return;}if(persona.keywords.length>30||persona.keywords.some(k=>k.length>100)){$('editorError').textContent='키워드는 30개 이하, 각각 100자 이하로 입력해 주세요.';return;}if(old)catalog.personas[catalog.personas.indexOf(old)]=persona;else catalog.personas.unshift(persona);editChanged=false;$('editor').close();prunePending();markDirty();renderPersonas();toast('목록에 저장했습니다. 게시하기를 누르면 공개됩니다.');});
$('closeEditor').addEventListener('click',closeEditor);$('editor').addEventListener('cancel',e=>{e.preventDefault();closeEditor();});
$('newPersona').addEventListener('click',()=>openEditor());$('adminSearch').addEventListener('input',renderPersonas);
$('addWorld').addEventListener('submit',e=>{e.preventDefault();const name=$('worldName').value.trim();if(!name)return;if(catalog.worlds.some(w=>w.name===name)){toast('같은 이름의 세계관이 있습니다.');return;}catalog.worlds.push({id:crypto.randomUUID(),name});$('worldName').value='';markDirty();renderCategories();});
$('categoryList').addEventListener('submit',e=>{const form=e.target.closest('[data-add-character]');if(!form)return;e.preventDefault();const name=form.elements.name.value.trim(),worldId=form.dataset.addCharacter;if(!name)return;if(catalog.characters.some(c=>c.worldId===worldId&&c.name===name)){toast('이 세계관에 같은 이름의 소분류가 있습니다.');return;}catalog.characters.push({id:crypto.randomUUID(),name,worldId});markDirty();renderCategories();});
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||busy)return;try{
  if(b.dataset.tab)switchTab(b.dataset.tab);
  if(b.dataset.preview){const p=catalog.personas.find(p=>p.id===b.dataset.preview);$('previewContent').innerHTML=`<h3>${esc(p.name)}</h3><p>${esc(p.description)}</p><h3>페르소나 소개</h3><pre class="preview-text">${esc(p.introduction||'')}</pre><div class="preview-columns"><section><h3>원문</h3><pre class="preview-text">${esc(p.sheet)}</pre></section><section><h3>한국어 번역본</h3><pre class="preview-text">${esc(p.translation||'')}</pre></section></div>`;$('previewDialog').showModal();}
  if(b.dataset.edit)openEditor(b.dataset.edit);
  if(b.dataset.duplicate)openEditor(b.dataset.duplicate,true);
  if(b.dataset.delete){const p=catalog.personas.find(p=>p.id===b.dataset.delete);if(confirm(`‘${p.name}’을 삭제할까요? 게시하기 전까지 공개 페이지에는 남아 있습니다.`)){catalog.personas=catalog.personas.filter(x=>x.id!==p.id);prunePending();markDirty();render();}}
  if(b.dataset.renameWorld||b.dataset.renameCharacter){const item=b.dataset.renameWorld?catalog.worlds.find(w=>w.id===b.dataset.renameWorld):catalog.characters.find(c=>c.id===b.dataset.renameCharacter);const name=prompt('새 이름을 입력하세요.',item.name)?.trim();if(name&&name!==item.name){if(name.length>80)throw new Error('이름은 80자 이하로 입력해 주세요.');const duplicate=b.dataset.renameWorld?catalog.worlds.some(w=>w.id!==item.id&&w.name===name):catalog.characters.some(c=>c.id!==item.id&&c.worldId===item.worldId&&c.name===name);if(duplicate)throw new Error('같은 분류에 동일한 이름이 있습니다.');item.name=name;markDirty();render();}}
  if(b.dataset.deleteWorld){const id=b.dataset.deleteWorld;if(catalog.personas.some(p=>p.worldId===id)||catalog.characters.some(c=>c.worldId===id))throw new Error('이 세계관에 속한 페르소나와 소분류를 먼저 이동하거나 삭제해 주세요.');if(confirm('이 세계관을 삭제할까요?')){catalog.worlds=catalog.worlds.filter(w=>w.id!==id);markDirty();renderCategories();}}
  if(b.dataset.deleteCharacter){const id=b.dataset.deleteCharacter;if(catalog.personas.some(p=>p.characterId===id))throw new Error('이 소분류에 속한 페르소나를 먼저 이동하거나 삭제해 주세요.');if(confirm('이 소분류를 삭제할까요?')){catalog.characters=catalog.characters.filter(c=>c.id!==id);markDirty();renderCategories();}}
  if(b.dataset.move){const i=catalog.worlds.findIndex(w=>w.id===b.dataset.move),j=i+Number(b.dataset.direction);if(j>=0&&j<catalog.worlds.length){[catalog.worlds[i],catalog.worlds[j]]=[catalog.worlds[j],catalog.worlds[i]];markDirty();renderCategories();}}
}catch(e){showError(e);}});
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;$('loginError').textContent='';try{const s=await api('/api/login',{password:$('password').value});$('password').value='';csrf=s.csrf;showApp();if(!dirty)await loadCatalog();else render();}catch(e){$('loginError').textContent=e.message;}finally{button.disabled=false;}});
$('logout').addEventListener('click',async()=>{if(busy)return;if(dirty&&!confirm('미게시 변경사항을 버리고 로그아웃할까요?'))return;try{await api('/api/logout',{});dirty=false;loaded=false;catalog={version:1,worlds:[],characters:[],personas:[]};prunePending();csrf='';updateState();showLogin();}catch(e){showError(e);}});
$('reload').addEventListener('click',async()=>{if(dirty&&!confirm('미게시 변경사항을 버리고 마지막 게시 내용을 불러올까요?'))return;try{$('reload').disabled=true;await loadCatalog();$('globalError').textContent='';toast('최신 내용을 불러왔습니다.');}catch(e){showError(e);}finally{updateState();}});
$('connectionForm').addEventListener('submit',async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;$('connectionMessage').textContent='연결을 확인하고 있습니다…';try{const result=await api('/api/connection',{token:$('githubToken').value.trim()});$('githubToken').value='';connected=true;if(dirty&&baseline!==JSON.stringify(result.catalog)){revision=null;updateState();throw new Error('연결했습니다. GitHub에서 목록이 바뀌었으므로 현재 편집 내용을 백업한 뒤 다시 불러오기를 눌러 주세요.');}revision=result.revision;if(!dirty){catalog=result.catalog;baseline=JSON.stringify(catalog);loaded=true;}render();$('connectionMessage').textContent='연결했습니다. 이제 게시하기를 사용할 수 있습니다.';$('connectionMessage').className='ok';}catch(e){$('connectionMessage').textContent=e.message;$('connectionMessage').className='error';}finally{button.disabled=false;}});
async function publishCatalog(releaseAll=false){if(releaseAll&&!releaseConfirmed()){showError(new Error('전체공개하려면 두 확인 항목을 모두 선택해 주세요.'));return;}if(busy||!loaded||!connected||!revision||(!dirty&&!releaseAll))return;const images=[...pendingImages.values()].map(({path,base64})=>({path,base64}));if(images.length>8){showError(new Error('한 번에 새 이미지 8개까지 게시할 수 있습니다. 새로 추가한 페르소나를 나누어 등록해 주세요.'));return;}busy=true;$('globalError').textContent='';document.querySelectorAll('.main input,.main select,.main textarea,.main button,.sidebar button').forEach(el=>el.disabled=true);updateState();
  try{const result=await api('/api/publish',{catalog,revision,images,releaseAll,...(releaseAll?{releaseConfirmation:{contents:$('confirmReleaseContent').checked===true,publicAccess:$('confirmReleasePublic').checked===true}}:{})});catalog=result.catalog;baseline=JSON.stringify(catalog);revision=result.revision;dirty=false;for(const img of pendingImages.values())URL.revokeObjectURL(img.url);pendingImages.clear();publishedAt='GitHub에 저장했습니다. 공개 페이지 반영까지 잠시 걸릴 수 있습니다.';render();toast(releaseAll?'모든 페르소나를 전체공개했습니다.':'게시 요청을 완료했습니다.');}
  catch(e){showError(e);}
  finally{resetReleaseChecks();busy=false;document.querySelectorAll('.main input,.main select,.main textarea,.main button,.sidebar button').forEach(el=>el.disabled=false);render();}
}
$('publish').addEventListener('click',()=>publishCatalog());
$('releaseAll').addEventListener('click',()=>publishCatalog(true));
$('confirmReleaseContent').addEventListener('change',updateState);
$('confirmReleasePublic').addEventListener('change',updateState);
$('backup').addEventListener('click',()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(catalog,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=`persona-catalog-${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
window.addEventListener('beforeunload',e=>{if(dirty||editChanged){e.preventDefault();e.returnValue='';}});
async function start(){updateState();try{const session=await api('/api/session');if(!session.authenticated){showLogin();return;}csrf=session.csrf;showApp();await loadCatalog();}catch(e){if(!$('appView').hidden)showError(e);else $('loginError').textContent=e.message;}}
void start();

$('closePreview').onclick=()=>$('previewDialog').close();
