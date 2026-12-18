import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeTerrarium,planTerrain,getTerrain,buildingHeight,mercator} from '../server/terrain.js';
import {gridPosition,sampleTerrain,buildModel,cameraBasis,groundPoint,pickGround,insideBuffer} from '../admin/terrain-model.js';
const bbox=[127,37,127.005,37.004];
test('Terrarium samples real-valued tile encoding with fractional and negative elevations',async()=>{
 assert.equal(decodeTerrarium(127,255,128),-.5);
 assert.equal(decodeTerrarium(128,100,128),100.5);
 const pixels=new Uint8Array(256*256*4);for(let i=0;i<pixels.length;i+=4)pixels.set([128,100,128,255],i);
 const terrain=await getTerrain(bbox,{readTile:async()=>pixels});
 assert.equal(terrain.heights.length,terrain.cols*terrain.rows);assert.equal(terrain.min,100.5);assert.equal(terrain.max,100.5);
 assert.equal(terrain.heights.every(v=>v===100.5),true);
 await assert.rejects(getTerrain(bbox,{readTile:async()=>{throw Error('DEM unavailable');}}),/DEM unavailable/);
 assert.throws(()=>planTerrain([0,0,1,1]),/국내/);
 const plan=planTerrain([127,37,127.22,37.14]);assert.ok(plan.tiles.length<=36);assert.ok(plan.rows<=161&&plan.cols<=161);
});
test('height use measured attributes first, then floor estimate, then explicit fallback',()=>{
 assert.deepEqual(buildingHeight({HEIGHT:'12.5',GRND_FLR:7}),{height_m:12.5,height_source:'건물 높이 속성'});
 assert.deepEqual(buildingHeight({height:0,grnd_flr:'3'}),{height_m:9,height_source:'층수 × 3m (추정)'});
 assert.deepEqual(buildingHeight({height:-100,grnd_flr:0}),{height_m:4,height_source:'기본 4m (추정)'});
});
test('model preserves terrain grid, builds candidate geometry and raises project area without changing elevation data',()=>{
 const [west,north]=mercator(127,37.004),[east,south]=mercator(127.005,37);
 const terrain={extent:{west,north,east,south},width:440,height:444,rows:2,cols:2,heights:[100,120,110,130],min:100,max:130,spacing_m:30};
 assert.equal(sampleTerrain(terrain,.5,.5),115);
 const [x,y]=gridPosition(terrain,127,37.004);assert.ok(Math.abs(x)<1e-9&&Math.abs(y)<1e-9);
 const ring=[[127.001,37.001],[127.002,37.001],[127.002,37.002],[127.001,37.001]];
 const part={rings:[ring],roof:[ring.slice(0,3)]},scene={terrain,areas:[part],buildings:[{id:'b',height_m:9,height_source:'층수 × 3m (추정)',parts:[part]}]};
 const features=[{id:'b',properties:{candidate:true,latitude:37.0013,longitude:127.0013,name:'시설'}}];
 const model=buildModel(scene,{features,projectHeight:25}),flat=buildModel(scene,{features,projectHeight:0});
 assert.equal(model.stats.shown,1);assert.equal(model.stats.estimated,1);assert.ok(model.triangles.length>flat.triangles.length);
 assert.equal(model.triangles.every(Number.isFinite),true);assert.deepEqual(terrain.heights,[100,120,110,130]);
 const excluded=buildModel(scene,{features:[{...features[0],properties:{...features[0].properties,review:'제외'}}]});assert.equal(excluded.stats.shown,0);
 const camera=cameraBasis(.65,.65);assert.ok(Math.abs(camera.right.reduce((s,v,i)=>s+v*camera.up[i],0))<1e-9);
});

test('3D ground selection and 2D coordinates round-trip, with polygon buffer validation',()=>{
 const [west,north]=mercator(127,37.02),[east,south]=mercator(127.02,37);
 const terrain={extent:{west,north,east,south},width:1800,height:2200,cols:2,rows:2,heights:[100,100,100,100],min:100,max:100,spacing_m:1000};
 const p=pickGround(terrain,[0,0,200],[0,0,-1],1);assert.ok(p);assert.ok(Math.abs(p.longitude-127.01)<.0001);
 const g=groundPoint(terrain,p.longitude,p.latitude,1);assert.ok(Math.abs(g.position[0])<1e-5&&Math.abs(g.position[1])<1e-5);assert.equal(g.elevation,100);
 assert.equal(pickGround(terrain,[5000,5000,100],[0,0,-1]),null);
 const polygon={type:'Polygon',coordinates:[[[127,37],[127.02,37],[127.02,37.02],[127,37.02],[127,37]]]};
 assert.equal(insideBuffer(polygon,p.longitude,p.latitude),true);assert.equal(insideBuffer(polygon,127.1,37),false);
});
