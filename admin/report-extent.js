export function farFromSurvey(point,points){
 const valid=(points||[]).filter(p=>!p.ecology&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude));
 if(!valid.length||!Number.isFinite(point.latitude)||!Number.isFinite(point.longitude))return false;
 return valid.every(p=>Math.hypot((point.longitude-p.longitude)*111.32*Math.cos((point.latitude+p.latitude)*Math.PI/360),(point.latitude-p.latitude)*111.32)>25);
}
export function layerNearSurvey(layer,points){
 const valid=(points||[]).filter(p=>Number.isFinite(p.latitude)&&Number.isFinite(p.longitude));
 if(!valid.length)return true;
 const bounds=[Infinity,Infinity,-Infinity,-Infinity];let count=0;
 const walk=c=>{if(!Array.isArray(c))return;if(Array.isArray(c[0]))return c.forEach(walk);if(!Number.isFinite(c[0])||!Number.isFinite(c[1]))return;count++;bounds[0]=Math.min(bounds[0],c[0]);bounds[1]=Math.min(bounds[1],c[1]);bounds[2]=Math.max(bounds[2],c[0]);bounds[3]=Math.max(bounds[3],c[1]);};
 for(const f of layer.geojson?.features||[])walk(f.geometry?.coordinates);
 if(!count)return false;
 const km=(x1,y1,x2,y2)=>Math.hypot((x2-x1)*111.32*Math.cos((y1+y2)*Math.PI/360),(y2-y1)*111.32);
 const pb=valid.reduce((b,p)=>[Math.min(b[0],p.longitude),Math.min(b[1],p.latitude),Math.max(b[2],p.longitude),Math.max(b[3],p.latitude)],[Infinity,Infinity,-Infinity,-Infinity]);
 const span=km(...pb),size=km(...bounds);
 const near=valid.some(p=>km(p.longitude,p.latitude,Math.max(bounds[0],Math.min(bounds[2],p.longitude)),Math.max(bounds[1],Math.min(bounds[3],p.latitude)))<=25);
 return near&&size<=Math.max(100,span*5);
}
