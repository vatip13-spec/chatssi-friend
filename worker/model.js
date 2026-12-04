import {IMAGE_PATH} from '../docs/shared.js';
export class HttpError extends Error { constructor(status,message){super(message);this.status=status;} }
export function check(value,message){if(!value)throw new HttpError(400,message);}
const ID=/^[a-zA-Z0-9_-]{1,80}$/;
function string(value,max,label,required=true){check(typeof value==='string'&&value.length<=max&&(!required||value.trim().length>0),`${label} 내용을 확인해 주세요. (최대 ${max.toLocaleString()}자)`);return required?value.trim():value;}
function id(value,label){check(typeof value==='string'&&ID.test(value),`${label} ID가 잘못되었습니다.`);return value;}
function unique(items,label,key=x=>x.id){const keys=items.map(key);check(new Set(keys).size===keys.length,`${label} 항목이 중복되었습니다.`);}
export function cleanCatalog(input,previous,now=new Date().toISOString()){
  check(input&&input.version===1,'지원하지 않는 데이터 형식입니다.');
  check(Array.isArray(input.worlds)&&input.worlds.length<=100,'세계관은 100개까지 등록할 수 있습니다.');
  check(Array.isArray(input.characters)&&input.characters.length<=1000,'캐릭터는 1,000개까지 등록할 수 있습니다.');
  check(Array.isArray(input.personas)&&input.personas.length<=2000,'페르소나는 2,000개까지 등록할 수 있습니다.');
  const worlds=input.worlds.map(w=>({id:id(w.id,'세계관'),name:string(w.name,80,'세계관 이름')}));unique(worlds,'세계관');unique(worlds,'세계관 이름',w=>w.name);
  const worldIds=new Set(worlds.map(w=>w.id));
  const characters=input.characters.map(c=>{check(worldIds.has(c.worldId),'캐릭터의 세계관을 확인해 주세요.');return{id:id(c.id,'캐릭터'),name:string(c.name,80,'캐릭터 이름'),worldId:c.worldId};});unique(characters,'캐릭터');unique(characters,'세계관 내 캐릭터 이름',c=>c.worldId+'\0'+c.name);
  const charactersById=new Map(characters.map(c=>[c.id,c]));const old=new Map((previous?.personas||[]).map(p=>[p.id,p]));
  const personas=input.personas.map(p=>{
    check(worldIds.has(p.worldId),'페르소나의 세계관을 확인해 주세요.');
    check(p.characterId===null||(charactersById.has(p.characterId)&&charactersById.get(p.characterId).worldId===p.worldId),'페르소나의 캐릭터 분류를 확인해 주세요.');
    check(p.tokens===null||(Number.isInteger(p.tokens)&&p.tokens>=0&&p.tokens<=1000000),'토큰 수는 0~1,000,000 사이의 정수로 입력해 주세요.');
    check(p.image===null||(typeof p.image==='string'&&IMAGE_PATH.test(p.image)),'이미지 경로가 잘못되었습니다.');
    check(Array.isArray(p.keywords)&&p.keywords.length<=30,'로어북 키워드는 30개 이하로 입력해 주세요.');
    const keywords=[...new Set(p.keywords.map(k=>string(k,100,'키워드')))];
    const sheet=string(p.sheet,50000,'페르소나 시트',false);check(sheet.trim(),'페르소나 시트를 입력해 주세요.');
    const clean={released:p.released===undefined?true:p.released===true,introduction:string(p.introduction||'',10000,'상세 소개',false),translation:string(p.translation||'',50000,'번역본',false),id:id(p.id,'페르소나'),name:string(p.name,100,'이름'),worldId:p.worldId,characterId:p.characterId,description:string(p.description,200,'짧은 설명',false).trim(),tokens:p.tokens,keywords,sheet,image:p.image};
    const prior=old.get(p.id);const unchanged=prior&&Object.entries(clean).every(([key,value])=>JSON.stringify(value)===JSON.stringify(prior[key]));
    return{...clean,createdAt:prior?.createdAt||now,updatedAt:unchanged?prior.updatedAt:now};
  });unique(personas,'페르소나');
  const result={version:1,updatedAt:now,worlds,characters,personas};check(new TextEncoder().encode(JSON.stringify(result,null,2)).length<=1000000,'전체 시트 용량이 1MB를 넘었습니다. 내용을 나누거나 줄여 주세요.');return result;
}
export function webpDimensions(bytes){
  const ascii=(offset,length)=>String.fromCharCode(...bytes.subarray(offset,offset+length));
  check(bytes.length>=30&&ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP','WebP 이미지 파일만 업로드할 수 있습니다.');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  check(view.getUint32(4,true)+8===bytes.length,'WebP 파일 길이가 올바르지 않습니다.');
  const type=ascii(12,4);let width,height;
  if(type==='VP8X'){check((bytes[20]&2)===0,'움직이는 WebP는 지원하지 않습니다.');width=1+bytes[24]+(bytes[25]<<8)+(bytes[26]<<16);height=1+bytes[27]+(bytes[28]<<8)+(bytes[29]<<16);}
  else if(type==='VP8 '){check(ascii(23,3)==='\x9d\x01\x2a','올바른 WebP 이미지가 아닙니다.');width=view.getUint16(26,true)&16383;height=view.getUint16(28,true)&16383;}
  else if(type==='VP8L'){check(bytes[20]===47,'올바른 WebP 이미지가 아닙니다.');const bits=view.getUint32(21,true);width=(bits&16383)+1;height=((bits>>>14)&16383)+1;}
  else throw new HttpError(400,'지원하지 않는 WebP 이미지입니다.');
  check(width>0&&height>0&&width<=1600&&height<=1600,'이미지의 긴 변은 1,600px 이하여야 합니다.');return{width,height};
}
