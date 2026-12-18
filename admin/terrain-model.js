// Scene coordinates: east, north, elevation (metres, local tangent scale).
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export function gridPosition(terrain,lon,lat){
 const x=(lon+180)/360,y=(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2,e=terrain.extent;
 return [(x-e.west)/(e.east-e.west),(y-e.north)/(e.south-e.north)];
}
export function sampleTerrain(t,u,v){
 const x=clamp(u,0,1)*(t.cols-1),y=clamp(v,0,1)*(t.rows-1),i=Math.min(t.cols-2,Math.floor(x)),j=Math.min(t.rows-2,Math.floor(y)),a=x-i,b=y-j;
 const h=(i,j)=>t.heights[j*t.cols+i];
 return (h(i,j)*(1-a)+h(i+1,j)*a)*(1-b)+(h(i,j+1)*(1-a)+h(i+1,j+1)*a)*b;
}
export function buildModel(scene,{vertical=1,projectHeight=0,showAll=false,showProject=true,showBuffer=false,showBuildings=true,registered=[],showRegistered=true,features=[],draft=null}={}){
 const t=scene.terrain,tri=[],lines=[],labels=[],stats={shown:0,estimated:0,outside:0},alt=(h)=>(h-t.min)*vertical;
 const grid=(u,v,h=sampleTerrain(t,u,v))=>[(u-.5)*t.width,(.5-v)*t.height,alt(h)];
 const position=(c,extra=0)=>{const [u,v]=gridPosition(t,c[0],c[1]),p=grid(u,v);p[2]+=extra;return p;};
 const add=(arr,p,color)=>arr.push(...p,...color);
 const scale=(c,s)=>c.map(v=>clamp(v*s,0,1));
 function triangle(a,b,c,color,shade=true){
  let light=1;if(shade){const u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
   const len=Math.hypot(...n)||1;if(n[2]<0)for(let i=0;i<3;i++)n[i]*=-1;
   light=.48+.52*Math.max(0,(n[0]*-.55+n[1]*.58+n[2]*.60)/len);
  }
  const col=scale(color,light);for(const p of [a,b,c])add(tri,p,col);
 }
 const segment=(a,b,col)=>{add(lines,a,col);add(lines,b,col);};
 const sideColor=[.36,.43,.39];
 const relief=(a,b,c)=>{const range=(t.max-t.min)*vertical;if(range<1)return [.72,.77,.69];const k=clamp((a[2]+b[2]+c[2])/(3*range),0,1);return [.60+k*.24,.68+k*.20,.58+k*.22];};
 for(let j=0;j<t.rows-1;j++)for(let i=0;i<t.cols-1;i++){
  const a=grid(i/(t.cols-1),j/(t.rows-1)),b=grid((i+1)/(t.cols-1),j/(t.rows-1)),c=grid(i/(t.cols-1),(j+1)/(t.rows-1)),d=grid((i+1)/(t.cols-1),(j+1)/(t.rows-1));
  triangle(a,c,b,relief(a,c,b));triangle(b,c,d,relief(b,c,d));
 }
 const bottom=-Math.max(8,Math.max(t.width,t.height)*.022);
 function skirt(a,b){const aa=[a[0],a[1],bottom],bb=[b[0],b[1],bottom];triangle(a,aa,b,sideColor,false);triangle(b,aa,bb,sideColor,false);}
 for(let i=0;i<t.cols-1;i++){const u=i/(t.cols-1),v=(i+1)/(t.cols-1);skirt(grid(u,0),grid(v,0));skirt(grid(u,1),grid(v,1));}
 for(let i=0;i<t.rows-1;i++){const u=i/(t.rows-1),v=(i+1)/(t.rows-1);skirt(grid(0,u),grid(0,v));skirt(grid(1,u),grid(1,v));}
 const map=new Map(features.map(f=>[String(f.id),f.properties??{}]));
 function walls(ring,top,color){
  for(let i=1;i<ring.length;i++){const a=position(ring[i-1]),b=position(ring[i]),c=top(ring[i-1]),d=top(ring[i]);triangle(a,b,c,color);triangle(b,d,c,color);}
 }
 for(const building of scene.buildings){
  const p=map.get(String(building.id))??{};if(!showBuildings||p.review==='제외'||!p.candidate&&!showAll)continue;
  // Only draw a footprint wholly in the DEM rectangle; do not invent outside elevations.
  const contained=building.parts.every(part=>part.rings.every(r=>r.every(c=>{const [u,v]=gridPosition(t,c[0],c[1]);return u>=0&&u<=1&&v>=0&&v<=1;})));
  if(!contained){stats.outside++;continue;}
  const color=p.candidate?[.94,.72,.39]:[.72,.76,.79],side=p.candidate?[.65,.41,.19]:[.45,.53,.58];
  for(const part of building.parts){
   let base=-Infinity;for(const ring of part.rings)for(const c of ring)base=Math.max(base,position(c)[2]);
   const top=c=>{const a=position(c);a[2]=base+building.height_m;return a;};
   for(const roof of part.roof)triangle(...roof.map(top),color,false);
   for(const ring of part.rings)walls(ring,top,side);
  }
  stats.shown++;if(building.height_source.includes('추정'))stats.estimated++;
  if(Number.isFinite(p.longitude)&&Number.isFinite(p.latitude)){
   const c=position([p.longitude,p.latitude],building.height_m);
   labels.push({position:c,name:p.name||'건축물',category:p.category,height:building.height_m,source:building.height_source,candidate:!!p.candidate,distance:p.distance_m,registered:false});
  }
 }
 // Drape the boundary outline over the DEM (subdivide line segments to follow the hills).
 const step=Math.max(20,t.spacing_m||30);
 function drape(ring,color,extra=1.5){
  for(let i=1;i<ring.length;i++){const a=ring[i-1],b=ring[i],pa=position(a),pb=position(b),n=Math.max(1,Math.ceil(Math.hypot(pa[0]-pb[0],pa[1]-pb[1])/step));let prev=position(a,extra);
   for(let j=1;j<=n;j++){const q=j/n,next=position([a[0]+(b[0]-a[0])*q,a[1]+(b[1]-a[1])*q],extra);segment(prev,next,color);prev=next;}
  }
 }
 function outline(geo,color){if(!geo)return;if(geo.type==='FeatureCollection')return geo.features.forEach(f=>outline(f,color));if(geo.type==='Feature')return outline(geo.geometry,color);
  const c=geo.coordinates;switch(geo.type){case 'LineString':drape(c,color);break;case 'MultiLineString':case 'Polygon':c.forEach(r=>drape(r,color));break;case 'MultiPolygon':c.forEach(p=>p.forEach(r=>drape(r,color)));break;}
 }
 if(showProject){
  const extra=projectHeight+Math.max(.7,step*.04),roofColor=[.30,.57,.65],wallColor=[.18,.39,.49],border=[.035,.23,.30];
  const top=c=>position(c,extra);
  // Subdivide large roof triangles to approximate a terrain-relative cap without changing the CAD geometry.
  let roofBudget=120000;
  function cap(a,b,c,depth=0){const pa=top(a),pb=top(b),pc=top(c),len=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]),m=(p,q)=>[(p[0]+q[0])/2,(p[1]+q[1])/2];
   if(depth<7&&roofBudget>0&&Math.max(len(pa,pb),len(pb,pc),len(pc,pa))>step*2){roofBudget-=4;const ab=m(a,b),bc=m(b,c),ca=m(c,a);cap(a,ab,ca,depth+1);cap(ab,b,bc,depth+1);cap(ca,bc,c,depth+1);cap(ab,bc,ca,depth+1);}
   else triangle(pa,pb,pc,roofColor);
  }
  for(const part of scene.areas??[]){for(const roof of part.roof)cap(...roof);
   for(const ring of part.rings){if(projectHeight>0){
    const dense=[];for(let i=1;i<ring.length;i++){const a=ring[i-1],b=ring[i],p=position(a),q=position(b),n=Math.max(1,Math.ceil(Math.hypot(p[0]-q[0],p[1]-q[1])/step));for(let j=0;j<n;j++)dense.push([a[0]+(b[0]-a[0])*j/n,a[1]+(b[1]-a[1])*j/n]);}dense.push(ring.at(-1));walls(dense,top,wallColor);
   }drape(ring,border,extra+1.1);}
  }
  outline(scene.boundary,border);
 }
 if(showBuffer)outline(scene.buffer,[.95,.85,.30]);
 if(showRegistered)for(const p of [...registered,...(draft?[{...draft,draft:true}]:[])]){
  const [u,v]=gridPosition(t,Number(p.longitude),Number(p.latitude));if(!Number.isFinite(u)||!Number.isFinite(v)||u<0||u>1||v<0||v>1)continue;
  const base=grid(u,v),tip=[base[0],base[1],base[2]+Math.max(8,Math.max(t.width,t.height)*.022)];segment(base,tip,p.draft?[.9,.24,.12]:[.13,.27,.53]);labels.push({position:tip,name:p.name,category:p.draft?'선정 중인 조망점':'등록 조망점',registered:true,draft:!!p.draft});
 }
 return {triangles:new Float32Array(tri),lines:new Float32Array(lines),labels,stats,bottom};
}
export function cameraBasis(yaw,pitch){
 return {right:[Math.cos(yaw),Math.sin(yaw),0],up:[-Math.sin(yaw)*Math.sin(pitch),Math.cos(yaw)*Math.sin(pitch),Math.cos(pitch)],eye:[Math.sin(yaw)*Math.cos(pitch),-Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch)]};
}

