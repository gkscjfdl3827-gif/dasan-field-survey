// Korean road/lot addresses. The API key remains on the administrator PC.
export function createKakaoGeocoder({getKey,fetchImpl=fetch}={}) {
 return async function(address){
  const q=String(address??'').trim();if(q.length<3||q.length>300)throw Error('시·군·구를 포함한 상세 주소를 입력하세요.');
  const key=await getKey();if(!key)throw Error('주소검색 연결 설정에서 카카오 REST API 키를 먼저 저장하세요.');
  async function request(mode,query){
  const url=new URL(`https://dapi.kakao.com/v2/local/search/${mode}.json`);url.searchParams.set('query',query);url.searchParams.set('size','10');if(mode==='address')url.searchParams.set('analyze_type','similar');
  let response;try{response=await fetchImpl(url,{headers:{Authorization:`KakaoAK ${key}`},signal:AbortSignal.timeout(15000)});}catch{throw Error('주소검색 서버에 연결하지 못했습니다. 잠시 후 다시 시도하세요.');}
  if(!response.ok){if(response.status===401||response.status===403)throw Error('카카오 REST API 키와 카카오맵 API 활성화 상태를 확인하세요.');if(response.status===429)throw Error('카카오 요청 한도에 도달했습니다. 무료 쿼터와 사용량을 확인하세요.');throw Error('주소검색 서비스 오류. 잠시 후 다시 시도하세요.');}
  const data=await response.json();return (data.documents??[]).filter(d=>d.x!=null&&d.y!=null).map(d=>({label:mode==='keyword'?`${d.place_name} · ${d.road_address_name||d.address_name}`:d.road_address?.address_name??d.address_name,matched_address:d.road_address?.address_name??d.road_address_name??d.address_name,lot_address:d.address?.address_name??d.address_name??'',latitude:Number(d.y),longitude:Number(d.x),address_type:d.address_type??'PLACE',method:mode==='keyword'?'카카오 장소검색':'카카오 주소검색'})).filter(d=>Number.isFinite(d.latitude)&&Number.isFinite(d.longitude)&&d.latitude>=33&&d.latitude<=39.5&&d.longitude>=124&&d.longitude<=132);
  }
  // Kakao's similar mode accepts suffixes such as building names, unlike exact mode.
  let results=await request('address',q);if(results.length)return results;
  results=await request('keyword',q);if(results.length)return results;
  const base=baseAddress(q);if(base&&base!==q){results=await request('address',base);return results.map(r=>({...r,method:'카카오 주소검색 · 상세 건물명 제외'}));}
  return [];
 };
}
export function baseAddress(value){
 const q=String(value).replace(/\s+/g,' ').trim();
 return q.match(/^(.*?(?:대로|로|길)\s*\d+(?:-\d+)?)(?=\s|[,(]|$)/)?.[1]
  ??q.match(/^(.*?(?:동|리|읍|면|가)\s+(?:산\s*)?\d+(?:-\d+)?)(?=\s|[,(]|$)/)?.[1]??null;
}
export function validatedImport(values){
 if(!Array.isArray(values)||!values.length||values.length>5000)throw Error('등록할 지점을 확인하세요.');
 const names=new Set();return values.map((p,i)=>{
  const name=String(p.name??'').trim(),address=String(p.address??'').trim();
  if(!name||names.has(name))throw Error(`${i+1}번째 지점명 누락 또는 중복`);names.add(name);
  if(p.confirmed!==true)throw Error(`${name}: 지도에서 위치를 확인한 뒤 체크하세요.`);
  if(!Number.isFinite(p.latitude)||!Number.isFinite(p.longitude)||Math.abs(p.latitude)>90||Math.abs(p.longitude)>180)throw Error(`${name}: 검색 위치가 없습니다. 주소를 수정하고 다시 검색하세요.`);
  if(p.category&&!['동·식물상','대기질','지표수질','지하수질','소음·진동','토양','기타'].includes(p.category))throw Error(`${name}: 조사 분야를 확인하세요.`);
  return {...(p.category?{category:p.category}:{}),name,address,latitude:p.latitude,longitude:p.longitude,is_extra:false};
 });
}
