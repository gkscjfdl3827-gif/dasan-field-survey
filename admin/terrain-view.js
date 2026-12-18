import {buildModel,cameraBasis,groundPoint,pickGround,insideBuffer} from './terrain-model.js';
const $=s=>document.querySelector(s);
const ATTR='표고: Mapzen / AWS Terrain Tiles (NASA SRTM·NOAA ETOPO1 등) | 건물: 브이월드 GIS건물통합정보';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
class TerrainRenderer{
 constructor(canvas,overlay){
  this.canvas=canvas;this.overlay=overlay;const gl=canvas.getContext('webgl',{antialias:true,preserveDrawingBuffer:true,alpha:false});if(!gl)throw Error('이 브라우저에서 WebGL을 사용할 수 없습니다. 그래픽 가속을 확인하세요.');
  this.gl=gl;const shader=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error('3D 셰이더 생성 실패: '+gl.getShaderInfoLog(s));return s;};
  const vertex=shader(gl.VERTEX_SHADER,`attribute vec3 aPosition;attribute vec3 aColor;uniform vec3 uRight,uUp,uEye;uniform vec2 uScale,uShift;uniform float uDepth,uCenter,uPerspective;uniform vec3 uCamera,uForward;varying vec3 vColor;void main(){vec3 p=aPosition-vec3(0.,0.,uCenter);if(uPerspective>0.5){vec3 q=aPosition-uCamera;float z=dot(q,uForward);float a=(uDepth+0.3)/(uDepth-0.3);float b=2.*uDepth*0.3/(uDepth-0.3);gl_Position=vec4(dot(q,uRight)*uScale.x,dot(q,uUp)*uScale.y,a*z-b,z);}else{gl_Position=vec4(dot(p,uRight)*uScale.x+uShift.x,dot(p,uUp)*uScale.y+uShift.y,-dot(p,uEye)/uDepth,1.);}vColor=aColor;}`);
  const frag=shader(gl.FRAGMENT_SHADER,`precision mediump float;varying vec3 vColor;void main(){gl_FragColor=vec4(vColor,1.);}`);
  const program=gl.createProgram();gl.attachShader(program,vertex);gl.attachShader(program,frag);gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('3D 화면 초기화 실패');
  this.program=program;this.pos=gl.getAttribLocation(program,'aPosition');this.color=gl.getAttribLocation(program,'aColor');this.uniform=Object.fromEntries(['Right','Up','Eye','Scale','Shift','Depth','Center','Perspective','Camera','Forward'].map(n=>[n,gl.getUniformLocation(program,'u'+n)]));
  this.buffers=[gl.createBuffer(),gl.createBuffer()];gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.clearColor(.93,.95,.95,1);
  this.reset();
 }
 reset(){this.mode='orbit';this.ground=null;this.yaw=.65;this.pitch=.65;this.zoom=1.25;this.shift=[0,0];this.draw();}
 setGround(point){if(!this.scene)return;const p=groundPoint(this.scene.terrain,point.longitude,point.latitude,this.options.vertical);if(!p)return;this.mode='ground';this.ground=point;this.groundYaw=Math.atan2(-p.position[0],-p.position[1]);const t=this.scene.terrain,dist=Math.hypot(p.position[0],p.position[1]),midHeight=(t.heights[Math.floor(t.rows/2)*t.cols+Math.floor(t.cols/2)]-t.min)*this.options.vertical+this.options.projectHeight/2;this.groundPitch=dist>1?clamp(Math.atan2(midHeight-p.position[2]-this.options.eyeHeight,dist),-.7,.7):0;this.groundZoom=1;this.draw();}
 setModel(model,scene,options){
  this.model=model;this.scene=scene;this.options=options;const gl=this.gl;[model.triangles,model.lines].forEach((arr,i)=>{gl.bindBuffer(gl.ARRAY_BUFFER,this.buffers[i]);gl.bufferData(gl.ARRAY_BUFFER,arr,gl.STATIC_DRAW);});
  this.draw();
 }
 draw(){
  if(!this.model||!this.canvas.clientWidth||this.gl.isContextLost())return;
  const c=this.canvas,dpr=Math.min(2,window.devicePixelRatio||1),w=Math.max(1,Math.round(c.clientWidth*dpr)),h=Math.max(1,Math.round(c.clientHeight*dpr));
  if(c.width!==w||c.height!==h){c.width=w;c.height=h;this.overlay.width=w;this.overlay.height=h;}
  const t=this.scene.terrain,vertical=this.options.vertical,maxBuilding=this.scene.buildings.reduce((m,b)=>Math.max(m,b.height_m),0),top=(t.max-t.min)*vertical+Math.max(maxBuilding,this.options.projectHeight,0),center=(top+this.model.bottom)/2;
  const radius=Math.max(1,Math.hypot(t.width/2,t.height/2,(top-this.model.bottom)/2)),s=.86*this.zoom/radius*Math.min(1,w/h),gl=this.gl;
  let scale=[s*h/w,s],basis=cameraBasis(this.yaw,this.pitch),ground=null,forward=[0,0,-1],camera=[0,0,0];
  if(this.mode==='ground'&&this.ground){ground=groundPoint(t,this.ground.longitude,this.ground.latitude,vertical);if(ground){
   camera=[...ground.position];camera[2]+=this.options.eyeHeight;const a=this.groundYaw,p=this.groundPitch;forward=[Math.sin(a)*Math.cos(p),Math.cos(a)*Math.cos(p),Math.sin(p)];
   basis={right:[Math.cos(a),-Math.sin(a),0],up:[-Math.sin(a)*Math.sin(p),-Math.cos(a)*Math.sin(p),Math.cos(p)],eye:forward.map(v=>-v)};
   const f=1.73*this.groundZoom;scale=[f*h/w,f];
  }}
  this.projection={...basis,scale,center,w,h,radius,ground:!!ground,camera,forward};gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(this.program);
  for(const [n,v]of [['Right',basis.right],['Up',basis.up],['Eye',basis.eye]])gl.uniform3fv(this.uniform[n],v);
  gl.uniform2fv(this.uniform.Scale,scale);gl.uniform2fv(this.uniform.Shift,this.shift);gl.uniform1f(this.uniform.Depth,radius*3);gl.uniform1f(this.uniform.Center,center);gl.uniform1f(this.uniform.Perspective,ground?1:0);gl.uniform3fv(this.uniform.Camera,camera);gl.uniform3fv(this.uniform.Forward,forward);
  [this.model.triangles,this.model.lines].forEach((arr,i)=>{gl.bindBuffer(gl.ARRAY_BUFFER,this.buffers[i]);gl.enableVertexAttribArray(this.pos);gl.enableVertexAttribArray(this.color);gl.vertexAttribPointer(this.pos,3,gl.FLOAT,false,24,0);gl.vertexAttribPointer(this.color,3,gl.FLOAT,false,24,12);gl.drawArrays(i?gl.LINES:gl.TRIANGLES,0,arr.length/6);});
  const ctx=this.overlay.getContext('2d');ctx.clearRect(0,0,w,h);this.labelPositions=[];
  // Registered locations have readable labels; candidate names are available on click, not cluttering the scene.
  ctx.font=(12*dpr)+'px sans-serif';ctx.textBaseline='middle';const placed=[];
  for(const label of this.model.labels){const p=this.screen(label.position);if(!p||p[0]<0||p[0]>w||p[1]<0||p[1]>h)continue;this.labelPositions.push({...label,screen:p});if(!label.registered)continue;
   ctx.beginPath();ctx.arc(...p,4*dpr,0,Math.PI*2);ctx.fillStyle=label.draft?'#e43e2b':'#334b85';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=1.5*dpr;ctx.stroke();
   const name=String(label.name??''),size=ctx.measureText(name).width+12*dpr,box=[p[0]+6*dpr,p[1]-10*dpr,size,20*dpr];if(box[0]+box[2]>w||placed.some(b=>b[0]<box[0]+box[2]&&box[0]<b[0]+b[2]&&b[1]<box[1]+box[3]&&box[1]<b[1]+b[3]))continue;
   placed.push(box);ctx.fillStyle='rgba(255,255,255,.92)';ctx.fillRect(...box);ctx.fillStyle='#243d72';ctx.fillText(name,box[0]+6*dpr,p[1]);
  }
  // North indicator follows camera yaw.
  const x=w-46*dpr,y=48*dpr,north=[0,1,0],v=[dot(north,basis.right),-dot(north,basis.up)],length=Math.hypot(...v)||1,dx=v[0]/length*19*dpr,dy=v[1]/length*19*dpr;
  ctx.beginPath();ctx.arc(x,y,28*dpr,0,Math.PI*2);ctx.fillStyle='rgba(255,255,255,.90)';ctx.fill();ctx.strokeStyle='#52656a';ctx.stroke();ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+dx,y+dy);ctx.lineWidth=2*dpr;ctx.stroke();ctx.fillStyle='#183c44';ctx.textAlign='center';ctx.fillText('N',x+dx*1.16,y+dy*1.16);ctx.textAlign='start';
 }
 screen(point){const {right,up,scale,center,w,h,ground,camera,forward}=this.projection;if(ground){const q=point.map((v,i)=>v-camera[i]),z=dot(q,forward);if(z<=.3)return null;return [(1+dot(q,right)*scale[0]/z)*w/2,(1-dot(q,up)*scale[1]/z)*h/2];}const p=[point[0],point[1],point[2]-center];return [(1+dot(p,right)*scale[0]+this.shift[0])*w/2,(1-dot(p,up)*scale[1]-this.shift[1])*h/2];}
 groundPick(x,y){if(!this.projection||this.projection.ground)return null;const {right,up,eye,scale,center,radius}=this.projection,r=this.canvas.getBoundingClientRect(),nx=2*(x-r.left)/r.width-1,ny=1-2*(y-r.top)/r.height;
  const a=(nx-this.shift[0])/scale[0],b=(ny-this.shift[1])/scale[1],origin=right.map((v,i)=>v*a+up[i]*b+eye[i]*radius*3+(i===2?center:0));
  return pickGround(this.scene.terrain,origin,eye.map(v=>-v),this.options.vertical);
 }
 pick(x,y){const c=this.canvas,r=c.getBoundingClientRect(),p=[(x-r.left)*c.width/r.width,(y-r.top)*c.height/r.height];let best=null,d=18*Math.min(2,window.devicePixelRatio||1);for(const label of this.labelPositions??[]){const n=Math.hypot(p[0]-label.screen[0],p[1]-label.screen[1]);if(n<d){best=label;d=n;}}return best;}
 save(name){this.draw();const c=document.createElement('canvas'),src=this.canvas,dpr=Math.min(2,window.devicePixelRatio||1);c.width=src.width;c.height=src.height+60*dpr;const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(src,0,0);ctx.drawImage(this.overlay,0,0);ctx.fillStyle='#263c42';ctx.font=(12*dpr)+'px sans-serif';ctx.fillText(name+' · '+(this.mode==='ground'?'조망 시점':'3D 전체')+' · DEM 지형 '+this.options.vertical+'배 · 사업지구 높이 '+this.options.projectHeight+'m',12*dpr,src.height+18*dpr,c.width-24*dpr);ctx.font=(10*dpr)+'px sans-serif';ctx.fillText(ATTR,12*dpr,src.height+35*dpr,c.width-24*dpr);ctx.fillText('추정 높이 포함 · 실제 로드뷰 사진, 설계고 및 가시권 분석이 아님',12*dpr,src.height+49*dpr,c.width-24*dpr);c.toBlob(blob=>{if(!blob)return;const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download='사업지구_3D.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);},'image/png');}
}
export function setupTerrain({api,getCurrent,getBoundary,pointMap,load,notice}){
 const panel=$('#terrainPanel'),canvas=$('#terrainCanvas'),overlay=$('#terrainOverlay'),button=$('#terrainOpen'),status=$('#terrainStatus'),detail=$('#terrainDetail'),save=$('#terrainSave'),groundButton=$('#terrainGround'),savePoint=$('#viewpointSave'),feedback=$('#viewpointFeedback'),name=$('#viewpointName'),coords=$('#viewpointCoords');
 let renderer,scene,serial=0,drag=null,active=false,key='',buffer=null,draft=null,selection=null,wantGround=false,busy=false,framePending=false;
 const existing=()=>getCurrent()?.points??[];
 const nextName=()=>{const names=new Set((getCurrent()?.allPoints??[]).map(p=>p.name));let n=1;while(names.has('VP-'+n))n++;return 'VP-'+n;};
 const controls=()=>{save.disabled=!scene;savePoint.disabled=!draft||!name.value.trim()||busy;groundButton.disabled=!scene||!selection;button.disabled=!active||!getBoundary()||busy;};
 const options=()=>({vertical:Number($('#terrainVertical').value),projectHeight:clamp(Number($('#terrainHeight').value)||0,0,500),eyeHeight:clamp(Number($('#terrainEyeHeight').value)||1.6,.5,30),showAll:$('#terrainAll').checked,showProject:$('#terrainProject').checked,showBuffer:$('#terrainBuffer').checked,showBuildings:$('#terrainBuildings').checked,showRegistered:$('#terrainRegistered').checked,registered:existing(),draft,features:scene?.features??[]});
 function refresh(){
  if(!scene||!active||panel.hidden)return;
  const opt=options(),model=buildModel(scene,opt);renderer.setModel(model,scene,opt);
  const t=scene.terrain,s=model.stats;status.textContent='표고 '+t.min.toFixed(1)+' ~ '+t.max.toFixed(1)+'m · 격자 '+t.spacing_m+'m · 건물 '+s.shown+'개 (추정 '+s.estimated+'개) · 사업지구 면 '+scene.areas.length+'개'+(scene.complete?'':' · 건물 조회 미완료')+(scene.limited?' · 복잡도 제한 '+scene.limited+'개 제외':'')+(scene.skipped||s.outside?' · 미표시 '+(scene.skipped+s.outside)+'개':'')+(scene.areaSkipped?' · 일부 면 변환 실패':'')+(scene.openBoundary?' · 열린 선은 면 변환하지 않음':'')+(scene.building_warning?' · '+scene.building_warning:'');
  controls();
 }
 function clearModel(){scene=null;if(renderer){renderer.model=null;const gl=renderer.gl;if(!gl.isContextLost())gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);overlay.getContext('2d').clearRect(0,0,overlay.width,overlay.height);}}
 function clearSelection(){draft=null;selection=null;wantGround=false;coords.value='';name.value='';pointMap.setViewpointDraft(null);detail.textContent='';feedback.textContent='2D 또는 3D 지도에서 조망 후보를 선택하세요.';controls();}
 function redraw(){if(framePending)return;framePending=true;requestAnimationFrame(()=>{framePending=false;if(scene&&active)renderer.draw();});}
 function showGround(){
  if(!selection)return;
  wantGround=true;if(!scene)return;
  // A ground-eye comparison is always made at actual vertical scale, not exaggerated relief.
  if(Number($('#terrainVertical').value)!==1){$('#terrainVertical').value='1';$('#terrainVerticalValue').textContent='1×';refresh();}
  renderer.setGround(selection);
  detail.textContent=(selection.name||'선택 조망점')+' · 눈높이 '+options().eyeHeight+'m · 사업지구 중앙 방향의 3D 개념 시점. 드래그로 방향을 둘러보세요.';
 }
 async function generate(force=false){
  const project=getCurrent()?.project,layer=getBoundary();if(!active||!project||!layer)return;
  if(scene&&!force){refresh();return;}
  const version=++serial;busy=true;controls();clearModel();status.textContent='1km 범위의 표고와 건물정보를 불러오는 중…';button.textContent='3D 생성 중';
  try{
   const value=await api('/projects/'+encodeURIComponent(project.id)+'/viewpoint-scene?layer_id='+encodeURIComponent(layer));
   if(version!==serial||!active||key!==project.id+':'+layer)return;
   if(!renderer||renderer.gl.isContextLost())renderer=new TerrainRenderer(canvas,overlay);
   scene=value;buffer=value.buffer;pointMap.setAnalysis({scope:project.id,buffer});renderer.reset();refresh();if(wantGround)showGround();button.textContent='3D 다시 생성';
  }catch(e){if(version===serial){status.textContent=e.message;notice(e.message);button.textContent='3D 다시 시도';}}
  finally{if(version===serial){busy=false;controls();}}
 }
 async function activate(){
  active=true;panel.hidden=false;const project=getCurrent()?.project,layer=getBoundary();const next=project?.id+':'+layer;
  if(next!==key){key=next;++serial;busy=false;buffer=null;clearModel();clearSelection();$('#terrainHeight').value='0';$('#terrainVertical').value='1.5';$('#terrainVerticalValue').textContent='1.5×';button.textContent='3D 모델 생성';status.textContent='공통 경계를 선택하세요.';}
  controls();if(!project||!layer)return;
  if(scene){pointMap.setAnalysis({scope:project.id,buffer:scene.buffer});refresh();return;}
  if(busy)return;
  const version=serial,requestKey=key;busy=true;controls();
  try{
   const v=await api('/projects/'+encodeURIComponent(project.id)+'/viewpoint-boundary?layer_id='+encodeURIComponent(layer));
   if(version!==serial||!active||key!==requestKey)return;
   buffer=v.buffer;pointMap.setAnalysis({scope:project.id,buffer});pointMap.draw(true);
  }catch(e){if(version===serial){feedback.textContent=e.message;notice(e.message);}}
  finally{if(version===serial){busy=false;controls();}}
  if(version===serial&&active&&key===requestKey&&buffer)void generate();
 }
 function deactivate(){active=false;++serial;busy=false;panel.hidden=true;clearSelection();renderer?.reset();}
 function select(p,fromMap=false,registered=false){
  if(!active)return;
  const latitude=Number(p.latitude),longitude=Number(p.longitude);
  if(!buffer||!insideBuffer(buffer,longitude,latitude)){feedback.textContent=buffer?'사업지구 외곽 1km 버퍼 안에서 선택하세요.':'사업지구 버퍼를 불러온 후 선택하세요.';return;}
  const point={latitude,longitude,category:'조망점',name:registered?p.name:nextName(),id:registered?p.id:'viewpoint-draft'};
  draft=registered?null:point;selection=point;name.value=point.name;coords.value=latitude.toFixed(6)+', '+longitude.toFixed(6);
  pointMap.setViewpointDraft(draft);if(!fromMap)pointMap.focus(point);
  feedback.textContent=registered?'등록한 조망점입니다. 앱에서 이 지점을 열고 사진을 촬영할 수 있습니다.':'선택한 좌표를 두 지도에 표시했습니다. 이름을 확인한 뒤 등록하세요.';
  wantGround=fromMap||registered;refresh();if(wantGround)showGround();else detail.textContent='선택 위치를 2D에 표시했습니다. 조망 시점 버튼으로 눈높이에서 확인하세요.';
  controls();
 }
 button.onclick=()=>{if(active)void generate(true);};
 $('#terrainReset').onclick=()=>{wantGround=false;renderer?.reset();detail.textContent='전체 보기에서 지표면을 클릭해 조망점을 선택할 수 있습니다.';};
 groundButton.onclick=showGround;
 $('#terrainVertical').oninput=()=>{if(renderer?.mode==='ground'){renderer.reset();wantGround=false;}$('#terrainVerticalValue').textContent=$('#terrainVertical').value+'×';refresh();};
 for(const id of ['terrainProject','terrainBuffer','terrainBuildings','terrainAll','terrainRegistered'])$('#'+id).onchange=refresh;
 for(const [id,min,max,fallback]of [['terrainHeight',0,500,0],['terrainEyeHeight',.5,30,1.6]])$('#'+id).onchange=()=>{$('#'+id).value=clamp(Number($('#'+id).value)||fallback,min,max);refresh();};
 name.oninput=()=>{controls();if(draft)draft.name=name.value.trim()||'선택 조망점';};
 name.onchange=()=>{if(draft){pointMap.setViewpointDraft(draft);refresh();}};
 $('#viewpointCancel').onclick=()=>{clearSelection();renderer?.reset();refresh();};
 save.onclick=()=>{if(scene)renderer.save((getCurrent()?.project.name||'사업지구')+(selection?' · '+selection.name:''));};
 savePoint.onclick=async()=>{
  if(!draft||!name.value.trim()||busy)return;
  const project=getCurrent()?.project,layer=getBoundary(),requestKey=key,p={...draft,name:name.value.trim()};
  busy=true;controls();try{
   const saved=await api('/projects/'+encodeURIComponent(project.id)+'/viewpoints',{method:'POST',body:JSON.stringify({layer_id:layer,name:p.name,latitude:p.latitude,longitude:p.longitude})});
   if(!active||key!==requestKey)return;
   draft=null;selection=saved;pointMap.setViewpointDraft(null);feedback.textContent='조망점 등록 완료 · 배정 직원의 앱에서 사진을 등록할 수 있습니다.';await load();
   if(active&&key===requestKey){select(saved,true,true);notice('조망점을 공통 지점 DB에 등록했습니다.');}
  }catch(e){if(active&&key===requestKey){feedback.textContent=e.message;notice(e.message);}}
  finally{if(active&&key===requestKey){busy=false;controls();}}
 };
 canvas.onpointerdown=e=>{if(!scene||e.button!==0)return;drag={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moved:false};canvas.setPointerCapture(e.pointerId);};
 canvas.onpointermove=e=>{if(!drag||!scene)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;if(Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)>4)drag.moved=true;if(!drag.moved)return;
  if(renderer.mode==='ground'){renderer.groundYaw-=dx*.006;renderer.groundPitch=clamp(renderer.groundPitch+dy*.006,-1.15,1.15);}
  else if(e.shiftKey){renderer.shift[0]+=2*dx/canvas.clientWidth;renderer.shift[1]-=2*dy/canvas.clientHeight;}else{renderer.yaw-=dx*.008;renderer.pitch=clamp(renderer.pitch+dy*.008,.13,Math.PI/2-.015);}redraw();
 };
 canvas.onpointerup=e=>{if(drag&&!drag.moved&&scene){if(renderer.mode==='ground')detail.textContent='다른 조망점을 선정하려면 2D 지도 또는 전체 보기로 이동하세요.';else{const p=renderer.groundPick(e.clientX,e.clientY);if(p)select(p);else detail.textContent='3D 지형 표면을 클릭하세요.';}}drag=null;};canvas.onpointercancel=()=>{drag=null;};
 canvas.addEventListener('wheel',e=>{if(!scene)return;e.preventDefault();if(renderer.mode==='ground')renderer.groundZoom=clamp(renderer.groundZoom*Math.exp(-e.deltaY*.001),.6,3);else renderer.zoom=clamp(renderer.zoom*Math.exp(-e.deltaY*.0015),.45,12);redraw();},{passive:false});
 canvas.onkeydown=e=>{if(!scene)return;const g=renderer.mode==='ground';switch(e.key){case 'ArrowLeft':if(g)renderer.groundYaw+=.12;else renderer.yaw+=.12;break;case 'ArrowRight':if(g)renderer.groundYaw-=.12;else renderer.yaw-=.12;break;case 'ArrowUp':if(g)renderer.groundPitch=clamp(renderer.groundPitch+.1,-1.15,1.15);else renderer.pitch=clamp(renderer.pitch+.1,.13,1.55);break;case 'ArrowDown':if(g)renderer.groundPitch=clamp(renderer.groundPitch-.1,-1.15,1.15);else renderer.pitch=clamp(renderer.pitch-.1,.13,1.55);break;case '+':case '=':if(g)renderer.groundZoom=clamp(renderer.groundZoom*1.15,.6,3);else renderer.zoom=clamp(renderer.zoom*1.15,.45,12);break;case '-':if(g)renderer.groundZoom=clamp(renderer.groundZoom/1.15,.6,3);else renderer.zoom=clamp(renderer.zoom/1.15,.45,12);break;default:return;}e.preventDefault();redraw();};
 new ResizeObserver(()=>{if(scene&&active)redraw();}).observe(canvas);
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();status.textContent='그래픽 컨텍스트가 손실되었습니다. 3D 모델을 다시 생성하세요.';clearModel();controls();});
 return {activate,deactivate,selectMap:p=>select(p,true),selectExisting:p=>select(p,true,true),refresh};
}
