import * as turf from '@turf/turf';
import proj4 from 'proj4';
const metric='+proj=tmerc +lat_0=38 +lon_0=127.5 +k=0.9996 +x_0=1000000 +y_0=2000000 +ellps=GRS80 +units=m +no_defs';
export function classifyBuilding(p={}){
 const code=String(p.usability??p.main_purps_cd??'').padStart(5,'0'),name=String(p.bld_nm??p.buld_nm??'');
 const types={'01':'주거시설','02':'주거시설','06':'종교시설','09':'의료시설','10':'교육시설','11':'노유자시설','21':'동·식물 관련시설'};
 let category=types[code.slice(0,2)],basis=category?'건축물 용도코드 '+code:'';
 if(/양어|양식장/.test(name)){category='양어·양식시설';basis='건물명 키워드 · 확인 필요';}
 else if(/축사|양계|우사|돈사|계사|목장/.test(name)){category='축사·축산시설';basis='건물명 키워드 · 확인 필요';}
 else if(!category&&/교회|성당|사찰|사원/.test(name)){category='종교시설';basis='건물명 키워드 · 확인 필요';}
 else if(!category&&/학교|유치원|어린이집/.test(name)){category='교육시설';basis='건물명 키워드 · 확인 필요';}
 return {category:category??'확인 필요',candidate:!!category,basis:basis||'용도 미분류 · 현장 확인 필요',use_code:code==='00000'?'':code};
}
export function prepareBoundary(collection,radius){
 if(!Number.isFinite(radius)||radius<10||radius>2000)throw Error('분석 거리는 10~2,000m로 입력하세요.');
 const raw=collection?.features??[],features=[];
 for(const f of raw){const g=f.geometry;if(!g)continue;
  if(['Polygon','MultiPolygon'].includes(g.type))features.push(f);
  else if(g.type==='LineString'&&g.coordinates.length>=4&&turf.distance(g.coordinates[0],g.coordinates.at(-1),{units:'meters'})<.1)features.push(turf.polygon([g.coordinates]));
  else if(['LineString','MultiLineString'].includes(g.type))features.push(f);
 }
 if(!features.length)throw Error('사업지구의 선 또는 면 경계를 선택하세요. 지점만으로는 분석할 수 없습니다.');
 // Use rounded joins and end caps: higher segment resolution keeps the 500m / 1km contours visually smooth.
 const boundary=turf.featureCollection(features),buffered=turf.buffer(boundary,radius,{units:'meters',steps:32});
 if(!buffered?.features?.length)throw Error('사업지구 버퍼를 생성하지 못했습니다.');
 const buffer=buffered.features.length===1?buffered.features[0]:turf.union(buffered);
 const bounds=turf.bbox(buffer),span=turf.distance([bounds[0],bounds[1]],[bounds[2],bounds[3]],{units:'kilometers'});
 if(span>30)throw Error('선택한 경계 범위가 30km를 넘습니다. 사업지구 경계·좌표계를 확인하거나 구간을 나누세요.');
 return {boundary,buffer,bounds,open:features.some(f=>/Line/.test(f.geometry.type))};
}
function parts(geo){const segments=[],polygons=[];turf.flattenEach(geo,f=>{if(f.geometry.type==='Polygon'){polygons.push(f);for(const ring of f.geometry.coordinates)for(let i=1;i<ring.length;i++)segments.push([ring[i-1],ring[i]]);}else if(f.geometry.type==='LineString'){const c=f.geometry.coordinates;for(let i=1;i<c.length;i++)segments.push([c[i-1],c[i]]);}});return {segments:segments.map(s=>s.map(p=>proj4('EPSG:4326',metric,p))),polygons};}
function pointSegment(p,a,b,record){const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));const d=Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);if(record)record(d,p,[a[0]+t*dx,a[1]+t*dy]);return d;}
function crosses(a,b,c,d){const cross=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);return cross(a,b,c)*cross(a,b,d)<=0&&cross(c,d,a)*cross(c,d,b)<=0&&Math.max(a[0],b[0])>=Math.min(c[0],d[0])&&Math.max(c[0],d[0])>=Math.min(a[0],b[0])&&Math.max(a[1],b[1])>=Math.min(c[1],d[1])&&Math.max(c[1],d[1])>=Math.min(a[1],b[1]);}
export function distanceFromBoundary(boundary,building,line){
 const a=parts(boundary),b=parts(building);let best=Infinity;
 if(a.polygons.some(p=>turf.booleanIntersects(p,building)))return 0;
 let min=Infinity;
 const record=line?(d,x,y)=>{if(d<min){min=d;line.splice(0,2,...[x,y].map(v=>proj4(metric,'EPSG:4326',v).reverse()));}}:null;
 for(const [p,q]of a.segments)for(const[r,s]of b.segments){if(crosses(p,q,r,s))return 0;best=Math.min(best,pointSegment(p,r,s,record),pointSegment(q,r,s,record),pointSegment(r,p,q,record),pointSegment(s,p,q,record));}
 return best;
}
export function analyzeBuildings(prepared,buildings,radius){
 const found=[];
 for(const f of buildings){try{if(!['Polygon','MultiPolygon'].includes(f.geometry?.type))continue;if(!turf.booleanIntersects(prepared.buffer,f))continue;const line=[],distance=distanceFromBoundary(prepared.boundary,f,line);if(!Number.isFinite(distance)||distance>radius+.5)continue;
  const p=f.properties??{},classification=classifyBuilding(p),at=turf.pointOnFeature(f).geometry.coordinates;
  found.push({...f,id:String(f.id??p.bd_mgt_sn??found.length),properties:{...p,...classification,name:p.bld_nm||p.buld_nm||(classification.category+' · '+String(f.id??found.length).slice(-6)),latitude:at[1],longitude:at[0],line:distance>0?line:[],distance_m:Math.round(distance*10)/10,source:'브이월드 GIS건물통합정보',review:'미확인'}});
 }catch{/* Invalid source geometries cannot become fabricated candidates. */}}
 return found.sort((a,b)=>a.properties.distance_m-b.properties.distance_m);
}
export function createBuildingSource({getKey,domain=()=>process.env.VWORLD_DOMAIN||'http://127.0.0.1:8788',fetchImpl=fetch}){
 return async bounds=>{const key=await getKey();if(!key)throw Error('브이월드 인증키가 필요합니다.');const features=[],ids=new Set();let total=0;
  for(let page=1;page<=20;page++){
   const u=new URL('https://api.vworld.kr/req/data');for(const[k,v]of Object.entries({service:'data',request:'GetFeature',version:'2.0',data:'LT_C_BLDGINFO',key,domain:domain(),geomFilter:`BOX(${bounds.join(',')})`,crs:'EPSG:4326',format:'json',size:1000,page,geometry:'true',attribute:'true'}))u.searchParams.set(k,v);
   let d;try{const r=await fetchImpl(u,{signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error();d=(await r.json()).response;}catch{throw Error('브이월드 건물정보 연결에 실패했습니다. 잠시 후 다시 시도하세요.');}
   if(d?.status==='NOT_FOUND')return {features,total,complete:true};
   if(d?.status!=='OK')throw Error('브이월드 건물정보 조회 실패 · 인증키의 2D데이터 API·등록 도메인·조회 범위를 확인하세요.');
   const list=d.result?.featureCollection?.features;if(!Array.isArray(list))throw Error('건물 형상 응답을 확인할 수 없습니다.');total=Number(d.record?.total??list.length);
   let added=0;for(const f of list){const id=String(f.id??JSON.stringify(f.geometry));if(!ids.has(id)){ids.add(id);features.push(f);added++;}}
   if(features.length>=total)return {features,total,complete:true};if(!added)throw Error('브이월드 페이지 응답이 반복되어 전체 조회를 확인할 수 없습니다. 범위를 줄이세요.');
  }
  return {features,total,complete:false};
 };
}
