import {setupTerrain} from './terrain-view.js';
import {setupFacilities} from './facilities.js';
import {setupRoadview} from './roadview-panel.js';
import {reportOptions} from './report-options.js';
import {displayName} from './display-name.js';
import {setupAddressImport} from './address-import.js';
import {pointMap,captureLocationMap} from './point-map.js';
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let token=sessionStorage.getItem('token'),current,users=[],objectUrls=[],loadGeneration=0;
function notice(s){
 $('#notice').textContent=s;
 const feedback=$('.utility[open] .feedback');
 if(feedback)feedback.textContent=s;
}
for(const button of document.querySelectorAll('[data-panel]')){
 const panel=document.getElementById(button.dataset.panel+'Dialog');
 const feedback=document.createElement('div');
 feedback.className='feedback';feedback.setAttribute('role','status');
 panel.querySelector('h2').after(feedback);
 button.onclick=()=>{feedback.textContent='';panel.showModal();};
}
function filterPoints(){
 const query=$('#pointSearch').value.trim().toLowerCase();
 for(const row of document.querySelectorAll('#points .row')){
  row.hidden=!row.firstElementChild.textContent.toLowerCase().includes(query);
 }
}
$('#pointSearch').oninput=filterPoints;
async function api(url,options={},retry=true){const r=await fetch('/api'+url,{...options,headers:{...(options.body instanceof FormData?{}:{'Content-Type':'application/json'}),...options.headers,...(token?{Authorization:'Bearer '+token}:{})}});if(r.status===401&&retry&&sessionStorage.getItem('refresh')){const s=await api('/refresh',{method:'POST',body:JSON.stringify({refresh_token:sessionStorage.getItem('refresh')})},false);token=s.access_token;sessionStorage.setItem('token',token);sessionStorage.setItem('refresh',s.refresh_token);return api(url,options,false);}if(!r.ok){let error;try{error=(await r.json()).error;}catch{}throw Error(error||'접근 또는 서버 오류');}return options.binary?r.blob():r.json();}
function guarded(fn){return async e=>{try{await fn(e);}catch(error){notice(error.message);}};}
const roadview=setupRoadview({pointMap});
const facilities=setupFacilities({api,pointMap,roadview,getCurrent:()=>current,load,notice,guarded});
const commonBoundary=()=>$('#commonBoundary').value;
const terrain=setupTerrain({api,getCurrent:()=>current,getBoundary:commonBoundary,pointMap,load,notice});
const status=await api('/status');if(status.demo){notice('로컬 데모 · 가상 자료만 사용합니다. 클라우드 연결 및 직원별 권한 테스트가 아닙니다.');$('#demoLogin').hidden=false;}else notice('');
$('#surveyExtent').onclick=()=>pointMap.setExtent(false);$('#allExtent').onclick=()=>pointMap.setExtent(true);
$('#year').value=new Date().getFullYear();$('#quarter').value=Math.ceil((new Date().getMonth()+1)/3);
async function start(){const me=await api('/me');if(me.role!=='admin')throw Error('PC 페이지는 관리자만 사용할 수 있습니다.');$('#login').hidden=true;$('#workspace').hidden=false;$('#quickNav').hidden=false;users=await api('/profiles');$('#staff').innerHTML=users.map(u=>`<option value="${esc(u.id)}">${esc(u.display_name||u.id)}</option>`).join('');const systems=await api('/coordinate-systems');const crsSelect=$('#crs');if(crsSelect.options.length===1)for(const code of systems){const option=document.createElement('option');option.value=code;option.textContent=code;crsSelect.append(option);}await loadProjects();}
async function loadProjects(){const list=await api('/projects');$('#projects').innerHTML=list.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');if(list.length)await load();else notice('먼저 사업을 등록하세요.');}
let mode='measurement';
const isQuiet=p=>p.category==='정온시설'||/^정온시설\s*·/.test(p.name)||(p.is_extra&&/^R-\d+\b/.test(p.name));
const isViewpoint=p=>p.category==='조망점';
const pointMode=p=>isViewpoint(p)?'viewpoint':isQuiet(p)?'facility':'measurement';
const originalPick=pointMap.onPick;
pointMap.onPick=p=>mode==='viewpoint'?terrain.selectMap(p):originalPick?.(p);
pointMap.onViewpointSelect=p=>{if(mode==='viewpoint')terrain.selectExisting(p);};
const originalRoadview=pointMap.onRoadview;
pointMap.onRoadview=p=>{if(mode==='viewpoint'){terrain.selectMap(p);return;}originalRoadview?.(p);};
function tabAppearance(){
 const quiet=mode==='facility',viewpoint=mode==='viewpoint';
 pointMap.quiet=quiet;pointMap.viewpoint=viewpoint;if(current)pointMap.setMode(viewpoint?'viewpoint':'browse');else pointMap.mode=viewpoint?'viewpoint':'browse';
 $('#measurementTools').hidden=quiet||viewpoint;$('#savedFacilities').hidden=!quiet;$('#savedViewpoints').hidden=!viewpoint;
 $('.facility-section').hidden=!quiet;$('#viewpointTools').hidden=!viewpoint;$('#terrainPanel').hidden=!viewpoint;
 $('#mapWorkspace').classList.toggle('viewpoint-layout',viewpoint);
 $('#mapHeading').textContent=viewpoint?'2D 조망점 지도':quiet?'정온시설 지도':'측정지점 지도';
 $('#mapCaption').textContent=viewpoint?'외곽 1km 버퍼 안에서 위치 선택 · 점선 마커는 등록 전 조망점 · 지도: 브이월드':'색상은 조사 분야, 원 안 숫자는 지점 번호입니다. 누르면 지점명·주소를 확인합니다. 점선: 등록 전 엑셀 지점 · 지도·주소검색: 브이월드';
 $('#markerLabel').textContent=viewpoint?'조망점 표시':quiet?'등록 정온시설 표시':'측정지점 표시';
 $('#surveyExtent').textContent=viewpoint?'1km 범위':quiet?'정온시설 범위':'측정지점 범위';
 $('#roadviewPick').hidden=viewpoint;$('#allExtent').hidden=viewpoint;$('#roadviewHelp').hidden=viewpoint;
 for(const [id,m]of [['measurementTab','measurement'],['facilityTab','facility'],['viewpointTab','viewpoint']]){
  const button=$('#'+id);button.setAttribute('aria-selected',String(mode===m));button.disabled=mode===m;
 }
 $('#markerToggle').checked=true;pointMap.hidePins=false;
}
async function changeTab(next){
 if(mode===next)return;
 terrain.deactivate();roadview.close();mode=next;$('#pointSearch').value='';$('.railBody').scrollTop=0;pointMap.setRegistered([]);pointMap.setAnalysis({});tabAppearance();
 $('#points').replaceChildren();$('#photos').replaceChildren();await load();
}
function setCommonBoundary(data){
 const select=$('#commonBoundary'),storageKey='field-boundary:'+data.project.id,previous=localStorage.getItem(storageKey),options=data.layers;
 select.replaceChildren();
 if(!options.length){const o=document.createElement('option');o.value='';o.textContent='사업지구 레이어를 등록하세요';select.append(o);select.disabled=true;return;}
 select.disabled=false;
 for(const l of options){const o=document.createElement('option');o.value=l.id;o.textContent=displayName(l.name)+' · '+l.source_crs;select.append(o);}
 if(options.some(l=>l.id===previous))select.value=previous;
 else {const candidate=options.find(l=>l.geojson?.features?.some(f=>/Polygon|LineString/.test(f.geometry?.type)));if(candidate)select.value=candidate.id;}
 localStorage.setItem(storageKey,select.value);
}
$('#commonBoundary').onchange=guarded(async()=>{if(!current)return;const previous=localStorage.getItem('field-boundary:'+current.project.id);localStorage.setItem('field-boundary:'+current.project.id,commonBoundary());if(previous&&previous!==commonBoundary())pointMap.setLayerVisible(previous,false);terrain.deactivate();pointMap.setAnalysis({});await load();});
$('#measurementTab').onclick=guarded(()=>changeTab('measurement'));
$('#facilityTab').onclick=guarded(()=>changeTab('facility'));
$('#viewpointTab').onclick=guarded(()=>changeTab('viewpoint'));
tabAppearance();
$('#markerToggle').onchange=e=>{pointMap.hidePins=!e.target.checked;pointMap.draw(false);};
async function load(){const id=$('#projects').value;if(!id)return false;const generation=++loadGeneration,isCurrent=()=>generation===loadGeneration;facilities.reset();if(current?.project.id!==id){terrain.deactivate();pointMap.setAnalysis({});pointMap.setRegistered([]);}const data=await api(`/projects/${id}/data`);if(!isCurrent())return false;if(current?.project.id!==data.project.id)roadview.close();
 setCommonBoundary(data);const visible=data.points.filter(p=>pointMode(p)===mode),ids=new Set(visible.map(p=>p.id));
 current={...data,points:visible,photos:data.photos.filter(p=>p.kind==='ecology'?mode==='measurement':ids.has(p.point_id))};
 current.allPoints=data.points;current.allPhotos=data.photos;
 if(mode==='facility')await facilities.refresh(data,commonBoundary());if(!isCurrent())return false;const year=Number($('#year').value),quarter=Number($('#quarter').value),photos=current.photos.filter(p=>p.year===year&&p.quarter===quarter);$('#period').textContent=`${year}년 ${quarter}분기`;
 pointMap.arrows=photos.filter(p=>Number.isFinite(p.bearing_deg)).map(p=>({lat:p.latitude,lng:p.longitude,b:p.bearing_deg}));pointMap.setRegistered([...current.points,...photos.filter(p=>p.kind==='ecology'&&p.latitude!=null&&p.longitude!=null).map((p,i)=>({id:p.id,name:`E-${i+1}`,latitude:p.latitude,longitude:p.longitude,ecology:true}))]);pointMap.setLayers(current.layers);if(commonBoundary())pointMap.setLayerVisible(commonBoundary(),true);if(mode==='viewpoint'){pointMap.setMode('viewpoint');void terrain.activate();}$('#mapExtentHint').textContent=photos.some(p=>p.kind==='ecology'&&p.latitude!=null)?'기본: 측정지점 중심 · 동식물상 촬영 위치도 보관됩니다.':'';
 $('#points').innerHTML=current.points.map(p=>`<div class="row"><div><button type="button" class="point-focus" data-point-id="${esc(p.id)}">${esc(p.name)}</button> ${p.is_extra?'· 추가지점':''}<small>${esc(p.address)}<br>${p.latitude}, ${p.longitude}</small></div><a target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}">길찾기</a></div>`).join('');
 const used=current.layers.find(l=>l.id===commonBoundary());
 const same=l=>used&&l.id!==used.id&&JSON.stringify(l.geojson)===JSON.stringify(used.geojson);
 $('#layers').innerHTML=current.layers.map(l=>`<div class="row">${esc(displayName(l.name))}<small>${esc(l.source_crs)} · ${esc(l.id.slice(0,6))}${l===used?" · 공통 사업지구":same(l)?" · 기준과 동일 도형":""}</small></div>`).join('');
 const assigned=await api(`/projects/${id}/assignments`);if(!isCurrent())return false;$('#assignments').innerHTML='';for(const a of assigned){const row=document.createElement('div');row.className='row';const name=document.createElement('span');name.textContent=users.find(u=>u.id===a.user_id)?.display_name||a.user_id;const b=document.createElement('button');b.textContent='배정 해제';b.onclick=guarded(async()=>{await api(`/projects/${id}/assignments/${a.user_id}`,{method:'DELETE'});await load();});row.append(name,b);$('#assignments').append(row);}
 objectUrls.forEach(URL.revokeObjectURL);objectUrls=[];$('#photos').innerHTML='';for(const p of photos){const blob=await api(`/photos/${p.id}/image`,{binary:true});if(!isCurrent())return false;const url=URL.createObjectURL(blob);objectUrls.push(url);const card=document.createElement('article');card.className='card';card.innerHTML=`<img alt="현장사진"><div><strong>${esc(p.kind==='ecology'?'동·식물상':current.points.find(x=>x.id===p.point_id)?.name)}</strong><p>${esc(p.captured_at ? new Date(p.captured_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}) : '촬영일시 정보 없음')}<br>촬영방향 ${Number.isFinite(p.bearing_deg)?p.bearing_deg+"°":"미확인"} · GPS 정확도 ${(p.accuracy_m == null ? '정보 없음' : Number(p.accuracy_m).toFixed(1))}m · 지점 이격 ${(p.distance_m == null ? '정보 없음' : Number(p.distance_m).toFixed(1))}m<br>${esc(p.note)}</p></div>`;card.querySelector('img').src=url;$('#photos').append(card);}if(!photos.length)$('#photos').textContent='이 분기에 등록된 사진이 없습니다.';await renderDeletionControls(photos,isCurrent);if(isCurrent())filterPoints();return isCurrent();
}
$('#loginForm').onsubmit=guarded(async e=>{e.preventDefault();const s=await api('/login',{method:'POST',body:JSON.stringify({email:$('#email').value,password:$('#password').value})});token=s.access_token;sessionStorage.setItem('token',token);if(s.refresh_token)sessionStorage.setItem('refresh',s.refresh_token);$('#password').value='';await start();});
$('#demoLogin').onclick=guarded(async()=>{const s=await api('/login',{method:'POST',body:'{}'});token=s.access_token;sessionStorage.setItem('token',token);await start();});
$('#logout').onclick=()=>{sessionStorage.clear();location.reload();};
$('#addProject').onclick=guarded(async()=>{const name=prompt('사업명');if(!name?.trim())return;await api('/projects',{method:'POST',body:JSON.stringify({name})});await loadProjects();});
$('#assign').onclick=guarded(async()=>{await api(`/projects/${$('#projects').value}/assignments`,{method:'POST',body:JSON.stringify({user_id:$('#staff').value})});await load();});
for(const id of ['projects','year','quarter'])$('#'+id).onchange=guarded(async()=>{$('#pointSearch').value='';await load();});$('#reload').onclick=guarded(load);
$('#layer').onchange=()=>{if(/\.dxf$/i.test($('#layer').files[0]?.name??'')){$('#crs').value='AUTO';$('#layerForm').requestSubmit();}};
$('#layerForm').onsubmit=guarded(async e=>{e.preventDefault();const project=$('#projects').value;const file=$('#layer').files[0];if(!file)return;const data=new FormData();data.append('file',file);let crs=$('#crs').value;if(crs==='AUTO'){notice('좌표계 후보를 비교하고 있습니다…');const result=await regionPreview(region=>{data.set('region',region);return api('/projects/'+project+'/layer-preview',{method:'POST',body:data});});if(!result.candidates.length)throw Error('좌표계를 판별할 수 없습니다. 좌표계 번호를 직접 선택해 주세요.');if(project!==$('#projects').value)return;crs=await reviewLayerCandidates(result);if(!crs){notice('구역계 등록을 취소했습니다.');return;}}if(project!==$('#projects').value)throw Error('사업이 바뀌었습니다.');data.append('crs',crs);await api('/projects/'+$('#projects').value+'/layers',{method:'POST',body:data});$('#layer').value='';$('#crs').value='AUTO';await load();notice('구역계를 등록했습니다. 적용 좌표계: '+crs);});
setupAddressImport({api,$,notice,load,guarded});
document.querySelectorAll('[data-export]').forEach(b=>b.onclick=guarded(async()=>{$('#reportDialog').close();b.disabled=true;try{if(!await load())return;
 const fmt=b.dataset.export,y=Number($('#year').value),q=Number($('#quarter').value);let options={binary:true};
 if(fmt!=='zip'){
  const fields=await reportOptions({name:current.project.name,year:y,quarter:q});if(!fields)return;const {title,period,specialNote}=fields;
  const locationMap=await captureLocationMap({...current,points:current.allPoints,photos:current.allPhotos.filter(p=>p.year===y&&p.quarter===q)});if(!locationMap)return;
  options={...options,method:'POST',body:JSON.stringify({title,period,specialNote,locationMap})};
 }
 const blob=await api(`/projects/${$('#projects').value}/export/${fmt}?year=${y}&quarter=${q}`,options),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`현장조사_${y}_${q}분기.${fmt}`;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
 }finally{b.disabled=false;}}));
if(token)start().catch(e=>{notice(e.message);sessionStorage.clear();});

async function regionPreview(request){
 const first=await request('');
 if(!first.options||first.options.length<2)return first;
 const code=await new Promise(resolve=>{
 const d=document.createElement('dialog'),title=document.createElement('h3');title.textContent='사업명에서 찾은 지역';d.append(title);
 for(const opt of [...first.options,{name:'지역 선택 없이 비교',code:''}]){
 const b=document.createElement('button');b.textContent=opt.name;b.style='display:block;margin:8px';b.onclick=()=>{d.close();d.remove();resolve(opt.code);};d.append(b);}
 d.oncancel=()=>{d.remove();resolve('');};document.body.append(d);d.showModal();
 });
 return code?request(code):first;
}
async function reviewLayerCandidates(result){if(!result.candidates.length)throw Error('국내 좌표 후보가 없습니다. 도면의 기준점과 축척을 확인하세요.');return new Promise(resolve=>{const dialog=document.createElement('dialog');dialog.style='width:min(900px,95vw);max-width:95vw';const heading=document.createElement('h2');heading.textContent='구역계 위치 확인'+(result.label?' · '+result.label:'');const note=document.createElement('p');note.textContent=result.selected?'자동 판별한 구역계 위치를 확인하고 등록하세요.':'자동 확정이 어렵습니다. 경계가 실제 사업지구와 맞는 후보를 선택하세요.';const select=document.createElement('select');for(const c of result.candidates){const o=document.createElement('option');o.value=c.crs;o.textContent=c.crs+' · '+c.reason+(c.distance_m==null?'':' · 경계 거리 점수 '+Math.round(c.distance_m)+'m');select.append(o);}select.value=result.selected||result.candidates[0].crs;const frame=document.createElement('iframe');frame.src='/map-frame';frame.title='좌표계 후보 위치';frame.style='display:block;width:100%;height:450px;border:0';const save=document.createElement('button');save.textContent=result.original?'보정본 추가':'이 위치로 등록';const info=document.createElement('p');const cancel=document.createElement('button');cancel.textContent='취소';let config;const send=()=>{const candidate=result.candidates.find(c=>c.crs===select.value);save.disabled=!config||result.original===candidate.crs;info.textContent=(result.original?'원본 '+result.original+' · ':'')+(candidate.coverage===0?'주의 · 사업 지역 밖에 있는 후보입니다.':candidate.coverage!=null?'사업명 기준 행정구역 포함률입니다. 위성지도에서 경계를 확인하세요.':'지도에서 실제 위치를 확인하세요.');if(!config)return;frame.contentWindow.postMessage({type:'survey',data:{key:config.mapKey,points:[],basemap:'Satellite',layers:[{geojson:candidate.geojson}],fit:true}},location.origin);};const message=async e=>{if(e.source!==frame.contentWindow||e.origin!==location.origin||e.data?.type!=='ready')return;config=await(await fetch('/api/map-config')).json();send();};const finish=value=>{window.removeEventListener('message',message);dialog.close();dialog.remove();resolve(value);};window.addEventListener('message',message);select.onchange=send;save.onclick=()=>finish(select.value);cancel.onclick=()=>finish(null);dialog.oncancel=e=>{e.preventDefault();finish(null);};dialog.append(heading,note,select,info,frame,save,cancel);send();document.body.append(dialog);dialog.showModal();});}

async function renderDeletionControls(photos,isCurrent=()=>true){
 for(const [index,row]of [...$('#points').children].entries()){const button=document.createElement('button');button.type='button';button.textContent=mode==='viewpoint'?'조망 시점':'로드뷰';button.onclick=()=>{const p=current.points[index];pointMap.focus(p);if(mode==='viewpoint')terrain.selectExisting(p);else roadview.open(p);$('#pointMap').scrollIntoView({behavior:'smooth',block:'center'});};row.append(button);}
 for(const b of document.querySelectorAll('[data-point-id]'))b.onclick=()=>{const p=current.points.find(p=>p.id===b.dataset.pointId);if(p){pointMap.focus(p);if(mode==='viewpoint')terrain.selectExisting(p);document.querySelector('#pointMap').scrollIntoView({behavior:'smooth',block:'center'});}};
 const removeButton=(type,row,label)=>{const b=document.createElement('button');b.className='delete-button';b.textContent='삭제';b.onclick=guarded(async()=>{if(!await confirmTrashDialog(label+'을(를) 휴지통으로 이동할까요?'+(type==='points'?' 연결된 사진도 함께 이동합니다.':'')))return;b.disabled=true;b.textContent='이동 중…';try{await api('/projects/'+current.project.id+'/resources/'+type+'/'+row.id,{method:'DELETE'});await load();}catch(err){b.disabled=false;b.textContent='삭제';throw err;}notice('휴지통으로 이동했습니다. 지도·위치도·보고서에서 제외됩니다.');});return b;};
 [...$('#points').children].forEach((el,i)=>el.append(removeButton('points',current.points[i],current.points[i].name)));
 [...$('#layers').children].forEach((el,i)=>{const layer=current.layers[i],label=document.createElement('label'),toggle=document.createElement('input');toggle.type='checkbox';toggle.checked=pointMap.enabledLayers.has(layer.id);toggle.setAttribute('aria-label',displayName(layer.name)+' 지도 표시');toggle.onchange=()=>pointMap.setLayerVisible(layer.id,toggle.checked);label.append(toggle,document.createTextNode('지도 표시'));el.append(label,removeButton('layers',layer,displayName(layer.name)+' ['+layer.id.slice(0,6)+']'+(layer.id===commonBoundary()?' (공통 사업지구)':'')));
 if(/\.dxf$/i.test(layer.name)){
 const recheck=document.createElement('button');recheck.textContent='좌표계 다시 찾기';recheck.type='button';
 recheck.onclick=guarded(async()=>{
 const project=current.project.id,path='/projects/'+project+'/layers/'+layer.id+'/recheck';
 const result=await regionPreview(region=>api(path,{method:'POST',body:JSON.stringify({region})}));
 if(current.project.id!==project)return;
 result.original=layer.source_crs;
 const crs=await reviewLayerCandidates(result);
 if(!crs||current.project.id!==project)return;
 const [copy]=await api(path,{method:'POST',body:JSON.stringify({crs})});
 if(current.project.id!==project)return;
 pointMap.setLayerVisible(layer.id,false);await load();pointMap.setLayerVisible(copy.id,true);notice('보정본을 추가하고 원본은 보존했습니다. 보정본으로 시설을 다시 분석하세요.');
 });el.append(recheck);
 }});
 [...$('#photos').children].filter(el=>el.classList.contains('card')).forEach((el,i)=>el.lastElementChild.append(removeButton('photos',photos[i],'사진')));
 const trash=await api('/projects/'+current.project.id+'/trash');if(!isCurrent())return;$('#trash').replaceChildren();if(!trash.length)$('#trash').textContent='휴지통이 비어 있습니다.';
 for(const item of trash){const row=document.createElement('div');row.className='row';const label=document.createElement('span');label.textContent=({points:'지점',photos:'사진',layers:'구역계'}[item.resource_type])+' · '+item.label;const restore=document.createElement('button');restore.textContent='복원';restore.onclick=guarded(async()=>{await api('/projects/'+current.project.id+'/resources/'+item.resource_type+'/'+item.id+'/restore',{method:'POST',body:'{}'});await load();notice('복원했습니다.');});row.append(label,restore);$('#trash').append(row);}
}
function confirmTrashDialog(message){return new Promise(resolve=>{const dialog=document.createElement('dialog'),title=document.createElement('h2'),text=document.createElement('p'),cancel=document.createElement('button'),remove=document.createElement('button');title.textContent='휴지통으로 이동';text.textContent=message;cancel.textContent='취소';remove.textContent='휴지통으로 이동';remove.className='delete-button';const finish=value=>{dialog.close();dialog.remove();resolve(value);};cancel.onclick=()=>finish(false);remove.onclick=()=>finish(true);dialog.oncancel=e=>{e.preventDefault();finish(false);};dialog.append(title,text,cancel,remove);document.body.append(dialog);dialog.showModal();cancel.focus();});}

$('#resetPassword').onclick=guarded(async()=>{const email=$('#email').value.trim();if(!email)throw Error('이메일 칸에 로그인 이메일을 입력하세요.');const button=$('#resetPassword');button.disabled=true;try{const result=await api('/password-reset',{method:'POST',body:JSON.stringify({email})});notice(result.message);}finally{button.disabled=false;}});
