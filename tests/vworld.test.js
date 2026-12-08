import test from 'node:test';import assert from 'node:assert/strict';
import {createVworldGeocoder,categoryFor} from '../server/vworld.js';
test('VWorld retries building suffix and rejects unavailable coordinates',async()=>{
 const queries=[];const geo=createVworldGeocoder({getKey:async()=>'test-key',fetchImpl:async url=>{const query=url.searchParams.get('address');queries.push(query);return {ok:true,json:async()=>({response:query==='가상특별시 예시구 예제로11길 7'?{status:'OK',refined:{text:query},result:{point:{x:'127.001',y:'37.001'}}}:{status:'NOT_FOUND'}})};}});
 const r=await geo('가상특별시 예시구 예제로11길 7 지식산업센터');assert.equal(r.length,1);assert.equal(r[0].longitude,127.001);assert.ok(queries.includes('가상특별시 예시구 예제로11길 7'));
 assert.deepEqual(await geo('없는 주소'),[]);assert.equal(categoryFor('A-1'),'대기질');assert.equal(categoryFor('GW-2'),'지하수질');assert.equal(categoryFor('SW-1'),'지표수질');
});
