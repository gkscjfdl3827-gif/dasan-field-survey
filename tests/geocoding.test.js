import test from 'node:test';
import assert from 'node:assert/strict';
import XLSX from 'xlsx';
import {pointRows} from '../server/core.js';
import {createKakaoGeocoder,validatedImport,baseAddress} from '../server/geocoding.js';
function book(rows){const b=XLSX.utils.book_new();XLSX.utils.book_append_sheet(b,XLSX.utils.json_to_sheet(rows),'지점');return XLSX.write(b,{type:'buffer',bookType:'xlsx'});}
test('address-only and mixed Excel rows preserve given coordinates, reject incomplete/blank rows',()=>{
 const result=pointRows(book([{'지점명':'A-1','주소':'서울특별시 중구 세종대로 110'},{'지점명':'N-1','주소':'직접 좌표','위도':37.5,'경도':127}]),{allowAddressOnly:true});
 assert.equal(result[0].latitude,null);assert.equal(result[1].longitude,127);
 assert.throws(()=>pointRows(book([{'지점명':'A','주소':''}]),{allowAddressOnly:true}));
 assert.throws(()=>pointRows(book([{'지점명':'A','주소':'서울','위도':37}]),{allowAddressOnly:true}));
});
test('Kakao sends building-inclusive query in similar mode and keeps the key on the server',async()=>{
 const geocode=createKakaoGeocoder({getKey:async()=>'test-secret',fetchImpl:async(url,opts)=>{assert.equal(url.origin,'https://dapi.kakao.com');assert.equal(url.searchParams.get('query'),'서울특별시 중구 세종대로 110');assert.equal(opts.headers.Authorization,'KakaoAK test-secret');return Response.json({documents:[{address_name:'서울 중구 태평로1가 31',road_address:{address_name:'서울 중구 세종대로 110'},address:{address_name:'서울 중구 태평로1가 31'},x:'126.978',y:'37.5665'},{address_name:'잘못된 응답',x:'NaN',y:'0'}]});}});
 const results=await geocode('서울특별시 중구 세종대로 110');assert.equal(results.length,1);assert.equal(results[0].longitude,126.978);assert.equal(results[0].latitude,37.5665);assert.ok(!JSON.stringify(results).includes('test-secret'));
});
test('road/lot building suffix extraction does not truncate numbered street names',()=>{
 assert.equal(baseAddress('가상특별시 예시구 예제로11길 7 지식산업센터'),'가상특별시 예시구 예제로11길 7');
 assert.equal(baseAddress('가상시 예시구 예제로11길 7-2 (센터)'),'가상시 예시구 예제로11길 7-2');
 assert.equal(baseAddress('가상도 예시군 예시면 예시리 123-4 마을회관'),'가상도 예시군 예시면 예시리 123-4');
 assert.equal(baseAddress('지식산업센터'),null);
});
test('keyword fallback retains several place candidates without guessing one',async()=>{
 const calls=[];const g=createKakaoGeocoder({getKey:async()=>'test',fetchImpl:async(url)=>{calls.push(url.pathname);if(url.pathname.endsWith('/address.json')){assert.equal(url.searchParams.get('analyze_type'),'similar');return Response.json({documents:[]});}return Response.json({documents:[{place_name:'센터 A',road_address_name:'가상시 예시구 예제로11길 7',x:'127.119',y:'37.485'},{place_name:'센터 B',road_address_name:'가상시 예시구 예제로11길 9',x:'127.12',y:'37.486'}]});}});
 const rows=await g('센터 검색');assert.equal(rows.length,2);assert.equal(rows[0].method,'카카오 장소검색');assert.equal(calls.length,2);
});
test('road address retry strips building suffix only after full address and place searches fail',async()=>{
 const q='가상특별시 예시구 예제로11길 7 지식산업센터',base='가상특별시 예시구 예제로11길 7',calls=[];
 const g=createKakaoGeocoder({getKey:async()=>'test',fetchImpl:async(url)=>{calls.push(url.searchParams.get('query'));return Response.json({documents:url.searchParams.get('query')===base?[{address_name:base,x:'127.001',y:'37.001'}]:[]});}});
 const rows=await g(q);assert.deepEqual(calls,[q,q,base]);assert.equal(rows[0].matched_address,base);assert.match(rows[0].method,/건물명 제외/);
});
test('missing key, not found and quota error cannot fabricate a coordinate',async()=>{
 await assert.rejects(createKakaoGeocoder({getKey:async()=>''})('서울시청'),/키/);
 assert.deepEqual(await createKakaoGeocoder({getKey:async()=>'x',fetchImpl:async()=>Response.json({documents:[]})})('없는 주소 123'),[]);
 await assert.rejects(createKakaoGeocoder({getKey:async()=>'x',fetchImpl:async()=>new Response('',{status:429})})('서울시청'),/한도/);
});
test('registration requires explicit confirmation and actual finite coordinates',()=>{
 const p={name:'A-1',address:'서울',latitude:37.5,longitude:127};
 assert.throws(()=>validatedImport([p]),/확인/);
 assert.throws(()=>validatedImport([{...p,confirmed:true,latitude:null}]),/위치/);
 assert.throws(()=>validatedImport([{...p,confirmed:true},{...p,confirmed:true}]),/중복/);
 assert.equal(validatedImport([{...p,confirmed:true}])[0].is_extra,false);
});
