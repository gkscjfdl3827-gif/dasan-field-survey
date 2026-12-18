import {layerNearSurvey,farFromSurvey} from './report-extent.js';
import {displayName} from './display-name.js';
class PointMap{
 registered=[];pending=[];layers=[];frame=null;ready=false;config=null;enabledLayers=new Set();knownLayerIds=new Set();initializing=null;showAll=false;analysis={};mode='browse';onRoadview=null;onPick=null;onViewpointSelect=null;viewpoint=false;viewpointDraft=null;
 setRegistered(points){this.registered=points;this.draw(true);}
 setPending(points,fit=false){this.pending=points;this.draw(fit);}
 setLayers(layers){this.layers=layers;for(const l of layers)if(!this.knownLayerIds.has(l.id)&&layerNearSurvey(l,this.registered.filter(p=>!p.ecology)))this.enabledLayers.add(l.id);this.knownLayerIds=new Set(layers.map(l=>l.id));this.enabledLayers=new Set([...this.enabledLayers].filter(id=>this.knownLayerIds.has(id)));this.draw(true);}
 setLayerVisible(id,visible){if(visible)this.enabledLayers.add(id);else this.enabledLayers.delete(id);this.draw(true);}
 setAnalysis(value){this.analysis=value;this.draw(false);}
 setViewpointDraft(value){this.viewpointDraft=value;this.draw(false);}
 setMode(mode){this.mode=mode;this.draw(false);}
 setExtent(all){this.showAll=all;this.draw(true);}
 async initialize(){if(this.frame)return;if(this.initializing)return this.initializing;this.initializing=this.createFrame();try{await this.initializing;}finally{this.initializing=null;}}
 async createFrame(){this.config=await(await fetch('/api/map-config')).json();const f=document.createElement('iframe');f.title='브이월드 측정지점 지도';f.src='/map-frame';f.style='width:100%;height:100%;border:0';this.frame=f;window.addEventListener('message',e=>{if(e.source!==f.contentWindow||e.origin!==location.origin)return;if(e.data?.type==='ready'){this.ready=true;this.draw(true);}if(e.data?.type==='pick'){this.onPick?.(e.data);return;}if(e.data?.type==='roadview'){this.onRoadview?.(e.data);return;}if(e.data?.type==='select'){if(this.viewpoint){const selected=this.registered.find(x=>x.id===e.data.id);if(selected)this.onViewpointSelect?.(selected);return;}const p=this.pending.find((x,i)=>(x.id??'pending-'+i)===e.data.id);p?.onSelect?.();if(this.mode==='roadview'){const registered=this.registered.find(x=>x.id===e.data.id);if(registered)this.onRoadview?.(registered);}}});document.querySelector('#pointMap').replaceChildren(f);}
 async draw(fit=false){await this.initialize();if(!this.ready)return;this.frame.contentWindow.postMessage({type:'survey',data:{key:this.config.mapKey,points:this.hidePins?[]:[...this.registered,...(this.viewpoint?(this.viewpointDraft?[this.viewpointDraft]:[]):this.quiet?[]:this.pending).map((p,i)=>({...Object.fromEntries(Object.entries(p).filter(([k,v])=>typeof v!=='function')),id:p.id??'pending-'+i,pending:true}))],layers:this.layers.filter(l=>this.enabledLayers.has(l.id)),fit,analysis:this.analysis,arrows:this.hidePins?[]:this.arrows,interaction:this.mode,follow:false,fitPoints:this.showAll||this.quiet||this.viewpoint?undefined:([...this.registered.filter(p=>!p.ecology),...this.pending].filter(p=>Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)).map(p=>[p.latitude,p.longitude]))}},location.origin);const status=document.querySelector('#pointMapStatus');if(status)status.textContent=this.viewpoint?'등록 조망점 '+this.registered.length+'개':this.quiet?'등록 정온시설 '+this.registered.length+'개':`측정지점 ${this.registered.filter(p=>!p.ecology).length}개 · 동식물상 ${this.registered.filter(p=>p.ecology).length}개 · 엑셀 확인 ${this.pending.length}개`;}
 async focus(p){await this.initialize();this.frame.contentWindow.postMessage({type:'focus',at:[p.latitude,p.longitude]},location.origin);}
}
export const pointMap=new PointMap();

