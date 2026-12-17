import {displayName} from './display-name.js';
import {resolveFacilityTarget} from './facility-target.js';
const colors={'주거시설':'#df6b27','종교시설':'#8547ac','교육시설':'#c28d00','의료시설':'#d03166','노유자시설':'#d03166','동·식물 관련시설':'#48822c','축사·축산시설':'#48822c','양어·양식시설':'#1485a0','확인 필요':'#7d858b'};
export function setupFacilities({api,pointMap,roadview,getCurrent,load,notice,guarded}){
 let analysis=null,project='',limit=50,revision=0;
 const $=s=>document.querySelector(s),select=$('#facilityBoundary');
 $('#facilityUnknown').checked=false;
 const action=(label,fn)=>{const b=document.createElement('button');b.textContent=label;b.type='button';b.onclick=guarded(async()=>{b.disabled=true;try{await fn();}finally{b.disabled=false;}});$('#facilityExport').after(b);};
 action('앱 업데이트 배포',async()=>{notice('비공개 저장소에 배포 중…');const v=await api('/mobile/publish',{method:'POST'});notice(v.version+' 배포 완료');});
 action('앱에 후보 공유',async()=>{if(!analysis)throw Error('먼저 분석하세요.');const v=await api('/projects/'+project+'/facilities/share',{method:'POST',body:JSON.stringify({analysis_id:analysis.id})});notice(v.count+'개 공유 완료');});
 const state=point=>resolveFacilityTarget(point,{analysis,project,current:getCurrent()});
 const addFacility=async point=>{
  const target=state(point);if(['stale','invalid','excluded','registered'].includes(target.kind))throw Error('이미 등록되었거나 후보가 변경되었습니다. 시설을 다시 선택하세요.');
  const candidate=target.feature,p=candidate?.properties??{...point,category:'현장 확인 시설',distance_m:null};
  const selectedProject=project||getCurrent()?.project.id,analysisId=analysis?.id;
  const values=await registerForm(p);if(!values)return null;
  if(getCurrent()?.project.id!==selectedProject||candidate&&analysis?.id!==analysisId)throw Error('사업 또는 분석 결과가 변경되었습니다. 다시 선택하세요.');
  const result=await api(candidate?`/projects/${selectedProject}/facilities/${encodeURIComponent(candidate.id)}/register`:`/projects/${selectedProject}/points`,{method:'POST',body:JSON.stringify(candidate?{...values,analysis_id:analysisId}:{...values,latitude:point.latitude,longitude:point.longitude})});
  await load();roadview.refreshFacilityAction();notice('정온시설을 추가지점으로 등록했습니다.');return result;
 };
 roadview.setFacilityActions({state,add:addFacility});
 const render=()=>{
  const features=analysis?.features??[],visible=features.filter(f=>f.properties.review!=='제외'&&($('#facilityUnknown').checked||f.properties.candidate));
  pointMap.setAnalysis({buffer:$('#facilityBuffer').checked?analysis?.buffer:null,buildings:$('#facilityBuildings').checked?visible.map(f=>({...f,properties:{...f.properties,color:({'확인':'#00815a','검토필요':'#e77908'})[f.properties.review]||colors[f.properties.category]||'#777'}})):[]});
  $('#facilityStatus').textContent=analysis?(analysis.sync_error?'앱 동기화 실패 · 후보 공유 재시도 · ':'')+`범위 내 건물 ${features.length}개 · 정온시설 후보 ${features.filter(f=>f.properties.candidate).length}개 · 제외 ${features.filter(f=>f.properties.review==='제외').length}개 · ${analysis.radius}m${analysis.complete?'':' · 전체 조회 미완료: 범위를 줄여 다시 분석하세요.'}${analysis.open_boundary?' · 열린 선 기준 버퍼: 사업지구 경계를 확인하세요.':''}`:'사업지구 경계를 선택하고 자동 추출을 누르세요.';
  $('#facilityExport').disabled=!analysis;$('#facilityRows').replaceChildren();
  const list=features.filter(f=>($('#facilityShowExcluded').checked||f.properties.review!=='제외')&&($('#facilityUnknown').checked||f.properties.candidate));$('#facilityLegend').replaceChildren();for(const [category,color]of Object.entries(colors)){const count=features.filter(f=>f.properties.category===category&&f.properties.review!=='제외').length;if(!count)continue;const chip=document.createElement('span');chip.style='color:'+color+';margin-right:14px;white-space:nowrap';chip.textContent='● '+category+' '+count+'개';$('#facilityLegend').append(chip);}
  for(const f of list.slice(0,limit)){const p=f.properties,card=document.createElement('article');card.className='facility-card';const title=document.createElement('strong');title.textContent=`${p.name} · ${p.category} · ${p.distance_m.toLocaleString()}m`;title.style.color=colors[p.category];const info=document.createElement('p');info.textContent=`${p.basis} · ${p.review}${p.point_id?' · 지점 등록됨':''}`;const actions=document.createElement('div');actions.className='toolbar';
   const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=guarded(fn);actions.append(b);return b;};
   button('지도',()=>{pointMap.focus(p);$('#pointMap').scrollIntoView({behavior:'smooth',block:'center'});});button('로드뷰',()=>{pointMap.focus(p);roadview.open({...p,facilityId:f.id,analysisId:analysis.id,projectId:project});$('#pointMap').scrollIntoView({behavior:'smooth',block:'center'});});
   button(p.review==='제외'?'제외 취소':'제외',async()=>{const reviewed=await api(`/projects/${project}/facilities/${encodeURIComponent(f.id)}/review`,{method:'POST',body:JSON.stringify({analysis_id:analysis.id,review:p.review==='제외'?'미확인':'제외'})});Object.assign(f,reviewed);render();});
   button('검토필요',async()=>{Object.assign(f,await api('/projects/'+project+'/facilities/'+encodeURIComponent(f.id)+'/review',{method:'POST',body:JSON.stringify({analysis_id:analysis.id,review:'검토필요'})}));render();});
   button('확인',async()=>{Object.assign(f,await api(`/projects/${project}/facilities/${encodeURIComponent(f.id)}/review`,{method:'POST',body:JSON.stringify({analysis_id:analysis.id,review:'확인'})}));render();});
   button('지점 등록',()=>addFacility({...p,facilityId:f.id,analysisId:analysis.id,projectId:project})).disabled=!!p.point_id||p.review==='제외';card.append(title,info,actions);$('#facilityRows').append(card);
  }
  $('#facilityMore').hidden=list.length<=limit;
 };
 $('#facilityAnalyze').onclick=guarded(async()=>{const version=++revision,id=project,button=$('#facilityAnalyze');button.disabled=true;$('#facilityStatus').textContent='사업지구 버퍼와 건물 형상·용도를 조회하고 있습니다…';try{const data=await api(`/projects/${id}/facilities/analyze`,{method:'POST',body:JSON.stringify({layer_id:select.value,radius:Number($('#facilityRadius').value)})});if(version!==revision||id!==project)return;analysis=data;limit=50;render();}finally{button.disabled=version!==revision||!project||!select.options.length;}});
 for(const id of ['facilityBuffer','facilityBuildings','facilityUnknown','facilityShowExcluded'])$('#'+id).onchange=render;
 $('#facilityMore').onclick=()=>{limit+=100;render();};
 $('#facilityExport').onclick=guarded(async()=>{const blob=await api(`/projects/${project}/facilities.xlsx?include_unknown=${$('#facilityUnknown').checked}&include_excluded=${$('#facilityShowExcluded').checked}`,{binary:true});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='정온시설_후보.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);});
 return {reset(){++revision;project='';analysis=null;select.replaceChildren();$('#facilityAnalyze').disabled=true;render();},async refresh(data){const version=++revision;project=data.project.id;const old=select.value;select.replaceChildren();for(const layer of data.layers){const o=document.createElement('option');o.value=layer.id;o.textContent=displayName(layer.name)+' · '+layer.source_crs;select.append(o);}if(data.layers.some(l=>l.id===old))select.value=old;analysis=null;render();const value=await api(`/projects/${project}/facilities`);if(version!==revision)return;analysis=value;render();$('#facilityAnalyze').disabled=!select.options.length;}};
}
function registerForm(p){return new Promise(resolve=>{const dialog=document.createElement('dialog'),form=document.createElement('form');form.style='display:grid;gap:12px';const heading=document.createElement('h2');heading.textContent='정온시설 지점 등록';const name=document.createElement('input');name.placeholder='예: Q-1 주거시설';name.setAttribute('aria-label','시설 지점명');name.required=true;name.maxLength=100;const address=document.createElement('input');address.placeholder='주소 (선택)';address.setAttribute('aria-label','시설 주소');const note=document.createElement('p');note.textContent=`${p.name} · ${p.category} · 사업지구 이격 ${p.distance_m==null?"미산정":p.distance_m+"m"}`;const save=document.createElement('button');save.textContent='지점으로 등록';const cancel=document.createElement('button');cancel.textContent='취소';cancel.type='button';const finish=v=>{dialog.close();dialog.remove();resolve(v);};form.onsubmit=e=>{e.preventDefault();finish({name:name.value,address:address.value});};cancel.onclick=()=>finish(null);dialog.oncancel=e=>{e.preventDefault();finish(null);};form.append(heading,note,name,address,save,cancel);dialog.append(form);document.body.append(dialog);dialog.showModal();name.focus();});}
