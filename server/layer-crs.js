import fs from 'node:fs';
import proj4 from 'proj4';
import {parseLayer,distance} from './core.js';
const definitions=JSON.parse(fs.readFileSync(new URL('./crs-definitions.json',import.meta.url),'utf8').replace(/^\uFEFF/,''));
for(const [code,definition]of Object.entries(definitions))proj4.defs(code,definition);
export const coordinateSystems=Object.keys(definitions);
function locations(geojson){const result=[];function walk(c){if(Array.isArray(c[0]))c.forEach(walk);else result.push(c);}geojson.features.forEach(f=>walk(f.geometry.coordinates));return result;}
export function layerCandidates(text,extension,points=[]){
 if(extension==='kml')return [{crs:'EPSG:4326',reason:'KML 표준 좌표계',geojson:parseLayer(text,extension)}];
 // Read only an explicit EPSG identifier, never infer a CRS from DXF drawing units.
 const declared=[...text.matchAll(/EPSG\s*[:=]\s*(\d{4,5})\b/gi)].map(m=>'EPSG:'+m[1]);
 const known=points.filter(p=>Number.isFinite(p.latitude)&&Number.isFinite(p.longitude));
 const candidates=[];
 for(const crs of [...new Set(declared.length?declared:coordinateSystems)]){
  if(!coordinateSystems.includes(crs))continue;
  try{const geojson=parseLayer(text,extension,crs),coords=locations(geojson);
   if(!coords.every(([x,y])=>x>=124&&x<=132&&y>=32&&y<=40))continue;
   const bounds=coords.reduce((b,[x,y])=>[Math.min(b[0],x),Math.min(b[1],y),Math.max(b[2],x),Math.max(b[3],y)],[Infinity,Infinity,-Infinity,-Infinity]);
   const nearest=known.length?known.reduce((s,p)=>s+distance(p,{longitude:Math.max(bounds[0],Math.min(bounds[2],p.longitude)),latitude:Math.max(bounds[1],Math.min(bounds[3],p.latitude))}),0)/known.length:null;
   candidates.push({crs,reason:declared.length?'파일에 기록된 EPSG':known.length?'등록 지점과의 위치 비교':'국내 좌표 범위 비교',distance_m:nearest,geojson});
  }catch{/* Unsupported transforms and out-of-range results are not candidates. */}
 }
 return candidates.sort((a,b)=>(a.distance_m??0)-(b.distance_m??0));
}
export function selectLayer(text,extension,crs,points=[]){
 if(extension==='kml')return {crs:'EPSG:4326',geojson:parseLayer(text,extension)};
 if(crs&&crs!=='AUTO'){if(!coordinateSystems.includes(crs))throw Error('지원하지 않는 좌표계입니다.');return {crs,geojson:parseLayer(text,extension,crs)};}
 const candidates=layerCandidates(text,extension,points);
 const [first,second]=candidates;
 if(!first)throw Error('좌표계를 판별할 수 없습니다. 원본 좌표계 또는 EPSG 번호를 확인하세요.');
 if(!second||(first.distance_m!=null&&first.distance_m<10000&&second.distance_m-first.distance_m>20000))return first;
 throw Error('좌표계 후보가 여러 개입니다. 미리보기에서 실제 사업지구 위치를 확인하고 후보를 선택하세요.');
}
