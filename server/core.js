import XLSX from 'xlsx';
import { DOMParser } from '@xmldom/xmldom';
import DxfParser from 'dxf-parser';
import proj4 from 'proj4';
export function quarterAt(value) {
  const d=new Date(value); if(Number.isNaN(d.getTime())) throw Error('잘못된 촬영일');
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'numeric'}).formatToParts(d);
  return {year:Number(parts.find(p=>p.type==='year').value),quarter:Math.ceil(Number(parts.find(p=>p.type==='month').value)/3)};
}
export function distance(a,b) {
 const r=Math.PI/180, dlat=(b.latitude-a.latitude)*r,dlon=(b.longitude-a.longitude)*r;
 const h=Math.sin(dlat/2)**2+Math.cos(a.latitude*r)*Math.cos(b.latitude*r)*Math.sin(dlon/2)**2;
 return 6371000*2*Math.atan2(Math.sqrt(h),Math.sqrt(Math.max(0,1-h)));
}
// Survey grouping is independent from immutable camera capture time.
export function surveyPeriod(metadata,capturedAt){
 const absent=v=>v===undefined||v===null;
 if(absent(metadata.year)&&absent(metadata.quarter))return quarterAt(capturedAt);
 if(!Number.isInteger(metadata.year)||metadata.year<2020||metadata.year>2200||!Number.isInteger(metadata.quarter)||metadata.quarter<1||metadata.quarter>4)throw Error('조사 연도·분기를 확인하세요.');
 return {year:metadata.year,quarter:metadata.quarter};
}
export function pointRows(buffer,{allowAddressOnly=false}={}) {
 const book=XLSX.read(buffer,{type:'buffer'}), rows=XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]],{defval:''});
 if(!rows.length||rows.length>5000) throw Error('지점은 1~5000행이어야 합니다.');
 const names=new Set();
 return rows.map((r,i)=>{
   const name=String(r['지점명']??'').trim(),address=String(r['주소']??'').trim(),category=String(r['분야']??r['조사항목']??'').trim();
   const classification=category?{category}:{};
   const missing=v=>v==null||String(v).trim()==='';
   const noLat=missing(r['위도']),noLon=missing(r['경도']);
   if(!name)throw Error(`${i+2}행: 지점명이 필요합니다.`);
   if(noLat!==noLon)throw Error(`${i+2}행: 위도·경도는 둘 다 입력하거나 둘 다 비워주세요.`);
   if(noLat&&(!allowAddressOnly||!address))throw Error(`${i+2}행: 주소 또는 위도·경도가 필요합니다.`);
   if(names.has(name))throw Error(`${i+2}행: 지점명 중복`);names.add(name);
   if(noLat)return {...classification,name,address,latitude:null,longitude:null,is_extra:false};
   const latitude=Number(r['위도']),longitude=Number(r['경도']);
   if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180) throw Error(`${i+2}행: WGS84 좌표를 확인하세요.`);
   return {...classification,name,address,latitude,longitude,is_extra:false};
 });
}
proj4.defs('EPSG:5186','+proj=tmerc +lat_0=38 +lon_0=127 +k=1 +x_0=200000 +y_0=600000 +ellps=GRS80 +units=m +no_defs');
proj4.defs('EPSG:5179','+proj=tmerc +lat_0=38 +lon_0=127.5 +k=0.9996 +x_0=1000000 +y_0=2000000 +ellps=GRS80 +units=m +no_defs');
export function parseLayer(text,extension,crs='EPSG:4326',raw=false) {
 const features=[];
 const feature=(type,coordinates)=>features.push({type:'Feature',properties:{},geometry:{type,coordinates}});
 if(extension==='kml') {
   if(/<!DOCTYPE|<!ENTITY/i.test(text)) throw Error('외부 엔티티를 포함한 KML은 지원하지 않습니다.');
   const errors=[];const doc=new DOMParser({errorHandler:{warning:()=>{},error:e=>errors.push(e),fatalError:e=>errors.push(e)}}).parseFromString(text,'text/xml');
   if(errors.length) throw Error('KML XML 오류');
   for(const tag of ['LineString','LinearRing','Point']) for(const el of Array.from(doc.getElementsByTagName(tag))) {
    const c=el.getElementsByTagName('coordinates')[0]?.textContent.trim();if(!c)continue;
    const coords=c.split(/\s+/).map(s=>s.split(',').slice(0,2).map(Number));
    if(tag==='Point')feature('Point',coords[0]);else if(coords.length>=2)feature('LineString',coords);
   }
 } else if(extension==='dxf') {
   if(!proj4.defs(crs))throw Error('지원 좌표계를 선택하세요.');
   const drawing=new DxfParser().parseSync(text);
   for(const e of drawing.entities??[]) {
     if(['LINE','LWPOLYLINE','POLYLINE'].includes(e.type)&&e.vertices?.length>=2){
       if(e.vertices.some(v=>v.bulge))throw Error('곡선 bulge DXF는 직선으로 변환한 뒤 등록하세요.');
       const coords=e.vertices.map(v=>raw?[v.x,v.y]:proj4(crs,'EPSG:4326',[v.x,v.y]));
       if(e.shape)coords.push(coords[0]); feature('LineString',coords);
     }else if(e.type==='POINT')feature('Point',raw?[e.position.x,e.position.y]:proj4(crs,'EPSG:4326',[e.position.x,e.position.y]));
   }
 }else throw Error('KML 또는 ASCII DXF를 선택하세요.');
 if(!features.length)throw Error('지원 도형이 없습니다. KML 점·선·경계, DXF POINT/LINE/POLYLINE 지원');
 const check=c=>Array.isArray(c[0])?c.forEach(check):(()=>{if(c.length<2||!c.every(Number.isFinite)||Math.abs(c[0])>180||Math.abs(c[1])>90)throw Error('좌표계 또는 좌표 범위 오류');})();
 if(!raw)features.forEach(f=>check(f.geometry.coordinates));
 return {type:'FeatureCollection',features};
}
export const escapeXml=s=>String(s??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));
