// Terrarium public elevation tiles. No private project identifiers or keys leave the server.
const EARTH=40075016.68557849, TILE=256;
export const SOURCE='Mapzen / AWS Terrain Tiles (Terrarium)';
export function mercator(lon,lat){
 if(!Number.isFinite(lon)||!Number.isFinite(lat)||Math.abs(lat)>85.05112878||Math.abs(lon)>180)throw Error('유효하지 않은 지형 좌표입니다.');
 const a=lat*Math.PI/180;
 return [(lon+180)/360,(1-Math.asinh(Math.tan(a))/Math.PI)/2];
}
export function decodeTerrarium(r,g,b){return r*256+g+b/256-32768;}
export function planTerrain(bounds){
 if(!Array.isArray(bounds)||bounds.length!==4||bounds.some(n=>!Number.isFinite(n))||bounds[0]>=bounds[2]||bounds[1]>=bounds[3]||bounds[0]<124||bounds[2]>132||bounds[1]<33||bounds[3]>40)throw Error('국내 사업지구의 경계 좌표를 확인하세요.');
 const [w,s,e,n]=bounds,[west,north]=mercator(w,n),[east,south]=mercator(e,s);
 const units=EARTH*Math.cos((s+n)/2*Math.PI/180);
 // Include terrain alongside the buffer; a small margin also accommodates footprints touching the edge.
 const pad=Math.max(35,Math.hypot(east-west,south-north)*units*.025)/units;
 const extent={west:west-pad,north:north-pad,east:east+pad,south:south+pad};
 const width=(extent.east-extent.west)*units,height=(extent.south-extent.north)*units;
 if(Math.hypot(width,height)>33000)throw Error('3D 지형은 30km 이내 구간을 선택하세요.');
 const step=Math.max(30,Math.max(width,height)/159),cols=Math.max(2,Math.ceil(width/step)+1),rows=Math.max(2,Math.ceil(height/step)+1);
 let z=14,tiles;
 for(;z>=10;z--){
  const scale=TILE*2**z;
  const left=Math.floor((extent.west*scale-.5)/TILE),right=Math.floor((extent.east*scale+.5)/TILE);
  const top=Math.floor((extent.north*scale-.5)/TILE),bottom=Math.floor((extent.south*scale+.5)/TILE);
  tiles=[];for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++)tiles.push({x,y,z});
  if(tiles.length<=36)break;
 }
 if(!tiles||tiles.length>36)throw Error('지형 조회 범위를 줄이세요.');
 return {extent,width,height,cols,rows,z,tiles,spacing_m:Math.round(Math.max(width/(cols-1),height/(rows-1))*10)/10};
}
const cache=new Map();
async function fetchTile({x,y,z}){
 const key=[z,x,y].join('/');if(cache.has(key))return cache.get(key);
 let r;
 try{r=await fetch('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/'+key+'.png',{signal:AbortSignal.timeout(18000),redirect:'error'});}
 catch{throw Error('공개 표고 데이터 서버에 연결하지 못했습니다. 인터넷 연결을 확인하세요.');}
 if(!r.ok)throw Error('공개 DEM 타일을 받지 못했습니다. ('+r.status+')');
 const buf=Buffer.from(await r.arrayBuffer());if(buf.length>2*1024*1024)throw Error('DEM 타일 크기 오류');
 const {PNG}=await import('pngjs'),png=PNG.sync.read(buf);
 if(png.width!==TILE||png.height!==TILE)throw Error('DEM 타일 규격 오류');
 if(cache.size>=72)cache.delete(cache.keys().next().value);
 cache.set(key,png.data);return png.data;
}
export async function getTerrain(bounds,{readTile=fetchTile}={}){
 const plan=planTerrain(bounds),{extent,rows,cols,z,tiles}=plan,scale=TILE*2**z,images=new Map();
 let next=0;await Promise.all(Array.from({length:Math.min(4,tiles.length)},async()=>{while(next<tiles.length){const t=tiles[next++],data=await readTile(t);if(data.length!==TILE*TILE*4)throw Error('DEM 타일 픽셀 오류');images.set(t.x+','+t.y,data);}}));
 function pixel(x,y){
  const data=images.get(Math.floor(x/TILE)+','+Math.floor(y/TILE));
  if(!data)throw Error('DEM 타일 일부가 누락되었습니다.');
  const i=((y%TILE)*TILE+(x%TILE))*4;if(data[i+3]===0)throw Error('DEM 표고값이 누락되었습니다.');
  return decodeTerrarium(data[i],data[i+1],data[i+2]);
 }
 const heights=[];
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  const x=(extent.west+(extent.east-extent.west)*i/(cols-1))*scale-.5;
  const y=(extent.north+(extent.south-extent.north)*j/(rows-1))*scale-.5;
  const x0=Math.floor(x),y0=Math.floor(y),dx=x-x0,dy=y-y0;
  const h=(pixel(x0,y0)*(1-dx)+pixel(x0+1,y0)*dx)*(1-dy)+(pixel(x0,y0+1)*(1-dx)+pixel(x0+1,y0+1)*dx)*dy;
  if(!Number.isFinite(h)||h< -12000||h>9000)throw Error('DEM 표고값 오류');
  heights.push(Math.round(h*10)/10);
 }
 let min=Infinity,max=-Infinity;for(const h of heights){min=Math.min(min,h);max=Math.max(max,h);}
 return {extent,width:plan.width,height:plan.height,cols,rows,heights,min,max,spacing_m:plan.spacing_m,tile_zoom:z,source:SOURCE,acquired_at:new Date().toISOString()};
}
export function buildingHeight(properties={}){
 const p=Object.fromEntries(Object.entries(properties).map(([k,v])=>[k.toLowerCase(),v]));
 const positive=(v,max)=>{const n=Number(v);return Number.isFinite(n)&&n>0&&n<=max?n:null;};
 const height=positive(p.height,1000);
 if(height!==null)return {height_m:height,height_source:'건물 높이 속성'};
 const floors=positive(p.grnd_flr,200);
 if(floors!==null&&Number.isInteger(floors))return {height_m:floors*3,height_source:'층수 × 3m (추정)'};
 return {height_m:4,height_source:'기본 4m (추정)'};
}
