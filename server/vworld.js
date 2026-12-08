import {baseAddress} from './geocoding.js';
export function categoryFor(name){const s=String(name).toUpperCase();return /^A[-0-9 ]/.test(s)?'대기질':/^(GW|G)[-0-9 ]/.test(s)?'지하수질':/^(SW|W)[-0-9 ]/.test(s)?'지표수질':/^(NV|N|V)[-0-9 ]/.test(s)?'소음·진동':/^S[-0-9 ]/.test(s)?'토양':'기타';}
export function createVworldGeocoder({getKey,fetchImpl=fetch}){
 return async address=>{
  const full=String(address??'').trim();if(full.length<3||full.length>300)throw Error('시·군·구를 포함한 상세 주소를 입력하세요.');
  const key=await getKey();if(!key)throw Error('브이월드 인증키를 연결하세요.');
  const queries=[...new Set([full,baseAddress(full)].filter(Boolean))];
  for(const query of queries){
   const candidates=[];
   for(const type of ['ROAD','PARCEL']){
    const url=new URL('https://api.vworld.kr/req/address');for(const[k,v]of Object.entries({service:'address',request:'getcoord',version:'2.0',crs:'EPSG:4326',address:query,refine:'true',simple:'false',format:'json',type,key}))url.searchParams.set(k,v);
    let response;try{response=await fetchImpl(url,{signal:AbortSignal.timeout(15000)});}catch{throw Error('브이월드 주소검색 서버에 연결하지 못했습니다.');}
    if(!response.ok)throw Error('브이월드 주소검색 응답 오류');
    const d=(await response.json()).response;
    if(d?.status==='ERROR'){if(/KEY|AUTH|DOMAIN|LIMIT/i.test(d.error?.code??''))throw Error('브이월드 인증키·등록 도메인·요청 한도를 확인하세요.');continue;}
    const p=d?.result?.point;if(d?.status!=='OK'||!p)continue;
    const latitude=Number(p.y),longitude=Number(p.x);
    if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||latitude<33||latitude>39.5||longitude<124||longitude>132)continue;
    const label=d.refined?.text??query;
    if(!candidates.some(c=>Math.abs(c.latitude-latitude)<1e-7&&Math.abs(c.longitude-longitude)<1e-7))candidates.push({label,matched_address:label,latitude,longitude,method:query===full?'브이월드 주소검색':'브이월드 주소검색 · 건물명 제외',address_type:type});
   }
   if(candidates.length)return candidates;
  }
  return [];
 };
}
