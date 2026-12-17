import jpeg from 'jpeg-js';
import {PNG} from 'pngjs';
function project([lng,lat]){
 const size=256*2**18;
 return {x:size*(lng+180)/360,y:size*(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2};
}
function sampleTiles(buildings){
 const groups=new Map();
 function visit(coords){
  if(!Array.isArray(coords)||!coords.length)return;
  if(!Number.isFinite(coords[0]?.[0])){coords.forEach(visit);return;}
  const ring=coords.map(project);
  const mean=k=>Math.floor(ring.reduce((sum,p)=>sum+p[k],0)/(ring.length*256));const center={x:mean('x'),y:mean('y')};
  const id=center.x+','+center.y;
  if(!groups.has(id))groups.set(id,{x:center.x,y:center.y,rings:[]});
  groups.get(id).rings.push(ring);
 }
 for(const f of buildings)if(f.properties.candidate!==false)visit(f.geometry.coordinates);
 return [...groups.values()].sort((a,b)=>b.rings.length-a.rings.length).slice(0,10);
}
export function edgeScores({x,y,rings},rgba){
 const points=[];
 for(const r of rings)for(let i=1;i<r.length;i++){
  const a=r[i-1],b=r[i],n=Math.min(400,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)));
  for(let j=0;j<n;j++){
   const u=Math.floor(a.x+(b.x-a.x)*j/n)-256*x,v=Math.floor(a.y+(b.y-a.y)*j/n)-256*y;
   if(u>=12&&v>=12&&u<244&&v<244)points.push(v*256+u);
  }
 }
 if(points.length<150||rings.length<3)return null;
 const grad=new Float32Array(65536);
 for(let i=257;i<65279;i++){
  let sum=0;
  for(let c=i*4;c<i*4+3;c++)sum+=(rgba[c+4]-rgba[c-4])**2+(rgba[c+1024]-rgba[c-1024])**2;
  grad[i]=Math.min(60,Math.sqrt(sum)/2);
 }
 const scores=[];
 for(let dy=-10;dy<=10;dy++)for(let dx=-10;dx<=10;dx++){
  let sum=0;for(const i of points)sum+=grad[i+dy*256+dx];
  scores.push(sum/points.length);
 }
 return scores;
}
export function consensus(rows){
 if(rows.length<5)return null;
 const scores=rows[0].map((_,i)=>rows.reduce((s,r)=>s+r[i],0)/rows.length);
 const peak=scores.indexOf(Math.max(...scores)),dx=peak%21-10,dy=Math.floor(peak/21)-10;
 const support=rows.filter(r=>r[peak]>r[220]*1.04).length;
 if(Math.max(Math.abs(dx),Math.abs(dy))>=10||support<Math.ceil(rows.length*.6)||scores[peak]<=scores[220]*1.09)return null;
 return [dx,dy];
}

async function readTile({x,y},mode,key,signal){
 const ext=mode==='Base'?'png':'jpeg';
 const url='https://api.vworld.kr/req/wmts/1.0.0/'+encodeURIComponent(key)+'/'+mode+'/18/'+y+'/'+x+'.'+ext;
 const r=await fetch(url,{signal,redirect:'error',headers:{Referer:process.env.VWORLD_DOMAIN||'http://127.0.0.1:8788/'}});
 if(!r.ok)throw Error('tile');
 const bytes=Buffer.from(await r.arrayBuffer());
 if(bytes.length>1048576)return null;
 if(mode==='Base'&&(bytes.readUInt32BE(16)!==256||bytes.readUInt32BE(20)!==256))return null;
 const img=mode==='Base'?PNG.sync.read(bytes):jpeg.decode(bytes,{maxResolutionInMP:1,maxMemoryUsageInMB:32});
 return img.width===256&&img.height===256?img.data:null;
}
export async function estimateOffsets(features,getKey,read=readTile){
 const output={Satellite:null,Base:null};
 const tiles=sampleTiles(features).filter(t=>t.rings.length>=3);
 if(tiles.length<5||!getKey)return output;
 const key=await getKey();if(!key)return output;
 const signal=AbortSignal.timeout(14000);
 const scores={Satellite:[],Base:[]};
 const queue=tiles.flatMap(t=>Object.keys(scores).map(mode=>({t,mode})));
 async function worker(){
  while(queue.length&&!signal.aborted){
   const {t,mode}=queue.shift();
   try{
    const pixels=await read(t,mode,key,signal);
    const row=pixels&&edgeScores(t,pixels);
    if(row)scores[mode].push(row);
   }catch{/* Missing tiles do not block extraction. */}
  }
 }
 await Promise.all(Array.from({length:4},worker));
 for(const mode of Object.keys(scores))output[mode]=consensus(scores[mode]);
 return output;
}
export async function alignFacilities(data,getKey){
 const offsets=await estimateOffsets(data.features,getKey).catch(()=>({Satellite:null,Base:null}));
 data.display_offsets=offsets;
 for(const f of data.features)if(f.properties.candidate)f.properties.display_offsets=offsets;
 return data;
}
