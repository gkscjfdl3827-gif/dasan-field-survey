import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
export async function publishCandidates(sb,data){
 const items=data.features.filter(f=>f.properties.candidate);
 const {error}=await sb.from('survey_candidates').upsert({project_id:data.project_id,id:data.id,layer_id:data.layer_id,items});
 if(error)throw error;
 return items.length;
}
export async function mergeReviews(req,data,rows){
 if(!req.sb)return data;
 const {data:list,error}=await req.sb.from('survey_reviews').select().eq('project_id',data.project_id);
 if(error)return {...data,sync_error:true};
 const reviews=new Map(list.map(x=>[x.fid,x.status]));
 const points=await rows(req,'points',{project_id:data.project_id});
 for(const f of data.features){
 const p=f.properties;
 p.review=reviews.get(String(f.id))??p.review;
 const found=points.find(x=>x.id===p.point_id||x.is_extra&&Math.abs(x.latitude-p.latitude)<1e-6&&Math.abs(x.longitude-p.longitude)<1e-6);
 if(found){p.point_id=found.id;p.review='확인';}else delete p.point_id;
 }
 return data;
}
export async function distribute(sb,root){
 const yaml=await fs.readFile(path.join(root,'mobile/pubspec.yaml'),'utf8');
 const [,version,n]=yaml.match(/^version: ([\d.]+)\+(\d+)/m);
 const dir=process.env.SURVEY_APK_DIR||path.join(root,'admin/downloads');
 const apk=await fs.readFile(path.join(dir,'field-survey-'+version+'.apk')).catch(e=>{
  if(e.code==='ENOENT')throw Error('앱 '+version+' 설치 파일이 없습니다. 기존 서명으로 APK를 먼저 빌드하세요.');
  throw e;
 });
 if(apk.length<4||apk.readUInt32LE(0)!==0x04034b50)throw Error('APK 파일 형식을 확인하세요.');
 const hash=createHash('sha256').update(apk).digest('hex'),bucket=sb.storage.from('survey-updates');
 const put=async(name,bytes,type)=>{const {error}=await bucket.upload(name,bytes,{contentType:type,upsert:true,cacheControl:'0'});if(error)throw error;};
 let parts=0;
 for(let i=0;i<apk.length;i+=24000000)await put(hash+'/'+(parts++)+'.bin',apk.subarray(i,i+24000000),'application/octet-stream');
 const manifest={version,code:Number(n),size:apk.length,hash,parts};
 await put('latest.json',Buffer.from(JSON.stringify(manifest)),'application/json');
 return manifest;
}
