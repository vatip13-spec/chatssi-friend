import {createHash} from 'node:crypto';

function replaceOnce(source,needle,replacement){
  if(source.split(needle).length!==2)throw new Error('공개용 변환 지점을 확인해 주세요: '+needle);
  return source.replace(needle,replacement);
}
function removeSection(source,name){
  const start='<!-- '+name+'_START -->',end='<!-- '+name+'_END -->';
  if(source.split(start).length!==2||source.split(end).length!==2)throw new Error('공개용 HTML 구역을 확인해 주세요: '+name);
  const a=source.indexOf(start),b=source.indexOf(end);if(b<a)throw new Error('잘못된 HTML 구역: '+name);
  return source.slice(0,a)+source.slice(b+end.length);
}
export function buildPublicBundle({html,app,shared,style}){
  html=removeSection(removeSection(html,'PREVIEW_LOGIN'),'PREVIEW_BANNER');
  html=replaceOnce(html,'<div id="storeView" hidden>','<div id="storeView">');
  html=replaceOnce(html,'<meta name="robots" content="noindex,nofollow">','');
  html=replaceOnce(html,'<title>전체공개 테스트 · persona club.</title>','<title>persona club. — 챗시의 펠소는 친구</title>');
  html=html.replaceAll('/preview/style.css','./style.css').replaceAll('/preview/app.js','./app.js');
  const marker='// PREVIEW_SESSION_START';
  if(app.split(marker).length!==2)throw new Error('테스트페이지 로그인 구역을 확인해 주세요.');
  app=app.slice(0,app.indexOf(marker));
  app=replaceOnce(app,"from '/preview/shared.js'","from './shared.js'");
  app=replaceOnce(app,'src="/api/image/${p.image}"','src="./${p.image}"');
  app+=`$('selectAll').addEventListener('click',()=>{catalog.personas.filter(p=>p.released!==false).forEach(p=>cart.add(p.id));render();notify('공개된 페르소나를 모두 담았습니다.');});
async function load(){try{const r=await fetch('./data/catalog.json',{cache:'no-store'});if(!r.ok)throw new Error();const next=await r.json();if(!Array.isArray(next?.personas)||!Array.isArray(next.worlds)||!Array.isArray(next.characters))throw new Error();catalog=next;render();}catch{$('grid').innerHTML='<div class="empty">목록을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.</div>';}}
void load();
`;
  if(/\/api\/|\/preview\//.test(html+app)||/type="password"|noindex|id="loginView"|preview-banner/.test(html))throw new Error('공개용 파일에 테스트 전용 요소가 남아 있습니다.');
  const files={'docs/index.html':html,'docs/app.js':app,'docs/shared.js':shared,'docs/style.css':style,'docs/.nojekyll':'\n'};
  const version=createHash('sha256').update(JSON.stringify(files)).digest('hex');
  files['docs/index.html']=html.replace('./style.css','./style.css?v='+version).replace('./app.js','./app.js?v='+version);
  files['docs/app.js']=app.replace("from './shared.js'","from './shared.js?v="+version+"'");
  return{version,files};
}
