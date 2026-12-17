import fs from 'node:fs';
import proj4 from 'proj4';
import {parseLayer,distance} from './core.js';
const definitions=JSON.parse(fs.readFileSync(new URL('./crs-definitions.json',import.meta.url),'utf8').replace(/^\uFEFF/,''));
for(const [code,definition]of Object.entries(definitions))proj4.defs(code,definition);
export const coordinateSystems=Object.keys(definitions);
function transform(raw,key,reverse=false){
 const [crs,...flags]=key.split('/');
 if(!coordinateSystems.includes(crs)||flags.some(x=>!['YX','mm'].includes(x)))throw Error('지원하지 않는 좌표계입니다.');
 const scale=flags.includes('mm')?1000:1;
 function point(pair){
  const xy=pair.slice(0,2);
  if(reverse){
   const v=proj4('EPSG:4326',crs,xy).map(x=>x*scale);
   return flags.includes('YX')?v.reverse():v;
  }
  if(flags.includes('YX'))xy.reverse();
  const [x,y]=proj4(crs,'EPSG:4326',xy.map(x=>x/scale));
  if(!(x>=124&&x<=132&&y>=32&&y<=40))throw Error('국내 범위 밖 좌표입니다.');
  return [x,y];
 }
 const walk=c=>Array.isArray(c[0])?c.map(walk):point(c);
 return {type:'FeatureCollection',features:raw.features.map(f=>({...f,geometry:{...f.geometry,coordinates:walk(f.geometry.coordinates)}}))};
}
export function recoverDrawing(layer){return transform(layer.geojson,layer.source_crs,true);}
function median(a){a.sort((x,y)=>x-y);return (a[Math.floor(a.length/2)]+a[Math.floor((a.length-1)/2)])/2;}
function score(geo,known){
 if(!known.length)return null;
 const segments=[];
 for(const {geometry:g} of geo.features){
  const c=g.type==='Point'?[g.coordinates]:g.coordinates;
  for(let i=0;i<Math.max(1,c.length-1);i++)segments.push([c[i],c[i+1]??c[i]]);
 }
 const distances=known.map(({longitude:x,latitude:y})=>{
  const scale=111320*Math.cos(y*Math.PI/180);
  let best=Infinity;
  for(const [[a,b],[c,d]] of segments){
   const u=(a-x)*scale,v=(b-y)*111100,dx=(c-a)*scale,dy=(d-b)*111100;
   const t=Math.max(0,Math.min(1,-(u*dx+v*dy)/(dx*dx+dy*dy||1)));
   best=Math.min(best,(u+t*dx)**2+(v+t*dy)**2);
  }
  return Math.sqrt(best);
 });
 const mid=median(distances);
 return .75*mid+.25*distances.reduce((s,d)=>s+Math.min(d,mid+2000),0)/distances.length;
}
export function layerCandidates(text,extension,points=[]){
 if(extension==='kml')return [{crs:'EPSG:4326',reason:'KML 표준 좌표계',geojson:parseLayer(text,extension),declared:true}];
 const raw=typeof text==='string'?parseLayer(text,extension,'EPSG:4326',true):text;
 const codes=new Set([...String(text).matchAll(/EPSG\s*[:=]\s*(\d{4,5})\b/gi)].map(m=>'EPSG:'+m[1]));
 const known=points.filter(p=>Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&!p.is_extra);
 const out=[];
 for(const base of coordinateSystems)for(const flags of base==='EPSG:4326'?['','/YX']:['','/YX','/mm','/YX/mm']){
  const crs=base+flags;
  let geojson;
  try{geojson=transform(raw,crs);}catch{continue;}
  const distance_m=score(geojson,known);
  const declared=codes.size===1&&codes.has(base)&&!flags;
  const reason=[declared?'파일에 기록된 EPSG':known.length?'실제 경계선 비교':'국내 범위 추정',flags.includes('YX')?'축 교환':'',flags.includes('mm')?'㎜ → m':''].filter(Boolean).join(' · ');
  out.push({crs,reason,distance_m,declared,geojson});
 }
 const rank=c=>c.declared&&(c.distance_m==null||c.distance_m<2500)?-1:c.distance_m??0;
 return out.sort((a,b)=>rank(a)-rank(b));
}
export function recommended(list){
 const [a,b]=list;
 if(!a)return null;
 if(a.declared&&(a.distance_m==null||a.distance_m<2500))return a;
 if(a.distance_m!=null&&a.distance_m<3000&&(!b||b.distance_m-a.distance_m>Math.max(800,a.distance_m*2)))return a;
 return null;
}
export function selectLayer(text,extension,crs,points=[]){
 if(extension==='kml')return {crs:'EPSG:4326',geojson:parseLayer(text,extension)};
 if(crs&&crs!=='AUTO'){
  const raw=typeof text==='string'?parseLayer(text,extension,'EPSG:4326',true):text;
  return {crs,geojson:transform(raw,crs)};
 }
 const list=layerCandidates(text,extension,points);
 const choice=recommended(list);
 if(choice)return choice;
 throw Error('후보가 여러 개이거나 판단 근거가 부족합니다. 지도에서 확인하세요.');
}
