import {pointMap} from './point-map.js';
export function setupAddressImport({api,$,notice,load,guarded}){
 let pending=[],project='',busy=false;const cache=new Map();
 const hasLocation=p=>Number.isFinite(p.latitude)&&Number.isFinite(p.longitude);
 const ready=()=>pending.filter(p=>hasLocation(p)&&p.include!==false);
 const setProgress=s=>$('#importProgress').textContent=s;
 function controls(){
  $('#confirmImport').textContent=`지도에 표시된 ${ready().length}개 지점 등록`;
  $('#confirmImport').disabled=busy||!ready().length;
  $('#searchAddresses').hidden=!pending.some(p=>!hasLocation(p));
  $('#searchAddresses').disabled=busy;$('#cancelImport').disabled=busy;
  $('#excel').disabled=busy;$('#projects').disabled=busy;
 }
 async function configStatus(){const d=await api('/geocoding/config');$('#geocodingStatus').textContent=d.configured?'연결됨 · 엑셀 선택 시 자동 주소검색':'아직 연결 전 · 브이월드 인증키가 필요합니다.';return d.configured;}
 function draw(fit=false){pointMap.setPending(pending.map((p,i)=>({...p,onSelect:()=>document.querySelector(`#import-point-${i}`)?.scrollIntoView({behavior:'smooth',block:'center'})})),fit);}
 function render(fit=false){
  $('#importReview').hidden=!pending.length;$('#importRows').replaceChildren();
  pending.forEach((p,i)=>{
   const card=document.createElement('div');card.id=`import-point-${i}`;card.className='import-point'+(!hasLocation(p)?' unresolved':'');
   const title=document.createElement('strong');title.textContent=p.name;
   const input=document.createElement('input');input.value=p.address;input.disabled=busy;input.setAttribute('aria-label',`${p.name} 주소`);
   input.oninput=()=>{p.address=input.value;p.latitude=null;p.longitude=null;p.candidates=[];p.choice='';p.error='주소 변경됨 · 다시 검색을 누르세요.';info.textContent=p.error;choices.hidden=true;include.disabled=true;include.checked=false;controls();draw();};
   const search=document.createElement('button');search.type='button';search.textContent='다시 검색';search.disabled=busy;search.onclick=guarded(()=>searchOne(i));
   const choices=document.createElement('select');choices.disabled=busy;choices.setAttribute('aria-label',`${p.name} 검색 위치`);choices.hidden=!(p.candidates?.length>1);
   const empty=document.createElement('option');empty.value='';empty.textContent='위치가 여러 개입니다. 선택하세요.';choices.append(empty);
   (p.candidates??[]).forEach((c,n)=>{const o=document.createElement('option');o.value=String(n);o.textContent=c.label;choices.append(o);});choices.value=p.choice??'';
   choices.onchange=()=>{const c=choices.value===''?null:p.candidates[Number(choices.value)];p.choice=choices.value;p.latitude=c?.latitude??null;p.longitude=c?.longitude??null;p.include=true;p.error=c?'':'검색 위치를 선택하세요.';p.method=c?.method;render(true);};
   const info=document.createElement('p');info.className='muted';info.textContent=p.error||(hasLocation(p)?`${p.method||'엑셀 좌표'} · 지도에 표시됨`:'주소검색 대기');
   const show=document.createElement('button');show.type='button';show.textContent='지도에서 보기';show.disabled=!hasLocation(p);show.onclick=()=>{pointMap.focus(p);$('#pointMap').scrollIntoView({behavior:'smooth',block:'center'});};
   const label=document.createElement('label'),include=document.createElement('input');include.type='checkbox';include.checked=hasLocation(p)&&p.include!==false;include.disabled=busy||!hasLocation(p);include.onchange=()=>{p.include=include.checked;controls();};label.append(include,document.createTextNode(' 등록 대상'));
   card.append(title,input,info,choices,show,search,label);$('#importRows').append(card);
  });controls();draw(fit);
 }
 async function lookup(p){
  p.latitude=null;p.longitude=null;p.choice='';p.candidates=[];p.error='';
  try{const q=p.address.trim().replace(/\s+/g,' ');if(!cache.has(q)){const result=await api('/geocoding/search',{method:'POST',body:JSON.stringify({address:q})});cache.set(q,result.candidates);}
   p.candidates=cache.get(q);if(p.candidates.length===1){const c=p.candidates[0];p.choice='0';p.latitude=c.latitude;p.longitude=c.longitude;p.method=c.method;p.include=true;}
   else p.error=p.candidates.length?'위치가 여러 개입니다. 검색 위치를 선택하세요.':'검색 결과 없음 · 주소를 수정하고 다시 검색하세요.';
  }catch(e){p.error=e.message;}render(true);
 }
 function done(){const found=pending.filter(hasLocation).length;setProgress(`지도 표시 ${found}개 / 전체 ${pending.length}개${found<pending.length?` · 미확정 ${pending.length-found}개만 확인하세요.`:' · 지도를 확인하고 한 번에 등록하세요.'}`);}
 async function searchMissing(){
  if(busy)return;busy=true;render();try{
   const targets=pending.filter(p=>!hasLocation(p)&&!(p.candidates?.length>1));
   if(!targets.length)return;
   if(!await configStatus()){$('#geocodingSettings').open=true;throw Error('주소검색 연결을 먼저 설정하세요.');}
   if(targets.length>100)throw Error('주소검색은 엑셀 100개 행 이하로 나누어 선택하세요.');
   for(let i=0;i<targets.length;i++){setProgress(`자동 주소검색 ${i+1}/${targets.length} · 찾은 지점은 지도에 바로 표시됩니다.`);await lookup(targets[i]);}
  }finally{busy=false;render(true);done();}
 }
 async function searchOne(i){if(busy)return;busy=true;render();try{await lookup(pending[i]);}finally{busy=false;render(true);done();}}
 async function upload(){
  if(busy)return;const file=$('#excel').files[0];if(!file)return;project=$('#projects').value;if(!project)throw Error('사업을 선택하세요.');
  busy=true;controls();try{const form=new FormData();form.append('file',file);const data=await api(`/projects/${project}/import-preview`,{method:'POST',body:form});pending=data.points;cache.clear();$('#importFileName').textContent=file.name;setProgress('엑셀을 읽었습니다. 위치를 자동 검색합니다.');render(true);}finally{busy=false;controls();}
  await searchMissing();
 }
 $('#importForm').onsubmit=e=>e.preventDefault();$('#excel').onchange=guarded(upload);
 $('#geocodingSettings').addEventListener('toggle',()=>{if($('#geocodingSettings').open)configStatus().catch(e=>notice(e.message));});
 $('#geocodingForm').onsubmit=guarded(async e=>{e.preventDefault();await api('/geocoding/config',{method:'POST',body:JSON.stringify({key:$('#geocodingKey').value.trim()})});$('#geocodingKey').value='';await configStatus();notice('주소검색 연결 완료');await searchMissing();});
 $('#searchAddresses').onclick=guarded(searchMissing);
 $('#confirmImport').onclick=guarded(async()=>{
  if(project!==$('#projects').value)throw Error('엑셀을 불러온 사업을 선택하세요.');const chosen=ready();busy=true;render();
  try{await api(`/projects/${project}/import-confirm`,{method:'POST',body:JSON.stringify({points:chosen.map(p=>({...p,confirmed:true}))})});pending=pending.filter(p=>!chosen.includes(p));await load();notice(`${chosen.length}개 지점 등록 완료${pending.length?` · 미확정 ${pending.length}개 남음`:''}`);}finally{busy=false;render(true);done();}
 });
 $('#cancelImport').onclick=()=>{pending=[];$('#excel').value='';$('#importFileName').textContent='';render();};
 $('#projects').addEventListener('change',()=>{if(!busy){pending=[];project='';render();}});
}
