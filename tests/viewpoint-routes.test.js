import test from 'node:test';
import assert from 'node:assert/strict';
import {installViewpointRoutes,validateViewpoint,projectAreas,VIEWPOINT_RADIUS} from '../server/viewpoint-routes.js';
import {prepareBoundary} from '../server/facility-analysis.js';
const polygon={type:'Feature',properties:{},geometry:{type:'Polygon',coordinates:[[[127,37],[127.003,37],[127.003,37.003],[127,37.003],[127,37]]]}};
const building={type:'Feature',id:'b1',properties:{height:12,usability:'01000'},geometry:polygon.geometry};
const collection={type:'FeatureCollection',features:[polygon]};
test('viewpoint 1km buffer selection is enforced and saved as normal point for existing app',async()=>{
 const routes=new Map(),points=[],app={get:(p,...f)=>routes.set('GET '+p,f.at(-1)),post:(p,...f)=>routes.set('POST '+p,f.at(-1))};
 let terrainCalls=0,buildingCalls=0,active=true;
 installViewpointRoutes(app,{admin:()=>{},route:f=>f,rows:async(req,table)=>table==='projects'?[{id:'project'}]:table==='layers'&&active?[{id:'layer',geojson:collection}]:table==='points'?points:[],insert:async(req,t,v)=>{const p={id:'vp1',...v[0]};points.push(p);return [p];},
 getBuildings:async()=>{buildingCalls++;return {features:[building],complete:true};},readTerrain:async()=>{terrainCalls++;return {source:'synthetic DEM'};}});
 const call=async(method,path,body={})=>{const res={set(){return this;},json(v){this.body=v;return this;}};await routes.get(method+' '+path)({params:{id:'project'},user:{id:'admin'},body,query:body},res);return res.body;};
 const p='/api/projects/:id/';
 const ctx=await call('GET',p+'viewpoint-boundary',{layer_id:'layer'});assert.equal(ctx.radius,1000);
 const scene=await call('GET',p+'viewpoint-scene',{layer_id:'layer'});assert.equal(scene.areas.length,1);assert.equal(scene.buildings[0].height_m,12);assert.equal(scene.features[0].properties.candidate,true);assert.equal(scene.radius,VIEWPOINT_RADIUS);
 await call('GET',p+'viewpoint-scene',{layer_id:'layer'});assert.equal(terrainCalls,1);assert.equal(buildingCalls,1);
 const saved=await call('POST',p+'viewpoints',{layer_id:'layer',name:'VP-1',latitude:37.002,longitude:127.009});assert.equal(saved.category,'조망점');assert.equal(saved.is_extra,true);assert.equal(saved.project_id,'project');
 await assert.rejects(call('POST',p+'viewpoints',{layer_id:'layer',name:'VP-2',latitude:37.1,longitude:127.1}),/1km/);
 await assert.rejects(call('POST',p+'viewpoints',{layer_id:'layer',name:'VP-1',latitude:37.002,longitude:127.009}),/이미/);
 active=false;await assert.rejects(call('GET',p+'viewpoint-scene',{layer_id:'layer'}),/공통/);
});
test('open alignments remain lines and do not create invented area',()=>{
 const line={type:'Feature',properties:{},geometry:{type:'LineString',coordinates:[[127,37],[127.003,37.002]]}},raw={type:'FeatureCollection',features:[line]};
 const prepared=prepareBoundary(raw,1000);
 assert.equal(projectAreas(prepared.boundary).areas.length,0);
 assert.throws(()=>validateViewpoint(prepared,{name:'bad',latitude:38,longitude:127}),/1km/);
});
