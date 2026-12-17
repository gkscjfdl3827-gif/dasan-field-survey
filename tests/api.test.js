import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import JSZip from 'jszip';
import XLSX from 'xlsx';
test('local demo API: auth, upload replay, PDF/HWPX/ZIP export',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'field-test-'));const port=18788;
 const child=spawn(process.execPath,['server/index.js','--demo'],{env:{...process.env,PORT:String(port),DATA_DIR:dir},windowsHide:true,stdio:'pipe'});let logs='';child.stderr.on('data',d=>logs+=d);
 const base=`http://127.0.0.1:${port}/api`;const headers={Authorization:'Bearer demo-local'};
 const get=async(route,options={})=>{const r=await fetch(base+route,{...options,headers:{...headers,...options.headers}});assert.ok(r.ok,`${route}: ${r.status} ${await r.clone().text()}`);return r;};
 try{
  let ready=false;for(let i=0;i<100;i++){try{const r=await fetch(base+'/status');if(r.ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,50));}assert.ok(ready,logs);
  assert.equal((await fetch(base+'/projects')).status,401);
  const mapConfigResponse=await fetch(base+'/map-config');assert.equal(mapConfigResponse.status,200);const mapConfig=await mapConfigResponse.json();assert.equal(mapConfig.provider,'VWorld');assert.ok(!('key' in mapConfig));assert.ok(!('restKey' in mapConfig));
  const page=await fetch(`http://127.0.0.1:${port}/`);assert.equal(page.headers.get('referrer-policy'),'strict-origin-when-cross-origin');const html=await page.text();assert.ok(html.includes('id="pointMap"'));assert.ok(!html.includes('leaflet.js'));assert.ok(!html.includes('<button>엑셀 불러오기</button>'));
  const project=(await (await get('/projects')).json())[0],data=await(await get(`/projects/${project.id}/data`)).json(),point=data.points[0];
  const systems=await(await get('/coordinate-systems')).json();assert.equal(systems.length,23);
  const layerFile=new FormData();layerFile.append('file',new Blob(['999\nEPSG:5186\n0\nSECTION\n2\nENTITIES\n0\nLINE\n8\n0\n10\n200000\n20\n551900\n11\n200100\n21\n552000\n0\nENDSEC\n0\nEOF\n']),'boundary.dxf');
  const layerPreview=await(await get(`/projects/${project.id}/layer-preview`,{method:'POST',body:layerFile})).json();assert.equal(layerPreview.selected,'EPSG:5186');assert.equal(layerPreview.candidates[0].crs,'EPSG:5186');assert.ok(layerPreview.candidates[0].distance_m<3000);
  const beforeLayers=(await(await get(`/projects/${project.id}/data`)).json()).layers.length;assert.equal(beforeLayers,0,'preview does not persist layers');
  layerFile.append('crs','AUTO');const layer=await(await get(`/projects/${project.id}/layers`,{method:'POST',body:layerFile})).json();assert.equal(layer[0].source_crs,'EPSG:5186');assert.ok(Math.abs(layer[0].geojson.features[0].geometry.coordinates[0][0]-127)<.00001);
  assert.equal((await(await get('/geocoding/config')).json()).configured,false);
  const b=XLSX.utils.book_new();XLSX.utils.book_append_sheet(b,XLSX.utils.json_to_sheet([{'지점명':'주소만 지점','주소':'서울특별시 중구 세종대로 110'}]),'지점');const form=new FormData();form.append('file',new Blob([XLSX.write(b,{type:'buffer',bookType:'xlsx'})]),'address.xlsx');
  const preview=await(await get(`/projects/${project.id}/import-preview`,{method:'POST',body:form})).json();assert.equal(preview.points[0].latitude,null);
  assert.equal((await(await get(`/projects/${project.id}/data`)).json()).points.length,1);
  const rejected=await fetch(base+`/projects/${project.id}/import-confirm`,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({points:preview.points})});assert.equal(rejected.status,400);
  await get(`/projects/${project.id}/import-confirm`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({points:[{...preview.points[0],latitude:37.5665,longitude:126.978,confirmed:true}]})});
  assert.equal((await(await get(`/projects/${project.id}/data`)).json()).points.length,2);
  await get('/geocoding/config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:'test-only-key-123456789'})});const config=await(await get('/geocoding/config')).json();assert.equal(config.configured,true);assert.ok(!JSON.stringify(config).includes('test-only-key'));
  const jpeg=await fs.readFile(new URL('./fixtures/test-photo.jpg',import.meta.url));const metadata={id:'44444444-4444-4444-8444-444444444444',point_id:point.id,captured_at:'2026-12-04T01:00:00Z',year:2026,quarter:3,latitude:point.latitude,longitude:point.longitude,accuracy_m:4.5,gps_at:'2026-12-04T00:59:59Z',note:'자동검증용 합성 사진'};
  const upload=()=>{const form=new FormData();form.append('file',new Blob([jpeg],{type:'image/jpeg'}),'test.jpg');form.append('metadata',JSON.stringify(metadata));return get(`/projects/${project.id}/photos`,{method:'POST',body:form});};
  const first=await(await upload()).json(),second=await(await upload()).json();assert.equal(first.id,second.id);assert.equal(first.distance_m,0);assert.equal(first.quarter,3);assert.equal(first.captured_at,metadata.captured_at);
  assert.equal((await(await get(`/projects/${project.id}/data`)).json()).photos.length,1);
  for(const fmt of ['pdf','zip',...(process.env.PYTHON_BIN?['hwpx']:[])]){
   const response=await get(`/projects/${project.id}/export/${fmt}?year=2026&quarter=3`),bytes=Buffer.from(await response.arrayBuffer());
   if(fmt==='pdf')assert.equal(bytes.subarray(0,4).toString(),'%PDF');else{const zip=await JSZip.loadAsync(bytes);if(fmt==='zip'){const manifest=JSON.parse(await zip.file('manifest.json').async('string'));assert.equal(manifest.photos.length,1);assert.deepEqual(await zip.file(`originals/${first.id}.jpg`).async('nodebuffer'),jpeg);}else{assert.ok(zip.file('Contents/section0.xml'));const xml=await zip.file('Contents/section0.xml').async('string');assert.ok(xml.includes('점검결과'));assert.ok(xml.includes('pic'));}}
   if(process.env.SAVE_SAMPLES){await fs.mkdir('samples',{recursive:true});await fs.writeFile(`samples/합성사진_검증보고서.${fmt}`,bytes);}
  }
  await get(`/projects/${project.id}/resources/photos/${first.id}`,{method:'DELETE'});
  assert.equal((await(await get(`/projects/${project.id}/data`)).json()).photos.length,0);
  assert.equal((await(await get(`/projects/${project.id}/trash`)).json()).length,1);
  const emptyBackup=await JSZip.loadAsync(Buffer.from(await(await get(`/projects/${project.id}/export/zip?year=2026&quarter=3`)).arrayBuffer()));assert.equal(JSON.parse(await emptyBackup.file('manifest.json').async('string')).photos.length,0);
  await get(`/projects/${project.id}/resources/photos/${first.id}/restore`,{method:'POST'});
  assert.equal((await(await get(`/projects/${project.id}/data`)).json()).photos.length,1);
  await get(`/projects/${project.id}/resources/points/${point.id}`,{method:'DELETE'});
  const removedPointData=await(await get(`/projects/${project.id}/data`)).json();assert.equal(removedPointData.photos.length,0);assert.ok(!removedPointData.points.some(p=>p.id===point.id));
  await get(`/projects/${project.id}/resources/points/${point.id}/restore`,{method:'POST'});
  assert.equal((await(await get(`/projects/${project.id}/data`)).json()).photos.length,1);
  await get(`/projects/${project.id}/resources/layers/${layer[0].id}`,{method:'DELETE'});
  assert.equal((await(await get(`/projects/${project.id}/data`)).json()).layers.length,0);
  await get(`/projects/${project.id}/resources/layers/${layer[0].id}/restore`,{method:'POST'});
  assert.equal((await(await get(`/projects/${project.id}/data`)).json()).layers.length,1);
 }finally{child.kill();await new Promise(r=>child.once('exit',r));await fs.rm(dir,{recursive:true,force:true});}
});
