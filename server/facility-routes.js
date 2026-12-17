import {getTerrain,buildingHeight} from './terrain.js';
import {alignFacilities} from './align.js';
import {publishCandidates,mergeReviews} from './mobile-sync.js';
import {distanceFromBoundary} from './facility-analysis.js';
import * as turf from '@turf/turf';
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import XLSX from 'xlsx';
import {prepareBoundary,analyzeBuildings,createBuildingSource} from './facility-analysis.js';
export function installFacilityRoutes(app,{admin,route,rows,insert,getKey,dataDir,getBuildings,readTerrain=getTerrain}){
 const source=getBuildings??createBuildingSource({getKey}),locks=new Map();
 const mutate=fn=>route(async(req,res)=>{const id=req.params.id,previous=locks.get(id)??Promise.resolve();let release;const pending=new Promise(r=>release=r);locks.set(id,pending);await previous;try{await fn(req,res);}finally{release();if(locks.get(id)===pending)locks.delete(id);}});
 const file=id=>path.join(dataDir,'facilities-'+id+'.json');
 const save=async data=>{await fs.mkdir(dataDir,{recursive:true});const temp=file(data.project_id)+'.'+randomUUID()+'.tmp';await fs.writeFile(temp,JSON.stringify(data));await fs.rename(temp,file(data.project_id));};
 const digest=layer=>createHash('sha256').update(JSON.stringify(layer.geojson)).digest('hex');
 async function context(req){const project=(await rows(req,'projects',{id:req.params.id}))[0];if(!project)throw Error('사업 접근 권한을 확인하세요.');return project;}
 async function load(req){await context(req);let data;try{data=JSON.parse(await fs.readFile(file(req.params.id),'utf8'));}catch{return null;}const layer=(await rows(req,'layers',{project_id:req.params.id})).find(l=>l.id===data.layer_id);if(!layer||digest(layer)!==data.boundary_hash)return null;return mergeReviews(req,clean(data,layer),rows);}
 function clean(data,layer){if(!data.cleaned){
 const boundary=prepareBoundary(layer.geojson,data.radius).boundary;
 const seen=[];
 for(const f of data.features.filter(v=>v.properties.candidate)){
 if(!f.properties.line){const line=[];const distance=distanceFromBoundary(boundary,f,line);f.properties.line=distance>0?line:[];}
 const b=turf.bbox(f),area=turf.area(f);
 for(const [g,c,size] of seen){
 if(b[0]>c[2]||b[2]<c[0]||b[1]>c[3]||b[3]<c[1])continue;
 try{const cut=turf.intersect(turf.featureCollection([f,g]));if(cut&&turf.area(cut)>.82*Math.max(area,size)){f.properties.overlap=true;break;}}catch{}
 }
 seen.push([f,b,area]);
 }
 data.cleaned=true;
 }
 return data;}
 app.post('/api/projects/:id/facilities/share',admin,mutate(async(req,res)=>{const data=await load(req);if(!data||data.id!==req.body.analysis_id)throw Error('후보를 다시 조회하세요.');if(!data.display_offsets?.Satellite||!data.display_offsets?.Base){await alignFacilities(data,getKey);await save(data);}res.json({count:await publishCandidates(req.sb,data),offsets:data.display_offsets});}));
 app.get('/api/projects/:id/facilities',admin,route(async(req,res)=>res.set('Cache-Control','no-store').json(await load(req))));
 app.get('/api/projects/:id/facilities/terrain',admin,route(async(req,res)=>{
  const data=await load(req);if(!data||data.id!==req.query?.analysis_id)throw Error('정온시설 분석 결과가 변경되었습니다. 다시 불러오세요.');
  const layer=(await rows(req,'layers',{project_id:req.params.id})).find(l=>l.id===data.layer_id);if(!layer)throw Error('사업지구 경계를 확인하세요.');
  const prepared=prepareBoundary(layer.geojson,data.radius),features=data.features;
  if(features.length>6000)throw Error('3D 표시 대상 건물이 6,000개를 넘습니다. 사업지구를 나누거나 분석거리를 줄이세요.');
  const partsOf=f=>{const parts=[];turf.flattenEach(f,part=>{
    if(part.geometry?.type!=='Polygon')return;
    const rings=part.geometry.coordinates;if(!rings.length||rings.some(r=>r.length<4||r.some(p=>!Number.isFinite(p[0])||!Number.isFinite(p[1]))))throw Error('잘못된 건물 도형');
    const roof=turf.tesselate(part).features.map(t=>t.geometry.coordinates[0].slice(0,3));
    if(!roof.length)throw Error('지붕 도형 오류');parts.push({rings,roof});
   });
   return parts;};
  const buildings=[];let skipped=0,triangleCount=0;
  for(const f of features){try{
   const parts=partsOf(f);if(!parts.length)throw Error('건물 도형 없음');
   triangleCount+=parts.reduce((sum,p)=>sum+p.roof.length+p.rings.reduce((total,r)=>total+2*(r.length-1),0),0);
   buildings.push({id:f.id,...buildingHeight(f.properties),parts});
  }catch{skipped++;}}
  if(triangleCount>250000)throw Error('건물 형상이 너무 복잡합니다. 3D 분석 범위를 줄이세요.');
  const areas=[],lines=[];let areaSkipped=0;
  turf.flattenEach(prepared.boundary,f=>{if(f.geometry?.type==='LineString')lines.push(f);else if(f.geometry?.type==='Polygon')try{areas.push(...partsOf(f));}catch{areaSkipped++;}});
  // Only topologically closed linework can become a polygon. Never close an open alignment artificially.
  if(lines.length)try{const polygons=turf.polygonize(turf.featureCollection(lines));for(const f of polygons.features)areas.push(...partsOf(f));}catch{areaSkipped++;}
  if(areas.reduce((sum,p)=>sum+p.roof.length+p.rings.reduce((n,r)=>n+r.length*2,0),triangleCount)>250000)throw Error('3D 도형이 너무 복잡합니다. 구역을 나누세요.');
  const terrain=await readTerrain(prepared.bounds);
  res.set('Cache-Control','no-store').json({analysis_id:data.id,terrain,buildings,skipped,areas,areaSkipped,openBoundary:prepared.open,boundary:prepared.boundary,buffer:prepared.buffer,complete:data.complete});
 }));
 app.post('/api/projects/:id/facilities/analyze',admin,mutate(async(req,res)=>{
  await context(req);const layer=(await rows(req,'layers',{project_id:req.params.id})).find(l=>l.id===req.body.layer_id);if(!layer)throw Error('분석할 사업지구 경계를 선택하세요.');
  const radius=Number(req.body.radius),prepared=prepareBoundary(layer.geojson,radius),raw=await source(prepared.bounds),features=analyzeBuildings(prepared,raw.features,radius),previous=await load(req),prior=new Map((previous?.features??[]).map(f=>[f.id,f.properties]));for(const f of features){const p=prior.get(f.id);if(p){f.properties.review=p.review;if(p.point_id)f.properties.point_id=p.point_id;}}
  const data={id:randomUUID(),project_id:req.params.id,layer_id:layer.id,boundary_hash:digest(layer),radius,buffer:prepared.buffer,open_boundary:prepared.open,source_total:raw.total,fetched:raw.features.length,complete:raw.complete,analyzed_at:new Date().toISOString(),features};clean(data,layer);await alignFacilities(data,getKey);await save(data);if(req.sb)try{await publishCandidates(req.sb,data);}catch{data.sync_error=true;}res.set('Cache-Control','no-store').json(data);
 }));
 app.post('/api/projects/:id/facilities/:fid/review',admin,mutate(async(req,res)=>{
  const data=await load(req);if(!data||data.id!==req.body.analysis_id)throw Error('분석 결과가 변경되었습니다. 다시 불러오세요.');const feature=data.features.find(f=>f.id===req.params.fid);if(!feature)throw Error('시설을 찾을 수 없습니다.');
  if(!['미확인','확인','제외','검토필요'].includes(req.body.review))throw Error('검토 상태를 확인하세요.');if(req.sb){const {error}=await req.sb.from('survey_reviews').upsert({project_id:data.project_id,fid:String(feature.id),status:req.body.review});if(error)throw error;}feature.properties.review=req.body.review;await save(data);res.json(feature);
 }));
 app.post('/api/projects/:id/facilities/:fid/register',admin,mutate(async(req,res)=>{
  const data=await load(req);if(!data||data.id!==req.body.analysis_id)throw Error('분석 결과가 변경되었습니다.');const f=data.features.find(f=>f.id===req.params.fid);if(!f||f.properties.review==='제외')throw Error('등록할 시설을 확인하세요.');
  const p=f.properties,name=String(req.body.name??'').trim();if(!name||name.length>100)throw Error('지점명을 100자 이내로 입력하세요.');
  const existing=await rows(req,'points',{project_id:req.params.id});if(p.point_id&&existing.some(e=>e.id===p.point_id))throw Error('이미 지점으로 등록한 시설입니다.');if(existing.some(e=>e.name===name))throw Error('이미 등록된 지점명입니다.');
  const result=await insert(req,'points',[{project_id:req.params.id,name,address:String(req.body.address??'').slice(0,300),latitude:p.latitude,longitude:p.longitude,category:'정온시설',is_extra:true,created_by:req.user.id}]);p.point_id=result[0].id;p.review='확인';await save(data);res.json(result[0]);
 }));
 app.get('/api/projects/:id/facilities.xlsx',admin,route(async(req,res)=>{
  const data=await load(req);if(!data)throw Error('먼저 시설을 분석하세요.');const rows=data.features.filter(f=>(req.query?.include_excluded==='true'||f.properties.review!=='제외')&&(req.query?.include_unknown==='true'||f.properties.candidate)).map(f=>{const p=f.properties;return {'시설명':p.name,'분류':p.category,'용도코드':p.use_code,'분류근거':p.basis,'경계이격거리(m)':p.distance_m,'위도':p.latitude,'경도':p.longitude,'검토상태':p.review,'출처':p.source,'분석시각':data.analyzed_at,'분석반경(m)':data.radius,'전체조회완료':data.complete?'예':'아니오'};});const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,XLSX.utils.json_to_sheet(rows),'정온시설 후보');res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(XLSX.write(book,{type:'buffer',bookType:'xlsx'}));
 }));
}
