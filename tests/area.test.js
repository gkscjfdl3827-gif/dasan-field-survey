import test from 'node:test';
import assert from 'node:assert/strict';
import {matchAreas,rankArea,reverseAddress} from '../server/area.js';
import {polygon,point,featureCollection} from '@turf/turf';
test('project area works before point import and retains ambiguous choices',()=>{
 const rows=['전남 광양시','서울특별시 중구','부산광역시 중구'].map(full_nm=>({full_nm,sig_kor_nm:full_nm.split(' ')[1]}));
 assert.equal(matchAreas('광양국가산업단지 재생사업',rows).length,1);
 assert.equal(matchAreas('광양',rows).length,1);
 assert.equal(matchAreas('중구 사업',rows).length,2);
 assert.equal(matchAreas('서울 중구 조사',rows).length,1);
 const shape=polygon([[[0,0],[1,0],[1,1],[0,1],[0,0]]]);
 const list=rankArea([{geojson:featureCollection([point([2,2])])},{geojson:featureCollection([shape])}],{shape,label:'지역'});
 assert.deepEqual(list.map(x=>x.coverage),[1,0]);
});
test('reverse address uses selected coordinates and prioritizes road, falls back to parcel',async()=>{
 for(const values of [[{type:'parcel',text:'parcel'},{type:'road',text:'road'}],[{type:'parcel',text:'parcel'}],[]]){
 const got=await reverseAddress('fake',37,127,async u=>{assert.equal(u.searchParams.get('point'),'127,37');return {json:async()=>({response:{result:values}})};});
 assert.equal(got,values.at(-1)?.text??'');
 }
});
