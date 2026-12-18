import {distribute} from './mobile-sync.js';
import {projectArea,rankArea,reverseAddress} from './area.js';
import express from 'express';
import {installViewpointRoutes} from './viewpoint-routes.js';
import {installFacilityRoutes} from './facility-routes.js';
import {displayName} from '../admin/display-name.js';
import {installPasswordReset} from './password-reset.js';
import {coordinateSystems,layerCandidates,selectLayer,recommended,recoverDrawing} from './layer-crs.js';
import multer from 'multer';
import {createClient} from '@supabase/supabase-js';
import {randomUUID,createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {pointRows,parseLayer,distance,surveyPeriod} from './core.js';
import {reportPdf,reportHwpx,backupZip} from './reports.js';
import {validatedImport} from './geocoding.js';
import {createVworldGeocoder,categoryFor} from './vworld.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
try {process.loadEnvFile(path.join(root,'.env'));} catch {}
const demo=process.argv.includes('--demo'),url=process.env.SUPABASE_URL,key=process.env.SUPABASE_PUBLISHABLE_KEY;
if(!demo&&(!url||!key))throw Error('Supabase 설정이 필요합니다. 데모는 node server/index.js --demo');
if(key?.startsWith('sb_secret_'))throw Error('공개 publishable 키만 사용하세요.');
if(key?.split('.').length===3){const claims=JSON.parse(Buffer.from(key.split('.')[1],'base64url').toString());if(claims.role!=='anon')throw Error('Legacy 키는 anon만 사용하세요. service_role은 금지입니다.');}
const app=express();app.disable('x-powered-by');app.use(express.json({limit:'40mb'}));
app.use((req,res,next)=>{res.set('X-Content-Type-Options','nosniff');res.set('Referrer-Policy','strict-origin-when-cross-origin');next();});
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:25*1024*1024,files:1}});
const seed=()=>({projects:[{id:'11111111-1111-4111-8111-111111111111',name:'[데모] 현장조사 테스트 사업'}],profiles:[{id:'22222222-2222-4222-8222-222222222222',display_name:'데모 관리자',role:'admin'}],assignments:[],points:[{id:'33333333-3333-4333-8333-333333333333',project_id:'11111111-1111-4111-8111-111111111111',name:'A-1',address:'서울시청 인근 (가상 지점)',latitude:37.5665,longitude:126.978,is_extra:false}],photos:[],layers:[]});
let db=seed();const dataDir=process.env.DATA_DIR??path.join(root,'data');
if(demo){await fs.mkdir(dataDir,{recursive:true});try{db=JSON.parse(await fs.readFile(path.join(dataDir,'demo.json'),'utf8'));}catch{}}
const save=()=>fs.writeFile(path.join(dataDir,'demo.json'),JSON.stringify(db,null,2));
const geocodingFile=path.join(dataDir,'vworld-settings.json');
async function geocodingKey(){if(!demo&&process.env.VWORLD_KEY)return process.env.VWORLD_KEY;try{return JSON.parse(await fs.readFile(geocodingFile,'utf8')).key;}catch{return '';}}
const geocode=createVworldGeocoder({getKey:geocodingKey});
const fail=(res,e)=>res.status(400).json({error:e.message??String(e)});
app.get('/api/status',(_,res)=>res.json({demo,storage:'Supabase Storage',version:'0.1.0'}));
app.get('/api/map-config',async(_,res)=>res.set('Cache-Control','no-store').json({provider:'VWorld',mapKey:await geocodingKey()}));
app.get('/api/roadview-config',async(_,res)=>{let javascriptKey=process.env.KAKAO_JAVASCRIPT_KEY??'';if(!javascriptKey&&!demo){try{javascriptKey=JSON.parse(await fs.readFile(path.join(dataDir,'map-settings.json'),'utf8')).javascriptKey??'';}catch{}}res.set('Cache-Control','no-store').json({javascriptKey});});
app.get('/map-frame',routeMap);
async function routeMap(req,res){try{let html=await fs.readFile(path.join(root,'mobile/assets/vworld-map.html'),'utf8');for(const [token,file]of [['LEAFLET_CSS','leaflet.css'],['LEAFLET_JS','leaflet.js'],['CAPTURE_JS','html2canvas.min.js']])html=html.replace('/*'+token+'*/',await fs.readFile(path.join(root,'admin/vendor',file),'utf8'));res.type('html').send(html);}catch{res.status(500).send('지도 파일 확인 필요');}}
installPasswordReset(app,{demo,url,key,createClient});
app.post('/api/login',async(req,res)=>{try{
 if(demo)return res.json({access_token:'demo-local',user:db.profiles[0]});
 const sb=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data,error}=await sb.auth.signInWithPassword(req.body);if(error)throw error;
 res.json({access_token:data.session.access_token,refresh_token:data.session.refresh_token});
}catch(e){fail(res,e);}});
app.post('/api/refresh',async(req,res)=>{try{if(demo)return res.json({access_token:'demo-local'});const sb=createClient(url,key,{auth:{persistSession:false}});const {data,error}=await sb.auth.refreshSession({refresh_token:req.body.refresh_token});if(error)throw error;res.json(data.session);}catch(e){fail(res,e);}});
app.use('/api',async(req,res,next)=>{
 try{
 const token=req.headers.authorization?.replace(/^Bearer /,'');if(!token)return res.status(401).json({error:'로그인이 필요합니다.'});
 if(demo){if(token!=='demo-local')return res.sendStatus(401);req.user=db.profiles[0];return next();}
 req.sb=createClient(url,key,{global:{headers:{Authorization:`Bearer ${token}`}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data,error}=await req.sb.auth.getUser(token);if(error||!data.user)return res.sendStatus(401);
 const profile=await req.sb.from('profiles').select('*').eq('id',data.user.id).single();if(profile.error)throw profile.error;req.user=profile.data;next();
 }catch(e){res.status(401).json({error:e.message});}
});
const admin=(req,res,next)=>req.user.role==='admin'?next():res.status(403).json({error:'관리자 권한이 필요합니다.'});
async function rows(req,table,filters={}){
 if(demo)return db[table].filter(r=>!r.deleted_at&&(table!=='photos'||!r.point_id||db.points.some(p=>p.id===r.point_id&&!p.deleted_at))).filter(r=>Object.entries(filters).every(([k,v])=>String(r[k])===String(v)));
 const all=[];for(let offset=0;;offset+=500){let q=req.sb.from(['points','photos','layers'].includes(table)?'active_'+table:table).select('*').order(table==='assignments'?'user_id':'id');for(const[k,v]of Object.entries(filters))q=q.eq(k,v);const {data,error}=await q.range(offset,offset+499);if(error)throw error;all.push(...data);if(data.length<500)return all;}
}
async function insert(req,table,values){if(demo){const rr=values.map(r=>({id:randomUUID(),...r}));db[table].push(...rr);await save();return rr;}const {data,error}=await req.sb.from(table).insert(values).select();if(error)throw error;return data;}
const route=fn=>async(req,res)=>{try{await fn(req,res);}catch(e){fail(res,e);}};
app.post('/api/mobile/publish',admin,route(async(req,res)=>res.json(await distribute(req.sb,root))));
const resolveArea=projectArea(geocodingKey);
app.post('/api/geocoding/reverse',admin,route(async(req,res)=>res.json({address:await reverseAddress(await geocodingKey(),req.body.latitude,req.body.longitude)})));
async function previewDrawing(req,text,ext){
 const project=(await rows(req,'projects',{id:req.params.id}))[0];
 if(!project)throw Error('사업을 확인하세요.');
 const area=ext==='dxf'&&!demo?await resolveArea(project.name,req.body?.region):{};
 const candidates=rankArea(layerCandidates(text,ext),area);
 const first=candidates[0];
 const selected=area.shape?(first?.coverage>=.8&&(first.declared||!candidates[1]?.coverage)?first.crs:null):recommended(candidates)?.crs??null;
 return {candidates,selected,region:area.code,options:area.options,label:area.label};
}
installFacilityRoutes(app,{admin,route,rows,insert,getKey:geocodingKey,dataDir});
installViewpointRoutes(app,{admin,route,rows,insert,getKey:geocodingKey});
app.get('/api/geocoding/config',admin,route(async(req,res)=>{res.set('Cache-Control','no-store').json({configured:!!await geocodingKey(),provider:'VWorld'});}));
app.post('/api/geocoding/config',admin,route(async(req,res)=>{const key=String(req.body.key??'').trim();if(key.length<16||key.length>300||/\s/.test(key)||key.startsWith('sb_'))throw Error('Supabase 키가 아닌 브이월드 지도 API 인증키를 입력하세요.');await fs.mkdir(dataDir,{recursive:true});await fs.writeFile(geocodingFile,JSON.stringify({key}),{mode:0o600});res.set('Cache-Control','no-store').json({configured:true,provider:'VWorld'});}));
app.post('/api/geocoding/search',admin,route(async(req,res)=>res.json({candidates:await geocode(req.body.address),provider:'VWorld'})));
app.post('/api/projects/:id/import-preview',admin,upload.single('file'),route(async(req,res)=>{if(!req.file)throw Error('엑셀 파일을 선택하세요.');res.json({points:pointRows(req.file.buffer,{allowAddressOnly:true})});}));
app.post('/api/projects/:id/import-confirm',admin,route(async(req,res)=>{const points=validatedImport(req.body.points).map(p=>({...p,category:p.category??categoryFor(p.name),project_id:req.params.id,created_by:req.user.id}));const existing=await rows(req,'points',{project_id:req.params.id});const duplicate=points.find(p=>existing.some(e=>e.name===p.name));if(duplicate)throw Error(`이미 등록된 지점명입니다: ${duplicate.name}`);res.json(await insert(req,'points',points));}));
app.get('/api/me',route(async(req,res)=>res.json(req.user)));
app.get('/api/projects',route(async(req,res)=>res.json(await rows(req,'projects'))));
app.post('/api/projects',admin,route(async(req,res)=>{const name=String(req.body.name??'').trim();if(!name)throw Error('사업명을 입력하세요.');res.json(await insert(req,'projects',[{name}]));}));
app.get('/api/profiles',admin,route(async(req,res)=>res.json(await rows(req,'profiles'))));
app.get('/api/projects/:id/assignments',admin,route(async(req,res)=>res.json(await rows(req,'assignments',{project_id:req.params.id}))));
app.post('/api/projects/:id/assignments',admin,route(async(req,res)=>res.json(await insert(req,'assignments',[{project_id:req.params.id,user_id:req.body.user_id}]))));
app.delete('/api/projects/:id/assignments/:uid',admin,route(async(req,res)=>{if(demo){db.assignments=db.assignments.filter(x=>x.project_id!==req.params.id||x.user_id!==req.params.uid);await save();}else{const {error}=await req.sb.from('assignments').delete().eq('project_id',req.params.id).eq('user_id',req.params.uid);if(error)throw error;}res.json({ok:true});}));
app.get('/api/projects/:id/data',route(async(req,res)=>{const id=req.params.id,project=(await rows(req,'projects',{id}))[0];if(!project)return res.sendStatus(404);const [points,photos,layers]=await Promise.all(['points','photos','layers'].map(t=>rows(req,t,{project_id:id})));res.json({project,points,photos,layers});}));
app.post('/api/projects/:id/import',admin,upload.single('file'),route(async(req,res)=>{const points=pointRows(req.file.buffer).map(p=>({...p,category:p.category??categoryFor(p.name),project_id:req.params.id,created_by:req.user.id}));res.json(await insert(req,'points',points));}));
app.get('/api/coordinate-systems',admin,(_,res)=>res.json(coordinateSystems));
app.post('/api/projects/:id/layers/:layer/recheck',admin,route(async(req,res)=>{
 const project_id=req.params.id;
 const source=(await rows(req,'layers',{project_id})).find(l=>l.id===req.params.layer);
 if(!source||!source.name.toLowerCase().endsWith('.dxf'))throw Error('DXF 구역계를 확인하세요.');
 const raw=recoverDrawing(source);
 const preview=await previewDrawing(req,raw,'dxf');const {candidates}=preview;
 if(!req.body.crs)return res.json(preview);
 const chosen=candidates.find(c=>c.crs===req.body.crs);
 if(!chosen||chosen.crs===source.source_crs)throw Error('기존 좌표계와 다른 후보를 선택하세요.');
 res.json(await insert(req,'layers',[{project_id,name:displayName(source.name).replace(/\.dxf$/i,'_보정.dxf'),source_crs:chosen.crs,geojson:chosen.geojson}]));
}));
app.post('/api/projects/:id/layer-preview',admin,upload.single('file'),route(async(req,res)=>{if(!req.file)throw Error('구역계 파일을 선택하세요.');const ext=path.extname(req.file.originalname).slice(1).toLowerCase();res.json(await previewDrawing(req,req.file.buffer.toString('utf8'),ext));}));
app.post('/api/projects/:id/layers',admin,upload.single('file'),route(async(req,res)=>{if(!req.file)throw Error('구역계 파일을 선택하세요.');const ext=path.extname(req.file.originalname).slice(1).toLowerCase(),text=req.file.buffer.toString('utf8');let crs=req.body.crs;if(!crs||crs==='AUTO'){crs=(await previewDrawing(req,text,ext)).selected;if(!crs)throw Error('좌표계 후보를 지도에서 확인하세요.');}const result=selectLayer(text,ext,crs);res.json(await insert(req,'layers',[{project_id:req.params.id,name:displayName(req.file.originalname),source_crs:result.crs,geojson:result.geojson}]));}));
app.get('/api/projects/:id/trash',route(async(req,res)=>{if(demo)return res.json(['points','photos','layers'].flatMap(type=>db[type].filter(r=>r.project_id===req.params.id&&r.deleted_at).map(r=>({...r,resource_type:type,label:r.name??(r.category??'사진')+' · '+(r.captured_at??r.uploaded_at??'')}))));res.json(await rows(req,'trash_items',{project_id:req.params.id}));}));
async function setDeleted(req,deleted){const type=req.params.type,id=req.params.rid;if(!['points','photos','layers'].includes(type))throw Error('자료 종류를 확인하세요.');if(!demo){const {data,error}=await req.sb.from(type).select('id,project_id').eq('id',id).eq('project_id',req.params.id).single();if(error||!data)throw Error('자료에 접근할 수 없습니다.');const result=await req.sb.rpc('set_resource_deleted',{p_type:type,p_id:id,p_deleted:deleted});if(result.error)throw result.error;return;}
const row=db[type].find(r=>r.id===id&&r.project_id===req.params.id);if(!row)throw Error('자료가 없습니다.');if(req.user.role!=='admin'&&(type!=='photos'||row.created_by!==req.user.id))throw Error('삭제 권한이 없습니다.');if(!deleted&&type==='photos'&&db.points.some(p=>p.id===row.point_id&&p.deleted_at))throw Error('측정지점을 먼저 복원하세요.');if(deleted===!!row.deleted_at)return;const batch=deleted?randomUUID():row.deletion_batch;const affected=type==='points'?[row,...db.photos.filter(p=>p.project_id===row.project_id&&(deleted?p.point_id===id&&!p.deleted_at:p.deletion_batch===batch))]:[row];for(const r of affected){r.deleted_at=deleted?new Date().toISOString():null;r.deleted_by=deleted?req.user.id:null;r.deletion_batch=deleted?batch:null;}await save();}
app.delete('/api/projects/:id/resources/:type/:rid',route(async(req,res)=>{await setDeleted(req,true);res.json({ok:true});}));
app.post('/api/projects/:id/resources/:type/:rid/restore',route(async(req,res)=>{await setDeleted(req,false);res.json({ok:true});}));
app.post('/api/projects/:id/points',route(async(req,res)=>{const b=req.body;if(!b.name||!Number.isFinite(b.latitude)||!Number.isFinite(b.longitude)||Math.abs(b.latitude)>90||Math.abs(b.longitude)>180)throw Error('지점명·좌표를 확인하세요.');res.json(await insert(req,'points',[{project_id:req.params.id,name:b.name,...(b.category==='정온시설'?{category:'정온시설'}:{}),address:String(b.address??''),latitude:b.latitude,longitude:b.longitude,is_extra:true,created_by:req.user.id}]));}));
async function photoBytes(req,photo){if(demo)return fs.readFile(path.join(dataDir,photo.id+'.jpg'));const {data,error}=await req.sb.storage.from('originals').download(photo.storage_path);if(error)throw error;return Buffer.from(await data.arrayBuffer());}
app.get('/api/photos/:id/image',route(async(req,res)=>{const p=(await rows(req,'photos',{id:req.params.id}))[0];if(!p)return res.sendStatus(404);res.set('Cache-Control','private, max-age=60').type(p.content_type??'image/jpeg').send(await photoBytes(req,p));}));
app.post('/api/projects/:id/photos',upload.single('file'),route(async(req,res)=>{
 const b=JSON.parse(req.body.metadata),point=(await rows(req,'points',{id:b.point_id,project_id:req.params.id}))[0];if(!point)throw Error('지점 접근 불가');
 if(!req.file||req.file.buffer[0]!==255||req.file.buffer[1]!==216)throw Error('JPEG 원본만 지원합니다.');
 for(const k of ['latitude','longitude','accuracy_m'])if(!Number.isFinite(b[k]))throw Error('GPS 정보 오류');
 if(Math.abs(b.latitude)>90||Math.abs(b.longitude)>180||b.accuracy_m<0||!Number.isFinite(Date.parse(b.gps_at)))throw Error('GPS 범위 오류');
 const id=b.id??randomUUID();if(!/^[0-9a-f-]{36}$/.test(id))throw Error('사진 ID 오류');
 if(!Number.isFinite(Date.parse(b.captured_at)))throw Error('촬영일시 오류');
 const p={id,project_id:req.params.id,point_id:point.id,created_by:req.user.id,captured_at:b.captured_at,...surveyPeriod(b,b.captured_at),latitude:b.latitude,longitude:b.longitude,accuracy_m:b.accuracy_m,gps_at:b.gps_at,is_mocked:!!b.is_mocked,distance_m:distance(point,b),sha256:createHash('sha256').update(req.file.buffer).digest('hex'),storage_path:`${req.params.id}/${req.user.id}/${id}.jpg`,note:String(b.note??'')};
 const existing=(await rows(req,'photos',{id}))[0];if(existing){if(existing.sha256!==p.sha256)throw Error('동일 ID 파일 불일치');return res.json(existing);}
 if(demo)await fs.writeFile(path.join(dataDir,id+'.jpg'),req.file.buffer);else {const {error}=await req.sb.storage.from('originals').upload(p.storage_path,req.file.buffer,{contentType:'image/jpeg',upsert:false});if(error){const {data,error:readError}=await req.sb.storage.from('originals').download(p.storage_path);if(readError||createHash('sha256').update(Buffer.from(await data.arrayBuffer())).digest('hex')!==p.sha256)throw error;}}
 res.json((await insert(req,'photos',[p]))[0]);
}));
app.route('/api/projects/:id/export/:format').all(admin,route(async(req,res)=>{
 if(!['GET','POST'].includes(req.method))return res.sendStatus(405);
 const project=(await rows(req,'projects',{id:req.params.id}))[0];if(!project)return res.sendStatus(404);
 const year=Number(req.query.year),quarter=Number(req.query.quarter);if(!Number.isInteger(year)||![1,2,3,4].includes(quarter))throw Error('연도·분기 선택 필요');
 const points=await rows(req,'points',{project_id:project.id}),photos=await rows(req,'photos',{project_id:project.id,year,quarter});
 const items=[];for(const p of photos)items.push({...p,bytes:await photoBytes(req,p),point:points.find(x=>x.id===p.point_id)});
 if(String(req.body?.specialNote??'').length>40)throw Error('점검결과는 40자 이내로 입력하세요.');
 const data={project,points,photos:items,year,quarter,special_note:String(req.body?.specialNote??'').replace(/[\r\n]/g,' ').slice(0,200),report_title:String(req.body?.title??project.name),inspection_period:String(req.body?.period??`${year}년 ${quarter}분기(00.00~00.00)`)};
 if(req.body?.locationMap){if(!/^data:image\/png;base64,/.test(req.body.locationMap))throw Error('위치도는 PNG만 지원합니다.');data.location_map=Buffer.from(req.body.locationMap.split(',')[1],'base64');if(data.location_map.length>25*1024*1024||!data.location_map.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error('위치도 PNG를 확인하세요.');}
 let bytes,type;
 if(req.params.format==='pdf'){bytes=await reportPdf(data);type='application/pdf';}
 else if(req.params.format==='hwpx'){bytes=await reportHwpx(data);type='application/hwp+zip';}
 else if(req.params.format==='zip'){bytes=await backupZip({...data,layers:await rows(req,'layers',{project_id:project.id})});type='application/zip';}
 else return res.sendStatus(404);
 res.set('Content-Disposition',`attachment; filename="field-${year}-Q${quarter}.${req.params.format}"`).type(type).send(bytes);
}));
// Local APKs may include project-specific configuration. Only distribute through the admin endpoint.
app.use((req,res,next)=>{
 let pathname;
 try{pathname=decodeURIComponent(req.path).replaceAll('\\','/');}catch{return res.sendStatus(400);}
 if(/\.apk(?:[. ]*)$/i.test(pathname)||/^\/downloads(?:\/|$)/i.test(pathname))return res.sendStatus(404);
 next();
});
app.use(express.static(path.join(root,'admin')));
app.use((err,req,res,next)=>res.status(400).json({error:err.message}));
const port=Number(process.env.PORT??8788);app.listen(port,'127.0.0.1',()=>console.log(`현장조사 ${demo?'로컬 데모':'Supabase 연결'}: http://127.0.0.1:${port}`));
