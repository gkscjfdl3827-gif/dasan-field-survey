import {buildModel,cameraBasis} from './terrain-model.js';
const $=s=>document.querySelector(s);
const ATTR='표고: Mapzen / AWS Terrain Tiles (NASA SRTM·NOAA ETOPO1 등) | 건물: 브이월드 GIS건물통합정보';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
class TerrainRenderer{
 constructor(canvas,overlay){
  this.canvas=canvas;this.overlay=overlay;const gl=canvas.getContext('webgl',{antialias:true,preserveDrawingBuffer:true,alpha:false});if(!gl)throw Error('이 브라우저에서 WebGL을 사용할 수 없습니다. 그래픽 가속을 확인하세요.');
  this.gl=gl;const shader=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error('3D 셰이더 생성 실패: '+gl.getShaderInfoLog(s));return s;};
  const vertex=shader(gl.VERTEX_SHADER,`attribute vec3 aPosition;attribute vec3 aColor;uniform vec3 uRight,uUp,uEye;uniform vec2 uScale,uShift;uniform float uDepth,uCenter;varying vec3 vColor;void main(){vec3 p=aPosition-vec3(0.,0.,uCenter);gl_Position=vec4(dot(p,uRight)*uScale.x+uShift.x,dot(p,uUp)*uScale.y+uShift.y,-dot(p,uEye)/uDepth,1.);vColor=aColor;}`);
  const frag=shader(gl.FRAGMENT_SHADER,`precision mediump float;varying vec3 vColor;void main(){gl_FragColor=vec4(vColor,1.);}`);
  const program=gl.createProgram();gl.attachShader(program,vertex);gl.attachShader(program,frag);gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('3D 화면 초기화 실패');
  this.program=program;this.pos=gl.getAttribLocation(program,'aPosition');this.color=gl.getAttribLocation(program,'aColor');this.uniform=Object.fromEntries(['Right','Up','Eye','Scale','Shift','Depth','Center'].map(n=>[n,gl.getUniformLocation(program,'u'+n)]));
  this.buffers=[gl.createBuffer(),gl.createBuffer()];gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.clearColor(.93,.95,.95,1);
  this.reset();
 }
 reset(){this.yaw=.65;this.pitch=.65;this.zoom=1;this.shift=[0,0];this.draw();}
 setModel(model,scene,options){
  this.model=model;this.scene=scene;this.options=options;const gl=this.gl;[model.triangles,model.lines].forEach((arr,i)=>{gl.bindBuffer(gl.ARRAY_BUFFER,this.buffers[i]);gl.bufferData(gl.ARRAY_BUFFER,arr,gl.STATIC_DRAW);});
  this.draw();
 }
 draw(){
  if(!this.model||!this.canvas.clientWidth||this.gl.isContextLost())return;
  const c=this.canvas,dpr=Math.min(2,window.devicePixelRatio||1),w=Math.max(1,Math.round(c.clientWidth*dpr)),h=Math.max(1,Math.round(c.clientHeight*dpr));
  if(c.width!==w||c.height!==h){c.width=w;c.height=h;this.overlay.width=w;this.overlay.height=h;}
  const t=this.scene.terrain,vertical=this.options.vertical,maxBuilding=this.scene.buildings.reduce((m,b)=>Math.max(m,b.height_m),0),top=(t.max-t.min)*vertical+Math.max(maxBuilding,this.options.projectHeight,0),center=(top+this.model.bottom)/2;
  const radius=Math.max(1,Math.hypot(t.width/2,t.height/2,(top-this.model.bottom)/2)),s=.86*this.zoom/radius*Math.min(1,w/h),scale=[s*h/w,s],basis=cameraBasis(this.yaw,this.pitch),gl=this.gl;
  this.projection={...basis,scale,center,w,h};gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(this.program);
  for(const [n,v]of [['Right',basis.right],['Up',basis.up],['Eye',basis.eye]])gl.uniform3fv(this.uniform[n],v);
  gl.uniform2fv(this.uniform.Scale,scale);gl.uniform2fv(this.uniform.Shift,this.shift);gl.uniform1f(this.uniform.Depth,radius*3);gl.uniform1f(this.uniform.Center,center);
  [this.model.triangles,this.model.lines].forEach((arr,i)=>{gl.bindBuffer(gl.ARRAY_BUFFER,this.buffers[i]);gl.enableVertexAttribArray(this.pos);gl.enableVertexAttribArray(this.color);gl.vertexAttribPointer(this.pos,3,gl.FLOAT,false,24,0);gl.vertexAttribPointer(this.color,3,gl.FLOAT,false,24,12);gl.drawArrays(i?gl.LINES:gl.TRIANGLES,0,arr.length/6);});
  const ctx=this.overlay.getContext('2d');ctx.clearRect(0,0,w,h);this.labelPositions=[];
  // Registered locations have readable labels; candidate names are available on click, not cluttering the scene.
  ctx.font=(12*dpr)+'px sans-serif';ctx.textBaseline='middle';const placed=[];
  for(const label of this.model.labels){const p=this.screen(label.position);if(p[0]<0||p[0]>w||p[1]<0||p[1]>h)continue;this.labelPositions.push({...label,screen:p});if(!label.registered)continue;
   ctx.beginPath();ctx.arc(...p,4*dpr,0,Math.PI*2);ctx.fillStyle='#334b85';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=1.5*dpr;ctx.stroke();
   const name=String(label.name??''),size=ctx.measureText(name).width+12*dpr,box=[p[0]+6*dpr,p[1]-10*dpr,size,20*dpr];if(box[0]+box[2]>w||placed.some(b=>b[0]<box[0]+box[2]&&box[0]<b[0]+b[2]&&b[1]<box[1]+box[3]&&box[1]<b[1]+b[3]))continue;
   placed.push(box);ctx.fillStyle='rgba(255,255,255,.92)';ctx.fillRect(...box);ctx.fillStyle='#243d72';ctx.fillText(name,box[0]+6*dpr,p[1]);
  }
  // North indicator follows camera yaw.
  const x=w-46*dpr,y=48*dpr,north=[0,1,0],v=[dot(north,basis.right),-dot(north,basis.up)],length=Math.hypot(...v)||1,dx=v[0]/length*19*dpr,dy=v[1]/length*19*dpr;
  ctx.beginPath();ctx.arc(x,y,28*dpr,0,Math.PI*2);ctx.fillStyle='rgba(255,255,255,.90)';ctx.fill();ctx.strokeStyle='#52656a';ctx.stroke();ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+dx,y+dy);ctx.lineWidth=2*dpr;ctx.stroke();ctx.fillStyle='#183c44';ctx.textAlign='center';ctx.fillText('N',x+dx*1.16,y+dy*1.16);ctx.textAlign='start';
 }
 screen(point){const {right,up,scale,center,w,h}=this.projection,p=[point[0],point[1],point[2]-center];return [(1+dot(p,right)*scale[0]+this.shift[0])*w/2,(1-dot(p,up)*scale[1]-this.shift[1])*h/2];}
 pick(x,y){const c=this.canvas,r=c.getBoundingClientRect(),p=[(x-r.left)*c.width/r.width,(y-r.top)*c.height/r.height];let best=null,d=18*Math.min(2,window.devicePixelRatio||1);for(const label of this.labelPositions??[]){const n=Math.hypot(p[0]-label.screen[0],p[1]-label.screen[1]);if(n<d){best=label;d=n;}}return best;}
 save(name){this.draw();const c=document.createElement('canvas'),src=this.canvas,dpr=Math.min(2,window.devicePixelRatio||1);c.width=src.width;c.height=src.height+60*dpr;const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(src,0,0);ctx.drawImage(this.overlay,0,0);ctx.fillStyle='#263c42';ctx.font=(12*dpr)+'px sans-serif';ctx.fillText(name+' · DEM 3D 개념모형 · 지형 '+this.options.vertical+'배 · 사업지구 높이 '+this.options.projectHeight+'m',12*dpr,src.height+18*dpr,c.width-24*dpr);ctx.font=(10*dpr)+'px sans-serif';ctx.fillText(ATTR,12*dpr,src.height+35*dpr,c.width-24*dpr);ctx.fillText('추정 높이 포함 가능 · 실제 측량·계획고 또는 소음 예측 결과 아님',12*dpr,src.height+49*dpr,c.width-24*dpr);c.toBlob(blob=>{if(!blob)return;const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download='사업지구_3D.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);},'image/png');}
}
export function setupTerrain({api,getCurrent,getAnalysis,notice}){
 const panel=$('#terrainPanel'),canvas=$('#terrainCanvas'),overlay=$('#terrainOverlay'),button=$('#terrainOpen'),status=$('#terrainStatus'),detail=$('#terrainDetail'),save=$('#terrainSave');
 let renderer,scene,serial=0,drag=null,lastAnalysisId=null;
 const options=()=>({vertical:Number($('#terrainVertical').value),projectHeight:clamp(Number($('#terrainHeight').value)||0,0,500),showAll:$('#terrainAll').checked,showProject:$('#terrainProject').checked,showBuffer:$('#terrainBuffer').checked,showBuildings:$('#terrainBuildings').checked,showRegistered:$('#terrainRegistered').checked,registered:(getCurrent()?.allPoints??[]).filter(p=>p.category==='정온시설'||/^정온시설\s*·/.test(p.name)||p.is_extra&&/^R-\d+\b/.test(p.name)),features:getAnalysis()?.features??[]});
 function refresh(){
  if(!scene||panel.hidden)return;const opt=options(),model=buildModel(scene,opt);renderer.setModel(model,scene,opt);
  const t=scene.terrain,s=model.stats;status.textContent='표고 '+t.min.toFixed(1)+' ~ '+t.max.toFixed(1)+'m · 격자 '+t.spacing_m+'m · 건물 '+s.shown+'개 (추정 높이 '+s.estimated+'개) · 사업지구 면 '+scene.areas.length+'개'+(scene.complete?'':' · 건물 조회 미완료')+(scene.skipped||s.outside?' · 미표시 건물 '+(scene.skipped+s.outside)+'개':'')+(scene.areaSkipped?' · 일부 사업지구 면 변환 실패':'')+(scene.openBoundary?' · 열린 선은 임의로 폐합하지 않음':'');
 }
 function clear(){scene=null;if(renderer){renderer.model=null;const gl=renderer.gl;if(!gl.isContextLost())gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);overlay.getContext('2d').clearRect(0,0,overlay.width,overlay.height);}}
 function close(){++serial;clear();panel.hidden=true;save.disabled=true;detail.textContent='';button.disabled=!getAnalysis();}
 async function open(){
  const analysis=getAnalysis(),project=getCurrent()?.project;if(!analysis||!project)throw Error('정온시설 자동 추출을 먼저 실행하세요.');
  if(lastAnalysisId!==analysis.id){$('#terrainHeight').value=0;lastAnalysisId=analysis.id;}
  const version=++serial;panel.hidden=false;panel.scrollIntoView({behavior:'smooth',block:'start'});status.textContent='실제 DEM과 건물 형상을 불러오는 중…';detail.textContent='';save.disabled=true;button.disabled=true;clear();
  try{const value=await api('/projects/'+encodeURIComponent(project.id)+'/facilities/terrain?analysis_id='+encodeURIComponent(analysis.id));
   if(version!==serial||getAnalysis()?.id!==analysis.id||getCurrent()?.project.id!==project.id)return;
   if(!renderer||renderer.gl.isContextLost())renderer=new TerrainRenderer(canvas,overlay);scene=value;renderer.reset();refresh();save.disabled=false;
  }catch(e){if(version===serial){status.textContent=e.message;notice(e.message);}}
  finally{if(version===serial)button.disabled=false;}
 }
 button.onclick=()=>{open().catch(e=>notice(e.message));};$('#terrainClose').onclick=close;$('#terrainReset').onclick=()=>renderer?.reset();
 $('#terrainVertical').oninput=()=>{$('#terrainVerticalValue').textContent=$('#terrainVertical').value+'×';refresh();};
 for(const id of ['terrainAll','terrainProject','terrainBuffer','terrainBuildings','terrainRegistered'])$('#'+id).onchange=refresh;
 $('#terrainHeight').onchange=()=>{$('#terrainHeight').value=clamp(Number($('#terrainHeight').value)||0,0,500);refresh();};
 save.onclick=()=>{if(scene)renderer.save(getCurrent()?.project.name||'사업지구');};
 canvas.onpointerdown=e=>{if(!scene||e.button!==0)return;drag={x:e.clientX,y:e.clientY,moved:false};canvas.setPointerCapture(e.pointerId);};
 canvas.onpointermove=e=>{if(!drag||!scene)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;if(Math.abs(dx)+Math.abs(dy)>2)drag.moved=true;if(e.shiftKey){renderer.shift[0]+=2*dx/canvas.clientWidth;renderer.shift[1]-=2*dy/canvas.clientHeight;}else{renderer.yaw-=dx*.008;renderer.pitch=clamp(renderer.pitch+dy*.008,.13,Math.PI/2-.015);}renderer.draw();};
 canvas.onpointerup=e=>{if(drag&&!drag.moved&&scene){const p=renderer.pick(e.clientX,e.clientY);detail.textContent=p?(p.registered?p.name+' · 등록 정온시설':p.name+' · '+p.category+' · '+p.height+'m ('+p.source+')'+(Number.isFinite(p.distance)?' · 이격 '+p.distance+'m':'')):'인근 건물 중심을 선택하면 높이와 분류를 확인할 수 있습니다.';}drag=null;};canvas.onpointercancel=()=>{drag=null;};
 canvas.addEventListener('wheel',e=>{if(!scene)return;e.preventDefault();renderer.zoom=clamp(renderer.zoom*Math.exp(-e.deltaY*.0015),.45,12);renderer.draw();},{passive:false});
 canvas.onkeydown=e=>{if(!scene)return;switch(e.key){case 'ArrowLeft':renderer.yaw+=.12;break;case 'ArrowRight':renderer.yaw-=.12;break;case 'ArrowUp':renderer.pitch=clamp(renderer.pitch+.1,.13,1.55);break;case 'ArrowDown':renderer.pitch=clamp(renderer.pitch-.1,.13,1.55);break;case '+':case '=':renderer.zoom=clamp(renderer.zoom*1.15,.45,12);break;case '-':renderer.zoom=clamp(renderer.zoom/1.15,.45,12);break;default:return;}e.preventDefault();renderer.draw();};
 new ResizeObserver(()=>{if(scene&&!panel.hidden)renderer?.draw();}).observe(canvas);
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();status.textContent='그래픽 컨텍스트가 손실되었습니다. 3D 지도를 다시 여세요.';save.disabled=true;scene=null;});
 return {close,refresh,isOpen:()=>!panel.hidden};
}
