import {roadviewUrl} from './roadview-links.js';
export function setupRoadview({pointMap}){
 const panel=document.querySelector('#roadviewPanel'),frame=document.querySelector('#roadviewFrame'),label=document.querySelector('#roadviewPosition');
 let initialized=false,selected;
 const send=()=>{if(selected)frame.contentWindow.postMessage({type:'roadview-position',latitude:selected.latitude,longitude:selected.longitude},location.origin);};
 window.addEventListener('message',event=>{if(event.source===frame.contentWindow&&event.origin===location.origin&&event.data?.type==='roadview-ready')send();});
 const open=point=>{
  const {latitude,longitude}=point;roadviewUrl(latitude,longitude);
  selected=point;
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
 return {open,close};
}
