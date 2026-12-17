import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import XLSX from 'xlsx';
import {installFacilityRoutes} from '../server/facility-routes.js';
const shape={type:'Feature',id:'synthetic-building',properties:{usability:'01000'},geometry:{type:'Polygon',coordinates:[[[127,37],[127.0001,37],[127.0001,37.0001],[127,37.0001],[127,37]]]}};
test('facility lifecycle: review, exclude, concurrent registration, export and deleted boundary invalidation',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'facility-test-')),routes=new Map(),points=[];let active=true;
 const app={get:(p,...f)=>routes.set('GET '+p,f.at(-1)),post:(p,...f)=>routes.set('POST '+p,f.at(-1))};
 installFacilityRoutes(app,{admin:()=>{},route:fn=>fn,dataDir:dir,readTerrain:async()=>({source:'synthetic DEM'}),getBuildings:async()=>({features:[shape],total:1,complete:true}),rows:async(req,t)=>t==='projects'?[{id:'project'}]:t==='layers'&&active?[{id:'boundary',geojson:{type:'FeatureCollection',features:[shape]}}]:t==='points'?points:[],insert:async(req,t,values)=>{const row={id:'saved-point',...values[0]};points.push(row);return [row];}});
 const call=async(method,route,body={})=>{const res={set(){return this;},type(){return this;},json(v){this.body=v;return this;},send(v){this.body=v;return this;}};await routes.get(method+' '+route)({params:{id:'project',fid:'synthetic-building'},user:{id:'admin'},body,query:body},res);return res.body;};
 try{
  const data=await call('POST','/api/projects/:id/facilities/analyze',{layer_id:'boundary',radius:500});assert.equal(data.features.length,1);
  const body={analysis_id:data.id};
  const scene=await call('GET','/api/projects/:id/facilities/terrain',body);assert.equal(scene.terrain.source,'synthetic DEM');assert.equal(scene.buildings.length,1);assert.equal(scene.areas.length,1);assert.ok(scene.areas[0].roof.length);assert.equal(scene.buildings[0].height_m,4);
  await assert.rejects(()=>call('GET','/api/projects/:id/facilities/terrain',{analysis_id:'stale'}),/변경/);
  await call('POST','/api/projects/:id/facilities/:fid/review',{...body,review:'제외'});
  await assert.rejects(()=>call('POST','/api/projects/:id/facilities/:fid/register',{...body,name:'Q-1'}),/확인/);
  await call('POST','/api/projects/:id/facilities/:fid/review',{...body,review:'미확인'});
  const outcomes=await Promise.allSettled(['Q-1','Q-2'].map(name=>call('POST','/api/projects/:id/facilities/:fid/register',{...body,name,address:'가상 주소'})));assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);assert.equal(points.length,1);assert.equal(points[0].category,'정온시설');
  const exported=await call('GET','/api/projects/:id/facilities.xlsx');const sheet=XLSX.read(exported,{type:'buffer'});const rows=XLSX.utils.sheet_to_json(sheet.Sheets[sheet.SheetNames[0]]);assert.equal(rows[0]['검토상태'],'확인');assert.equal(rows[0]['경계이격거리(m)'],0);
  const again=await call('POST','/api/projects/:id/facilities/analyze',{layer_id:'boundary',radius:300});assert.equal(again.features[0].properties.point_id,'saved-point');
  active=false;await assert.rejects(()=>call('GET','/api/projects/:id/facilities/terrain',{analysis_id:again.id}),/변경/);assert.equal(await call('GET','/api/projects/:id/facilities'),null,'removed boundary removes its analysis');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