export async function captureLocationMap(data){
 const config=await(await fetch('/api/map-config')).json();
 return new Promise(resolve=>{
  const dialog=document.createElement('dialog');dialog.style='width:min(1000px,95vw);max-width:95vw;padding:16px';
  const title=document.createElement('h2');title.textContent='점검위치도 · A4 가로';
  const select=document.createElement('select');for(const [v,t]of [['Satellite','위성지도'],['Base','일반지도']]){const o=document.createElement('option');o.value=v;o.textContent=t;select.append(o);}
  const frame=document.createElement('iframe');frame.title='보고서 점검위치도';frame.src='/map-frame';frame.style='display:block;width:100%;aspect-ratio:297/210;border:1px solid #ccc';
  const save=document.createElement('button');save.textContent='이 위치도로 보고서 만들기';save.disabled=true;
  const cancel=document.createElement('button');cancel.textContent='취소';const status=document.createElement('p');status.textContent='지도를 불러오는 중…';
  const period=data.photos.filter(p=>p.kind==='ecology'&&p.latitude!=null&&p.longitude!=null).sort((a,b)=>String(a.uploaded_at??'').localeCompare(String(b.uploaded_at??'')));
  const points=[...data.points,...period.map((p,i)=>({id:p.id,name:`E-${i+1}`,latitude:p.latitude,longitude:p.longitude,ecology:true}))];
  const distant=points.filter(p=>p.ecology&&farFromSurvey(p,data.points));const includeDistant=document.createElement('input');includeDistant.type='checkbox';includeDistant.checked=true;includeDistant.id='includeDistantLocations';const distantChoice=document.createElement('label');distantChoice.style='display:block;margin:12px 0';distantChoice.hidden=!distant.length;distantChoice.append(includeDistant,document.createTextNode(` 사업지구에서 25km 이상 떨어진 동식물상 촬영 위치 ${distant.length}개 포함`));const warning=document.createElement('p');warning.hidden=!distant.length;warning.textContent='먼 촬영 위치까지 포함하면 위치도가 넓어집니다. 시험 촬영인지 확인하세요. 체크 해제는 이번 위치도에만 적용되며 원본 위치는 보존됩니다.';
  const enabled=new Set(data.layers.filter(l=>layerNearSurvey(l,points)).map(l=>l.id));const layerChoices=document.createElement('div');for(const l of data.layers){const label=document.createElement('label'),checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=enabled.has(l.id);checkbox.onchange=()=>{if(checkbox.checked)enabled.add(l.id);else enabled.delete(l.id);send();};label.style='display:block;padding:4px';label.append(checkbox,document.createTextNode(displayName(l.name)+(layerNearSurvey(l,points)?'':' · 조사지점에서 멀거나 큰 경계: 기본 제외')));layerChoices.append(label);}
  const send=()=>{save.disabled=true;frame.contentWindow.postMessage({type:'survey',data:{key:config.mapKey,points:points.filter(p=>includeDistant.checked||!distant.includes(p)),layers:data.layers.filter(l=>enabled.has(l.id)),fit:true,report:true,basemap:select.value}},location.origin);};includeDistant.onchange=send;
  const cleanup=()=>{window.removeEventListener('message',message);dialog.close();dialog.remove();};
  const message=e=>{if(e.source!==frame.contentWindow||e.origin!==location.origin)return;const d=e.data;if(d.type==='ready')send();if(d.type==='tiles'){save.disabled=!d.loaded;status.textContent=d.loaded?'사업지구 경계와 조사 위치가 모두 표시됐는지 확인하세요.':'지도 연결 확인 필요';}if(d.type==='error'&&d.message){status.textContent=d.message;save.disabled=true;}if(d.type==='capture-progress'){status.textContent=d.message;save.disabled=true;}if(d.type==='capture'){const value=d.data;cleanup();resolve(value);}if(d.type==='capture-error'){status.textContent=d.message;save.disabled=false;}};
  window.addEventListener('message',message);select.onchange=send;save.onclick=()=>{save.disabled=true;frame.contentWindow.postMessage({type:'capture'},location.origin);};cancel.onclick=()=>{cleanup();resolve(null);};dialog.oncancel=e=>{e.preventDefault();cancel.click();};
  dialog.append(title,select,layerChoices,distantChoice,warning,frame,status,save,cancel);document.body.append(dialog);dialog.showModal();
 });
}
