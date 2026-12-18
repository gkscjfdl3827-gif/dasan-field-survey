import test from 'node:test';
import assert from 'node:assert/strict';
import * as turf from '@turf/turf';
import {prepareBoundary,classifyBuilding,distanceFromBoundary,analyzeBuildings,createBuildingSource} from '../server/facility-analysis.js';
const square=(x,y,w=.0001)=>turf.polygon([[[x,y],[x+w,y],[x+w,y+w],[x,y+w],[x,y]]]);
test('classifies true building use codes, keeps unknowns and uncertain livestock distinct',()=>{
 assert.equal(classifyBuilding({usability:'01000'}).category,'주거시설');assert.equal(classifyBuilding({usability:'06000'}).category,'종교시설');assert.equal(classifyBuilding({usability:'10000'}).category,'교육시설');assert.equal(classifyBuilding({buld_se_cd:'01000'}).candidate,false);assert.equal(classifyBuilding({usability:'21000'}).category,'동·식물 관련시설');assert.match(classifyBuilding({bld_nm:'시험 양계장'}).basis,/확인 필요/);
});
test('distance uses nearest polygon edge, overlap is zero and buffer rejects distant buildings',()=>{
 const site=square(127,37,.01),boundary=turf.featureCollection([site]),prepared=prepareBoundary(boundary,500);
 assert.equal(distanceFromBoundary(boundary,square(127.005,37.005)),0);
 const near=square(127.011,37.005);near.id='near';near.properties={usability:'01000'};
 const d=distanceFromBoundary(boundary,near);assert.ok(d>85&&d<95,d);
 const far=square(127.04,37.005);far.id='far';assert.deepEqual(analyzeBuildings(prepared,[near,far],500).map(f=>f.id),['near']);
});
test('closed CAD line becomes area; open alignment retains a warning and point-only input is rejected',()=>{
 const closed=turf.lineString(square(127,37,.001).geometry.coordinates[0]);assert.equal(prepareBoundary(turf.featureCollection([closed]),500).open,false);
 assert.equal(prepareBoundary(turf.featureCollection([turf.lineString([[127,37],[127.001,37]])]),500).open,true);
 assert.throws(()=>prepareBoundary(turf.featureCollection([turf.point([127,37])]),500));assert.throws(()=>prepareBoundary(turf.featureCollection([closed]),5000));
});
test('source paginates without dropping buildings and reports provider errors rather than false zero results',async()=>{
 let calls=0;const source=createBuildingSource({getKey:async()=>'synthetic-key',fetchImpl:async url=>{calls++;assert.equal(url.searchParams.get('data'),'LT_C_BLDGINFO');return {ok:true,json:async()=>({response:{status:'OK',record:{total:2},result:{featureCollection:{features:[{...square(127,37),id:String(calls)}]}}}})};}});
 const result=await source([127,37,127.01,37.01]);assert.equal(result.features.length,2);assert.equal(result.complete,true);assert.equal(calls,2);
 const denied=createBuildingSource({getKey:async()=>'synthetic-key',fetchImpl:async()=>({ok:true,json:async()=>({response:{status:'ERROR'}})})});await assert.rejects(()=>denied([127,37,128,38]),/조회 실패/);
});

test('distance buffers have rounded corners, excluding points beyond the specified diagonal distance',()=>{
 const boundary=turf.featureCollection([square(127,37,.01)]),corner=turf.point([127.01,37.01]);
 for(const radius of [100,500,1000]){
  const {buffer}=prepareBoundary(boundary,radius);
  assert.ok(buffer.geometry.coordinates[0].length>100,'rounded contour has sufficient arc vertices');
  const at=(ratio)=>turf.destination(corner,radius*ratio,45,{units:'meters'});
  assert.equal(turf.booleanPointInPolygon(at(.98),buffer),true);
  assert.equal(turf.booleanPointInPolygon(at(1.02),buffer),false);
  assert.equal(turf.booleanPointInPolygon(at(Math.sqrt(2)*.9),buffer),false);
 }
});
