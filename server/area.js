import {booleanPointInPolygon,bbox} from '@turf/turf';
export async function reverseAddress(key,latitude,longitude,request=fetch){
 if(!key||!Number.isFinite(latitude)||!Number.isFinite(longitude)||latitude<32||latitude>40||longitude<124||longitude>132)return '';
 const u=new URL('https://api.vworld.kr/req/address');
 u.search=new URLSearchParams({service:'address',request:'getAddress',version:'2.0',key,point:longitude+','+latitude,type:'BOTH',crs:'EPSG:4326',format:'json'});
 try{
 const body=await (await request(u,{signal:AbortSignal.timeout(6000)})).json();
 for(const type of ['road','parcel']){
 const value=body.response?.result?.find(r=>r.type===type&&r.text?.trim())?.text;
 if(value)return value.trim();
 }
 }catch{}
 return '';
}
export function matchAreas(title,rows){
 const text=title.normalize('NFC');
 const matches=rows.filter(r=>{
 const name=r.sig_kor_nm;
 if(!name)return false;
 const short=name.slice(0,-1);
 return [name,...(short.length>=2?[short]:[])].some(v=>new RegExp('(?:^|[^가-힣])'+v+'(?=$|[^가-힣]|국가|산업|일반|항|지구|도시|도로|신항|택지|공단|시청|공원|단지|환경|발전|재생|역세권)').test(text));
 });
 const exact=matches.filter(r=>text.includes(r.full_nm.split(' ')[0])||text.includes(r.full_nm.split(' ')[0].slice(0,2)+' '));
 return exact.length?exact:matches;
}
export function projectArea(getKey){
 const cache=new Map();
 async function get(code){
 if(cache.get(code)?.expires>Date.now())return cache.get(code).value;
 const key=await getKey();if(!key)throw Error();
 const u=new URL('https://api.vworld.kr/req/data');
 u.search=new URLSearchParams({service:'data',request:'GetFeature',version:'2.0',data:'LT_C_ADSIGG_INFO',key,domain:process.env.VWORLD_DOMAIN||'http://127.0.0.1:8788',...(code?{attrFilter:'sig_cd:=:'+code}:{geomFilter:'BOX(124,32,132,40)'}),crs:'EPSG:4326',format:'json',size:1000,page:1,geometry:String(!!code),attribute:'true'});
 const d=(await(await fetch(u,{signal:AbortSignal.timeout(10000)})).json()).response;
 const rows=d.result.featureCollection.features;
 if(!rows.length||rows.length<Number(d.record.total))throw Error();
 const value=code?rows[0]:rows.map(x=>x.properties);
 cache.set(code,{value,expires:Date.now()+86400000});return value;
 }
 return async (name,chosen)=>{
 try{
 const regions=matchAreas(name,await get(''));
 const options=regions.map(r=>({name:r.full_nm,code:r.sig_cd}));
 const target=regions.find(r=>r.sig_cd===chosen)??(regions.length===1?regions[0]:null);
 if(!target)return {options,label:regions.length?'사업명에 해당하는 지역을 선택하세요.':'사업명에서 시·군·구를 찾지 못했습니다.'};
 const shape=await get(target.sig_cd);
 return {options,label:target.full_nm,code:target.sig_cd,shape};
 }catch{return {options:[],label:'행정구역 조회 실패 · 지도 위치 확인 필요'};}
 };
}
export function rankArea(candidates,area){
 if(!area.shape)return candidates;
 const [w,s,e,n]=bbox(area.shape);
 for(const c of candidates){
 const pts=[];function collect(x){if(Array.isArray(x[0]))x.forEach(collect);else pts.push(x);}for(const f of c.geojson.features)collect(f.geometry.coordinates);
 const count=Math.min(100,pts.length);
 let hits=0;
 for(let i=0;i<count;i++){
 const p=pts[Math.floor(i*pts.length/count)];
 if(p[0]>=w&&p[0]<=e&&p[1]>=s&&p[1]<=n&&booleanPointInPolygon(p,area.shape))hits++;
 }
 c.coverage=hits/count;
 c.reason=area.label+' 내 표본 '+Math.round(100*c.coverage)+'% · '+c.reason;
 }
 return candidates.sort((a,b)=>b.coverage-a.coverage||Number(b.declared)-Number(a.declared));
}
