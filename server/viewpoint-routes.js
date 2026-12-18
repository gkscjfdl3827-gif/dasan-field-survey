import * as turf from '@turf/turf';
import {createHash} from 'node:crypto';
import {prepareBoundary,classifyBuilding,createBuildingSource} from './facility-analysis.js';
import {getTerrain,buildingHeight} from './terrain.js';

export const VIEWPOINT_RADIUS=1000;
export function polygonParts(f){
 const parts=[];turf.flattenEach(f,part=>{
  if(part.geometry?.type!=='Polygon')return;
  const rings=part.geometry.coordinates;
  if(!rings.length||rings.some(r=>r.length<4||r.some(p=>!Number.isFinite(p[0])||!Number.isFinite(p[1]))))throw Error('유효하지 않은 면 도형');
  const roof=turf.tesselate(part).features.map(t=>t.geometry.coordinates[0].slice(0,3));
  if(!roof.length)throw Error('삼각형 생성 실패');parts.push({rings,roof});
 });return parts;
}
export function projectAreas(boundary){
 const areas=[],lines=[];let areaSkipped=0;
 turf.flattenEach(boundary,f=>{if(f.geometry?.type==='LineString')lines.push(f);else if(f.geometry?.type==='Polygon')try{areas.push(...polygonParts(f));}catch{areaSkipped++;}});
 if(lines.length)try{const polygons=turf.polygonize(turf.featureCollection(lines));for(const f of polygons.features)areas.push(...polygonParts(f));}catch{areaSkipped++;}
 return {areas,areaSkipped};
}
const complexity=parts=>parts.reduce((n,p)=>n+p.roof.length+p.rings.reduce((s,r)=>s+2*(r.length-1),0),0);
export function sceneBuildings(raw,prepared){
 const selected=[];let skipped=0;
 for(const f of raw.features??[]){try{
  if(!['Polygon','MultiPolygon'].includes(f.geometry?.type))continue;
  if(!turf.booleanIntersects(prepared.buffer,f))continue;
  const area=turf.area(f);if(!Number.isFinite(area)||area<=0)throw Error('면적 오류');
  selected.push({f,area});
 }catch{skipped++;}}
 // Largest footprints retain landmarks when a dense urban scene reaches the mesh budget.
 selected.sort((a,b)=>b.area-a.area);
 const buildings=[],features=[];let budget=180000,limited=0;
 for(const {f} of selected){
  if(buildings.length>=5000||budget<=0){limited++;continue;}
  try{const parts=polygonParts(f),count=complexity(parts);if(!parts.length)throw Error('면 없음');
   if(count>budget){limited++;continue;}budget-=count;
   const p=f.properties??{},classification=classifyBuilding(p),at=turf.pointOnFeature(f).geometry.coordinates,id=String(f.id??p.bd_mgt_sn??buildings.length);
   buildings.push({id,parts,...buildingHeight(p)});
   features.push({id,properties:{...classification,name:p.bld_nm||p.buld_nm||classification.category+' '+id.slice(-6),latitude:at[1],longitude:at[0]}});
  }catch{skipped++;}
 }
 return {buildings,features,skipped,limited,complete:!!raw.complete};
}
export function validateViewpoint(prepared,body){
 const name=String(body.name??'').trim(),latitude=body.latitude,longitude=body.longitude;
 if(!name||name.length>100||!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)throw Error('조망점 이름과 좌표를 확인하세요.');
 if(!turf.booleanPointInPolygon(turf.point([longitude,latitude]),prepared.buffer))throw Error('사업지구 경계 기준 1km 버퍼 안에서 조망점을 선정하세요.');
 return {name,latitude,longitude,address:String(body.address??'').trim().slice(0,300),category:'조망점',is_extra:true};
}
export function installViewpointRoutes(app,{admin,route,rows,insert,getKey,getBuildings,readTerrain=getTerrain}){
 const source=getBuildings??createBuildingSource({getKey}),cache=new Map(),inflight=new Map();
 async function context(req,id){
  if(!(await rows(req,'projects',{id:req.params.id}))[0])throw Error('사업 접근 권한을 확인하세요.');
  const layer=(await rows(req,'layers',{project_id:req.params.id})).find(l=>l.id===id);
  if(!layer)throw Error('공통 사업지구 경계를 선택하세요.');
  return {layer,prepared:prepareBoundary(layer.geojson,VIEWPOINT_RADIUS)};
 }
 app.get('/api/projects/:id/viewpoint-boundary',admin,route(async(req,res)=>{
  const {layer,prepared}=await context(req,String(req.query?.layer_id??''));
  res.set('Cache-Control','no-store').json({layer_id:layer.id,radius:VIEWPOINT_RADIUS,buffer:prepared.buffer});
 }));
 app.get('/api/projects/:id/viewpoint-scene',admin,route(async(req,res)=>{
  const {layer,prepared}=await context(req,String(req.query?.layer_id??''));
  const key=req.params.id+':'+layer.id+':'+createHash('sha256').update(JSON.stringify(layer.geojson)).digest('hex');
  let entry=cache.get(key);if(entry&&Date.now()-entry.at>600000){cache.delete(key);entry=null;}
  if(!entry){
   if(!inflight.has(key)){
    if(inflight.size>=2)throw Error('다른 3D 모델을 생성 중입니다. 잠시 후 다시 시도하세요.');
    const job=(async()=>{
     const a=projectAreas(prepared.boundary);if(complexity(a.areas)>70000)throw Error('사업지구 도면이 너무 복잡합니다. 3D 작업 구간을 나누세요.');
     let warning='';
     const [terrain,raw]=await Promise.all([readTerrain(prepared.bounds),source(prepared.bounds).catch(e=>{warning=e.message;return {features:[],complete:false};})]);
     const b=sceneBuildings(raw,prepared);
     const value={layer_id:layer.id,radius:VIEWPOINT_RADIUS,terrain,...a,...b,building_warning:warning,boundary:prepared.boundary,buffer:prepared.buffer,openBoundary:prepared.open};
     // Cache only a small number of generated models in memory; no changes to the project DB.
     if(cache.size>=2)cache.delete(cache.keys().next().value);
     const result={at:Date.now(),value};if(!warning&&b.complete)cache.set(key,result);return result;
    })();inflight.set(key,job);
   }
   const job=inflight.get(key);try{entry=await job;}finally{if(inflight.get(key)===job)inflight.delete(key);}
  }
  res.set('Cache-Control','no-store').json(entry.value);
 }));
 app.post('/api/projects/:id/viewpoints',admin,route(async(req,res)=>{
  const {prepared}=await context(req,String(req.body?.layer_id??''));
  const p=validateViewpoint(prepared,req.body);
  if((await rows(req,'points',{project_id:req.params.id})).some(old=>old.name===p.name))throw Error('이미 등록된 지점명입니다.');
  const result=await insert(req,'points',[{...p,project_id:req.params.id,created_by:req.user.id}]);res.json(result[0]);
 }));
}
