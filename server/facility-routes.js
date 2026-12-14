import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import XLSX from 'xlsx';
import {prepareBoundary,analyzeBuildings,createBuildingSource} from './facility-analysis.js';
export function installFacilityRoutes(app,{admin,route,rows,insert,getKey,dataDir,getBuildings}){
 const source=getBuildings??createBuildingSource({getKey}),locks=new Map();
 const mutate=fn=>route(async(req,res)=>{const id=req.params.id,previous=locks.get(id)??Promise.resolve();let release;const pending=new Promise(r=>release=r);locks.set(id,pending);await previous;try{await fn(req,res);}finally{release();if(locks.get(id)===pending)locks.delete(id);}});
 const file=id=>path.join(dataDir,'facilities-'+id+'.json');
 const save=async data=>{await fs.mkdir(dataDir,{recursive:true});const temp=file(data.project_id)+'.'+randomUUID()+'.tmp';await fs.writeFile(temp,JSON.stringify(data));await fs.rename(temp,file(data.project_id));};
 const digest=layer=>createHash('sha256').update(JSON.stringify(layer.geojson)).digest('hex');
 async function context(req){const project=(await rows(req,'projects',{id:req.params.id}))[0];if(!project)throw Error('사업 접근 권한을 확인하세요.');return project;}
 async function load(req){await context(req);let data;try{data=JSON.parse(await fs.readFile(file(req.params.id),'utf8'));}catch{return null;}const layer=(await rows(req,'layers',{project_id:req.params.id})).find(l=>l.id===data.layer_id);if(!layer||digest(layer)!==data.boundary_hash)return null;return data;}
 app.get('/api/projects/:id/facilities',admin,route(async(req,res)=>res.set('Cache-Control','no-store').json(await load(req))));
 app.post('/api/projects/:id/facilities/analyze',admin,mutate(async(req,res)=>{
  await context(req);const layer=(await rows(req,'layers',{project_id:req.params.id})).find(l=>l.id===req.body.layer_id);if(!layer)throw Error('분석할 사업지구 경계를 선택하세요.');
  const radius=Number(req.body.radius),prepared=prepareBoundary(layer.geojson,radius),raw=await source(prepared.bounds),features=analyzeBuildings(prepared,raw.features,radius),previous=await load(req),prior=new Map((previous?.features??[]).map(f=>[f.id,f.properties]));for(const f of features){const p=prior.get(f.id);if(p){f.properties.review=p.review;if(p.point_id)f.properties.point_id=p.point_id;}}
  const data={id:randomUUID(),project_id:req.params.id,layer_id:layer.id,boundary_hash:digest(layer),radius,buffer:prepared.buffer,open_boundary:prepared.open,source_total:raw.total,fetched:raw.features.length,complete:raw.complete,analyzed_at:new Date().toISOString(),features};await save(data);res.set('Cache-Control','no-store').json(data);
 }));
 app.post('/api/projects/:id/facilities/:fid/review',admin,mutate(async(req,res)=>{
  const data=await load(req);if(!data||data.id!==req.body.analysis_id)throw Error('분석 결과가 변경되었습니다. 다시 불러오세요.');const feature=data.features.find(f=>f.id===req.params.fid);if(!feature)throw Error('시설을 찾을 수 없습니다.');
  if(!['미확인','확인','제외'].includes(req.body.review))throw Error('검토 상태를 확인하세요.');feature.properties.review=req.body.review;await save(data);res.json(feature);
 }));
 app.post('/api/projects/:id/facilities/:fid/register',admin,mutate(async(req,res)=>{
  const data=await load(req);if(!data||data.id!==req.body.analysis_id)throw Error('분석 결과가 변경되었습니다.');const f=data.features.find(f=>f.id===req.params.fid);if(!f||f.properties.review==='제외')throw Error('등록할 시설을 확인하세요.');
  const p=f.properties,name=String(req.body.name??'').trim();if(!name||name.length>100)throw Error('지점명을 100자 이내로 입력하세요.');
  const existing=await rows(req,'points',{project_id:req.params.id});if(p.point_id&&existing.some(e=>e.id===p.point_id))throw Error('이미 지점으로 등록한 시설입니다.');if(existing.some(e=>e.name===name))throw Error('이미 등록된 지점명입니다.');
  const result=await insert(req,'points',[{project_id:req.params.id,name,address:String(req.body.address??'').slice(0,300),latitude:p.latitude,longitude:p.longitude,category:'기타',is_extra:true,created_by:req.user.id}]);p.point_id=result[0].id;p.review='확인';await save(data);res.json(result[0]);
 }));
 app.get('/api/projects/:id/facilities.xlsx',admin,route(async(req,res)=>{
  const data=await load(req);if(!data)throw Error('먼저 시설을 분석하세요.');const rows=data.features.filter(f=>(req.query?.include_excluded==='true'||f.properties.review!=='제외')&&(req.query?.include_unknown==='true'||f.properties.candidate)).map(f=>{const p=f.properties;return {'시설명':p.name,'분류':p.category,'용도코드':p.use_code,'분류근거':p.basis,'경계이격거리(m)':p.distance_m,'위도':p.latitude,'경도':p.longitude,'검토상태':p.review,'출처':p.source,'분석시각':data.analyzed_at,'분석반경(m)':data.radius,'전체조회완료':data.complete?'예':'아니오'};});const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,XLSX.utils.json_to_sheet(rows),'정온시설 후보');res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(XLSX.write(book,{type:'buffer',bookType:'xlsx'}));
 }));
}