export function geoPosition(t,x,y){
 const u=x/t.width+.5,v=.5-y/t.height,e=t.extent;
 const mx=e.west+(e.east-e.west)*u,my=e.north+(e.south-e.north)*v;
 return {longitude:mx*360-180,latitude:Math.atan(Math.sinh(Math.PI*(1-2*my)))*180/Math.PI};
}
export function groundPoint(t,longitude,latitude,vertical=1){
 const [u,v]=gridPosition(t,longitude,latitude);
 if(!Number.isFinite(u)||!Number.isFinite(v)||u<0||u>1||v<0||v>1)return null;
 const elevation=sampleTerrain(t,u,v);
 return {position:[(u-.5)*t.width,(.5-v)*t.height,(elevation-t.min)*vertical],elevation};
}
function inRing(p,ring){
 let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const a=ring[j],b=ring[i],cross=(p[0]-a[0])*(b[1]-a[1])-(p[1]-a[1])*(b[0]-a[0]);
  if(Math.abs(cross)<1e-13&&p[0]>=Math.min(a[0],b[0])-1e-10&&p[0]<=Math.max(a[0],b[0])+1e-10&&p[1]>=Math.min(a[1],b[1])-1e-10&&p[1]<=Math.max(a[1],b[1])+1e-10)return true;
  if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;
 }return inside;
}
export function insideBuffer(geo,longitude,latitude){
 const g=geo?.type==='Feature'?geo.geometry:geo;if(!g||!Number.isFinite(longitude)||!Number.isFinite(latitude))return false;
 const polygons=g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[],p=[longitude,latitude];
 return polygons.some(r=>r.length&&inRing(p,r[0])&&!r.slice(1).some(h=>inRing(p,h)));
}
// Ray intersection with the terrain heightfield. It intentionally picks the ground, not a building roof.
export function pickGround(t,origin,direction,vertical=1){
 let low=0,high=Infinity;const limits=[[-t.width/2,t.width/2],[-t.height/2,t.height/2],[0,Math.max(.1,(t.max-t.min)*vertical)]];
 for(let i=0;i<3;i++){const [min,max]=limits[i],d=direction[i],o=origin[i];if(Math.abs(d)<1e-9){if(o<min||o>max)return null;continue;}const a=(min-o)/d,b=(max-o)/d;low=Math.max(low,Math.min(a,b));high=Math.min(high,Math.max(a,b));if(low>high)return null;}
 const point=s=>origin.map((v,i)=>v+direction[i]*s),difference=s=>{const [x,y,z]=point(s),u=x/t.width+.5,v=.5-y/t.height;return z-(sampleTerrain(t,u,v)-t.min)*vertical;};
 const steps=Math.min(1600,Math.max(1,Math.ceil((high-low)/(Math.min(t.width/(t.cols-1),t.height/(t.rows-1))*.35))));
 let prev=low,dp=difference(low);if(Math.abs(dp)<1e-6){const [x,y]=point(low);return geoPosition(t,x,y);}
 for(let i=1;i<=steps;i++){const cur=low+(high-low)*i/steps,dc=difference(cur);if(dp>=0&&dc<=0||dp<=0&&dc>=0){let a=prev,b=cur;for(let j=0;j<18;j++){const m=(a+b)/2;if((difference(m)>=0)===(dp>=0))a=m;else b=m;}const [x,y]=point((a+b)/2);return geoPosition(t,x,y);}prev=cur;dp=dc;}
 return null;
}
