import test from 'node:test';
import assert from 'node:assert/strict';
import proj4 from 'proj4';
import {coordinateSystems,layerCandidates,selectLayer} from '../server/layer-crs.js';
const dxf=([x,y],note='')=>`999\n${note}\n0\nSECTION\n2\nENTITIES\n0\nLINE\n8\n0\n10\n${x}\n20\n${y}\n11\n${x+100}\n21\n${y+100}\n0\nENDSEC\n0\nEOF\n`;
const point={latitude:37.5,longitude:127.1};
test('23 CRS definitions round trip coordinates in Korean CAD systems',()=>{
 assert.equal(coordinateSystems.length,23);
 for(const crs of coordinateSystems.filter(c=>c!=='EPSG:4326')){const xy=proj4('EPSG:4326',crs,[127.1,37.5]);const result=selectLayer(dxf(xy),'dxf',crs).geojson.features[0].geometry.coordinates[0];assert.ok(Math.abs(result[0]-127.1)<.00002,crs);assert.ok(Math.abs(result[1]-37.5)<.00002,crs);}
});
test('explicit EPSG is preserved and automatic UTM candidate uses registered points',()=>{
 const xy=proj4('EPSG:4326','EPSG:32652',[127.1,37.5]);assert.equal(selectLayer(dxf(xy,'EPSG:32652'),'dxf','AUTO',[point]).crs,'EPSG:32652');
 assert.equal(layerCandidates(dxf(xy),'dxf',[point])[0].crs,'EPSG:32652');
});
test('ambiguous central belt datums require review rather than silent selection',()=>{
 const xy=proj4('EPSG:4326','EPSG:5181',[127.1,37.5]);const candidates=layerCandidates(dxf(xy),'dxf',[point]);assert.ok(candidates.some(c=>c.crs==='EPSG:5181'));assert.throws(()=>selectLayer(dxf(xy),'dxf','AUTO',[point]),/후보가 여러/);
});
test('local drawing origin and unsupported CRS are rejected',()=>{
 assert.throws(()=>selectLayer(dxf([10,20]),'dxf','AUTO'),/候補|후보/);assert.throws(()=>selectLayer(dxf([10,20]),'dxf','EPSG:999999'));
});
test('swapped millimetre uploads and robust fallback',()=>{
 const [x,y]=proj4('EPSG:4326','EPSG:5186',[127.1,37.5]);
 const text=dxf([y*1000,x*1000]);
 const best=layerCandidates(text,'dxf',[point,point,{latitude:34,longitude:128}])[0];
 assert.equal(best.crs,'EPSG:5186/YX/mm');
 assert.deepEqual(selectLayer(text,'dxf',best.crs).geojson,best.geojson);
});
test('wrong embedded declaration is demoted and saved layer can be recovered',async()=>{
 const {recoverDrawing}=await import('../server/layer-crs.js');
 const xy=proj4('EPSG:4326','EPSG:5186',[127.1,37.5]);
 const source=dxf(xy,'EPSG:5187');
 const wrong=selectLayer(source,'dxf','EPSG:5187');
 const raw=recoverDrawing({geojson:wrong.geojson,source_crs:wrong.crs});
 for(const input of [source,raw])assert.equal(layerCandidates(input,'dxf',[point])[0].crs,'EPSG:5186');
});
