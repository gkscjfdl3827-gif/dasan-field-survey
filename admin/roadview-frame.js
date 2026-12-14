import {validPosition,roadviewUrl} from './roadview-links.js';
const status=document.querySelector('#status'),external=document.querySelector('#external');
let viewer,client,revision=0,position;
function choose(latitude,longitude){
 if(!validPosition(latitude,longitude))return;
 position={latitude,longitude};external.href=roadviewUrl(latitude,longitude);if(!client)return;
 const version=++revision,at=new kakao.maps.LatLng(latitude,longitude);status.hidden=false;status.textContent='선택 위치 주변의 촬영 영상을 찾는 중…';
 client.getNearestPanoId(at,100,panoId=>{if(version!==revision)return;if(!panoId){document.querySelector('#view').hidden=true;status.textContent='선택 위치 100m 이내에 로드뷰 촬영 영상이 없습니다. 지도에서 인근 도로를 선택하거나 카카오맵 새 창에서 확인하세요.';return;}document.querySelector('#view').hidden=false;viewer.relayout();viewer.setPanoId(panoId,at);status.textContent='선택 위치 인근의 로드뷰입니다. 촬영 위치와 조사 위치는 다를 수 있습니다.';});
}
window.addEventListener('message',event=>{if(event.source!==parent||event.origin!==location.origin||event.data?.type!=='roadview-position')return;choose(event.data.latitude,event.data.longitude);});
const query=new URLSearchParams(location.search);choose(Number(query.get('lat')),Number(query.get('lng')));
parent.postMessage({type:'roadview-ready'},location.origin);
try{
 const response=await fetch('/api/roadview-config',{cache:'no-store'});if(!response.ok)throw Error();const {javascriptKey}=await response.json();
 if(!javascriptKey){status.textContent='카카오 JavaScript 키 연결이 필요합니다. 아래 새 창 링크로 로드뷰를 확인할 수 있습니다.';}else{
  await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://dapi.kakao.com/v2/maps/sdk.js?autoload=false&appkey='+encodeURIComponent(javascriptKey);script.onload=resolve;script.onerror=reject;document.head.append(script);});
  if(!window.kakao?.maps?.load)throw Error();await new Promise(resolve=>kakao.maps.load(resolve));
  viewer=new kakao.maps.Roadview(document.querySelector('#view'));client=new kakao.maps.RoadviewClient();if(position)choose(position.latitude,position.longitude);
 }
}catch{status.textContent='로드뷰를 불러오지 못했습니다. 카카오 JavaScript 키·지도 사용 설정·허용 도메인·인터넷 연결을 확인하세요. 아래 새 창 링크도 이용할 수 있습니다.';}
