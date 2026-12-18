// Browser integration smoke: synthetic project only. No VWorld/Supabase credentials or network.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const browser=process.env.CHROME_BIN||['google-chrome','chromium','chromium-browser'].find(b=>spawnSync('which',[b],{stdio:'ignore'}).status===0);
if(!browser)throw Error('Chrome/Chromium is required for the viewpoint UI smoke test.');
const ring=[[127.009,37.007],[127.012,37.007],[127.012,37.013],[127.009,37.013],[127.009,37.007]],bufferRing=[[127,37],[127.021,37],[127.021,37.021],[127,37.021],[127,37]];
const geojson={type:'FeatureCollection',features:[{type:'Feature',properties:{},geometry:{type:'Polygon',coordinates:[ring]}}]},buffer={type:'Feature',properties:{},geometry:{type:'Polygon',coordinates:[bufferRing]}};
const merc=(lon,lat)=>[(lon+180)/360,(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2];
const [west,north]=merc(126.999,37.022),[east,south]=merc(127.022,36.999),cols=34,rows=34,heights=[];
for(let y=0;y<rows;y++)for(let x=0;x<cols;x++)heights.push(80+110*Math.exp(-((x/cols-.2)**2+(y/rows-.3)**2)*12)+60*Math.exp(-((x/cols-.82)**2+(y/rows-.8)**2)*15));
const project={id:'synthetic-project',name:'Synthetic viewpoint project'},layer={id:'synthetic-layer',name:'boundary.dxf',source_crs:'EPSG:4326',geojson};
const points=[{id:'m1',name:'A-1',address:'Synthetic site',category:'대기질',latitude:37.01,longitude:127.01},{id:'q1',name:'R-1',category:'정온시설',latitude:37.011,longitude:127.009}];
const modelBuildings=[],modelFeatures=[];
for(let i=0;i<24;i++){const x=127.004+(i%8)*.0017,y=37.003+Math.floor(i/8)*.0021,w=.00037,h=.00045,r=[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]];
 modelBuildings.push({id:'b'+i,height_m:i%4===0?18:9,height_source:i%4===0?'건물 높이 속성':'층수 × 3m (추정)',parts:[{rings:[r],roof:[[r[0],r[1],r[2]],[r[0],r[2],r[3]]]}]});
 modelFeatures.push({id:'b'+i,properties:{candidate:i%3===0,name:'Synthetic building '+i,latitude:y+h/2,longitude:x+w/2,category:i%3===0?'주거시설':'확인 필요'}});
}
const scene={radius:1000,layer_id:layer.id,terrain:{extent:{west,north,east,south},width:2040,height:2550,rows,cols,heights,min:Math.min(...heights),max:Math.max(...heights),spacing_m:77},buffer,boundary:geojson,areas:[{rings:[ring],roof:[[ring[0],ring[1],ring[2]],[ring[0],ring[2],ring[3]]]}],buildings:modelBuildings,features:modelFeatures,skipped:0,limited:0,complete:true};
const harness=`<script type="module">
const $=s=>document.querySelector(s);
const wait=async(fn,label)=>{for(let i=0;i<180;i++){if(fn())return;await new Promise(r=>setTimeout(r,100));}throw Error(label)};
const assert=(value,message)=>{if(!value)throw Error(message)};
try{
 await wait(()=>!$('#workspace').hidden&&$('#commonBoundary').value==='synthetic-layer','initial project load');
 assert(!$('#boundaryTools').hidden,'common boundary visible on measurement tab');
 await wait(()=>$('#points').textContent.includes('A-1'),'measurement point');
 assert(!$('#points').textContent.includes('R-1'),'measurement tab excludes facility');
 assert($('.rail').getBoundingClientRect().right<=$('#mapWorkspace').getBoundingClientRect().left,'desktop tools beside map');
 assert(!$('#quickNav').hidden&&$('#releaseActions button'),'utilities ready');
 for(const b of document.querySelectorAll('[data-panel]')){
  b.click();const d=$('.utility[open]');assert(d&&d.id===b.dataset.panel+'Dialog','utility opens');
  d.querySelector('form button').click();assert(!d.open,'utility closes');
 }
 const search=$('#pointSearch');
 search.value='missing-999';search.dispatchEvent(new Event('input'));assert($('#points .row').hidden,'filter');
 search.value='a-1';search.dispatchEvent(new Event('input'));assert(!$('#points .row').hidden,'find measurement');
 $('#facilityTab').click();await wait(()=>$('#points').textContent.includes('R-1')&&!$('.facility-section').hidden,'facility tab');
 assert($('#commonBoundary').value==='synthetic-layer','same project boundary');
 $('#viewpointTab').click();await wait(()=>!$('#terrainSave').disabled,'WebGL model created');
 assert(!$('#terrainPanel').hidden&&!$('#pointMap').hidden&&$('#mapWorkspace').classList.contains('viewpoint-layout'),'2D and 3D side by side');
 assert($('#terrainStatus').textContent.includes('사업지구 면 1개')&&$('#terrainStatus').textContent.includes('건물 24개'),'real mesh and building fixture used');
 $('#terrainHeight').value='35';$('#terrainHeight').dispatchEvent(new Event('change',{bubbles:true}));
 const canvas=$('#terrainCanvas'),rect=canvas.getBoundingClientRect();canvas.setPointerCapture=()=>{};
 const mouse={button:0,pointerId:1,clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2,bubbles:true};canvas.dispatchEvent(new PointerEvent('pointerdown',mouse));canvas.dispatchEvent(new PointerEvent('pointerup',mouse));
 await wait(()=>!$('#viewpointSave').disabled&&$('#terrainDetail').textContent.includes('2D'),'3D ground click selects shared 2D marker');
 await wait(()=>$('#pointMap iframe')?.contentWindow?.lastSurvey?.points?.some(p=>p.id==='viewpoint-draft'),'3D point appears on 2D');
 await fetch('/test-capture',{method:'POST'});
 $('#mapWorkspace').scrollIntoView({block:'start'});await new Promise(r=>setTimeout(r,300));await fetch('/test-capture?map=1',{method:'POST'});
 await wait(()=>document.querySelector('#pointMap iframe')?.contentWindow?.readyForTest,'2D frame initialized');
 document.querySelector('#pointMap iframe').contentWindow.postMessage({type:'test-pick'},location.origin);
 await wait(()=>!$('#viewpointSave').disabled&&$('#viewpointCoords').value==='37.005000, 127.005000'&&$('#terrainDetail').textContent.includes('· 눈높이'),'2D click selects 3D eye view');
 assert($('#viewpointCoords').value==='37.005000, 127.005000','coordinates copied');
 $('#viewpointSave').click();await wait(()=>$('#points').textContent.includes('VP-1')&&$('#viewpointSave').disabled,'viewpoint saved and visible');
 $('#measurementTab').click();await wait(()=>$('#points').textContent.includes('A-1'),'back to measurements');
 assert($('#terrainPanel').hidden&&!$('#points').textContent.includes('VP-1')&&!$('#boundaryTools').hidden,'3D stays separate');
 await fetch('/test-result',{method:'POST',body:'PASS'});
}catch(e){await fetch('/test-result',{method:'POST',body:'FAIL: '+e.message+' | '+($('#notice')?.textContent||'')+' | '+($('#terrainStatus')?.textContent||'')});}
</script>`;
const index=(await fs.readFile(path.join(root,'admin/index.html'),'utf8')).replace('<script type="module" src="app.js">','<script>sessionStorage.setItem("token","synthetic")</script><script type="module" src="app.js">').replace('</html>',harness+'</html>');
const map=`<!doctype html><body>TEST 2D MAP<script>window.readyForTest=true;parent.postMessage({type:'ready'},location.origin);addEventListener('message',e=>{if(e.origin===location.origin&&e.data.type==='survey')window.lastSurvey=e.data.data;if(e.origin===location.origin&&e.data.type==='test-pick')parent.postMessage({type:'pick',latitude:37.005,longitude:127.005},location.origin);});</script></body>`;
let profile;
async function capture(mapOnly=false){
 if(!profile)return;
 const [port]=String(await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n');
 const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),page=pages.find(p=>p.type==='page'&&p.url.includes('/'));
 if(!page)return;
 const ws=new WebSocket(page.webSocketDebuggerUrl);
 try{
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('CDP timeout')),5000);ws.addEventListener('open',()=>ws.send(JSON.stringify({id:1,method:'Page.captureScreenshot',params:{format:'png',captureBeyondViewport:false}})));ws.addEventListener('message',async e=>{const v=JSON.parse(e.data);if(v.id!==1)return;clearTimeout(timer);if(v.error){reject(Error(v.error.message));return;}await fs.writeFile(path.join(root,mapOnly?'viewpoint-ui-map.png':'viewpoint-ui-preview.png'),Buffer.from(v.result.data,'base64'));resolve();});ws.addEventListener('error',()=>{clearTimeout(timer);reject(Error('CDP connection error'));});});
 }finally{ws.close();}
}
let resolveResult;const result=new Promise(r=>resolveResult=r);
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost'),p=url.pathname;
 const json=v=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(v));};
 try{
  if(p==='/test-capture'){try{await capture(url.searchParams.has('map'));}catch(e){console.log('Preview screenshot unavailable:',e.message);}res.end('ok');return;}
  if(p==='/test-result'){let s='';for await(const c of req)s+=c;res.end('ok');resolveResult(s);return;}
  if(p==='/'){res.setHeader('Content-Type','text/html');res.end(index);return;}
  if(p==='/map-frame'){res.setHeader('Content-Type','text/html');res.end(map);return;}
  if(p==='/api/status')return json({demo:false});
  if(p==='/api/me')return json({role:'admin'});
  if(p==='/api/profiles'||p.endsWith('/assignments')||p.endsWith('/trash'))return json([]);
  if(p==='/api/coordinate-systems')return json(['EPSG:4326']);
  if(p==='/api/projects')return json([project]);
  if(p==='/api/map-config')return json({mapKey:''});
  if(p.endsWith('/data'))return json({project,points,photos:[],layers:[layer]});
  if(p.endsWith('/facilities'))return json(null);
  if(p.endsWith('/viewpoint-boundary'))return json({layer_id:layer.id,radius:1000,buffer});
  if(p.endsWith('/viewpoint-scene'))return json(scene);
  if(p.endsWith('/viewpoints')&&req.method==='POST'){let s='';for await(const c of req)s+=c;const body=JSON.parse(s);if(body.layer_id!==layer.id||body.name!=='VP-1')throw Error('unexpected viewpoint');const point={...body,id:'saved-vp',category:'조망점',is_extra:true,address:''};points.push(point);return json(point);}
  const file=path.resolve(root,'admin','.'+p);if(!file.startsWith(path.join(root,'admin')+path.sep)){res.writeHead(404);res.end();return;}
  const bytes=await fs.readFile(file);res.setHeader('Content-Type',p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'text/plain');res.end(bytes);
 }catch(e){res.statusCode=400;json({error:e.message});}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
profile=await fs.mkdtemp(path.join(os.tmpdir(),'viewpoint-ui-'));
const proc=spawn(browser,['--headless','--remote-debugging-port=0','--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-first-run','--no-default-browser-check','--window-size=1400,1000','--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port+'/'],{stdio:['ignore','ignore','pipe']});
let logs='';proc.stderr.on('data',c=>{logs=(logs+c).slice(-2500);});proc.on('error',e=>resolveResult('FAIL: '+e.message));proc.on('exit',code=>resolveResult('FAIL: Chrome exit '+code));
const timer=setTimeout(()=>resolveResult('FAIL: browser test timed out'),55000);
try{const status=await result;if(status!=='PASS')throw Error(status+'\n'+logs);console.log('PASS: three-tab UI, common boundary, WebGL scene, 2D pick, eye view and persistent viewpoint registration.');}
finally{clearTimeout(timer);proc.kill();server.close();await fs.rm(profile,{recursive:true,force:true}).catch(()=>{});}
