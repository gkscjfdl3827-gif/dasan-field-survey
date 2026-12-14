import {roadviewUrl} from './roadview-links.js';
export function setupRoadview({pointMap}){
 const panel=document.querySelector('#roadviewPanel'),frame=document.querySelector('#roadviewFrame'),label=document.querySelector('#roadviewPosition');
 let initialized=false,selected,facilityActions;
 const add=document.createElement('button'),help=document.createElement('p');add.id='roadviewAddFacility';add.type='button';add.textContent='정온시설 추가';help.className='muted';help.textContent='로드뷰로 확인한 뒤 선택한 시설 좌표에 등록합니다.';frame.after(add,help);
 const update=()=>{const state=facilityActions?.state(selected);add.disabled=!facilityActions||!selected||['invalid','stale','excluded','registered'].includes(state?.kind);add.textContent=state?.kind==='registered'?'등록된 지점':state?.kind==='excluded'?'제외한 후보':'정온시설 추가';};
 add.onclick=async()=>{if(!selected||!facilityActions)return;const target=selected;add.disabled=true;try{const result=await facilityActions.add(target);if(result&&selected===target)selected={...target,id:result.id};}catch(error){help.textContent=error.message;}finally{update();}};
 const send=()=>{if(selected)frame.contentWindow.postMessage({type:'roadview-position',latitude:selected.latitude,longitude:selected.longitude},location.origin);};
 window.addEventListener('message',event=>{if(event.source===frame.contentWindow&&event.origin===location.origin&&event.data?.type==='roadview-ready')send();});
 const open=point=>{
  const {latitude,longitude}=point;roadviewUrl(latitude,longitude);
  selected=point;
  help.textContent='로드뷰로 확인한 뒤 선택한 시설 좌표에 등록합니다.';update();
  panel.hidden=false;document.querySelector('#mapRoadviewLayout').classList.add('with-roadview');label.textContent=`${point.name||'지도에서 선택한 위치'} · ${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
  document.querySelector('#roadviewExternal').href=roadviewUrl(latitude,longitude);
  // Navigating ensures a newly created iframe never loses its initial selection.
  const src='/roadview.html?lat='+latitude+'&lng='+longitude;
  if(!initialized){frame.src=src;initialized=true;}else send();
  pointMap.setMode('roadview');
 };
 document.querySelector('#roadviewPick').onclick=()=>{pointMap.setMode('roadview');document.querySelector('#roadviewHelp').textContent='지도에서 인근 도로 또는 지점을 누르세요.';};
 const close=()=>{selected=null;panel.hidden=true;document.querySelector('#mapRoadviewLayout').classList.remove('with-roadview');pointMap.setMode('browse');document.querySelector('#roadviewHelp').textContent='';};
 document.querySelector('#roadviewClose').onclick=close;
 pointMap.onRoadview=open;
 pointMap.onPick=point=>{if(pointMap.mode==='roadview')open(point);};
 return {open,close,setFacilityActions(actions){facilityActions=actions;update();},refreshFacilityAction:update};
}
