export const IMAGE_PATH = /^images\/[a-f0-9]{64}\.webp$/;
export function escapeHtml(value=''){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
export function makeLorebook(personas,name='나의 페르소나 모음'){
  if(!Array.isArray(personas)||!personas.length)throw new Error('페르소나를 먼저 담아 주세요.');
  return{name,entries:Object.fromEntries(personas.map((p,uid)=>{
    if(typeof p.name!=='string'||!p.name.trim()||typeof p.sheet!=='string'||!p.sheet.trim())throw new Error('이름 또는 원문이 비어 있는 페르소나가 있습니다.');
    const seen=new Set(),key=[p.name,...(p.keywords||[])].map(k=>String(k).trim()).filter(k=>{const normalized=k.toLowerCase();if(!k||seen.has(normalized))return false;seen.add(normalized);return true;});
    return[uid,{uid,key,keysecondary:[],comment:p.name,content:p.sheet,
      constant:false,vectorized:false,selective:true,selectiveLogic:0,addMemo:true,
      order:100,position:0,disable:false,ignoreBudget:false,
      excludeRecursion:true,preventRecursion:true,delayUntilRecursion:0,
      probability:100,useProbability:true,depth:4,displayIndex:uid,
      outletName:'',group:'',groupOverride:false,groupWeight:100,
      scanDepth:null,caseSensitive:false,matchWholeWords:false,useGroupScoring:null,
      automationId:'',role:0,sticky:null,cooldown:null,delay:null,triggers:[],
      matchPersonaDescription:false,matchCharacterDescription:false,
      matchCharacterPersonality:false,matchCharacterDepthPrompt:false,
      matchScenario:false,matchCreatorNotes:false}];
  }))};
}
export function lorebookFilename(value){let name=String(value||'').trim().replace(/\.json$/i,'').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/[. ]+$/g,'')||'나의 페르소나 모음';if(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name))name='_'+name;return Array.from(name).slice(0,100).join('')+'.json';}
