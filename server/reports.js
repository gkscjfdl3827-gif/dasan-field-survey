import {categoryFor} from './vworld.js';
import PDFDocument from 'pdfkit';
import JSZip from 'jszip';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
export const captureLabel=p=>p.captured_at?new Date(p.captured_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})+(p.timezone_assumed?' (EXIF·한국시간 가정)':' (KST)'):'촬영일시 정보 없음';
const meters=v=>typeof v==='number'?v.toFixed(1)+'m':'정보 없음';
export async function reportPdf(d){
 const doc=new PDFDocument({size:'A4',margin:40});const chunks=[];const result=new Promise((resolve,reject)=>{doc.on('data',b=>chunks.push(b));doc.on('end',()=>resolve(Buffer.concat(chunks)));doc.on('error',reject);});
 const font=process.env.KOREAN_FONT??path.join(here,'../mobile/assets/NanumGothic-Regular.ttf');doc.font(font);
 const photos=[...d.photos].sort((a,b)=>String(a.uploaded_at??a.captured_at??'').localeCompare(String(b.uploaded_at??b.captured_at??''))||a.id.localeCompare(b.id));
 const category=p=>p.kind==='ecology'?'동·식물상':p.category??p.point?.category??categoryFor(p.point?.name);
 const all=new Set([...d.points.map(p=>p.category??categoryFor(p.name)),...photos.map(category)]),cats=['동·식물상','대기질','지표수질','지하수질','소음·진동','토양','조망점','기타'].filter(c=>all.has(c));
 doc.rect(40,40,515,65).fillAndStroke('#e7e4ff','#111');doc.fillColor('#111').fontSize(18).text(d.report_title??d.project.name,52,52,{width:490,align:'center'});doc.y=120;
 doc.fontSize(13).text(`(${d.year}년 ${d.quarter}분기)`,{align:'center'});doc.moveDown();doc.fontSize(10).text('▶ 점검항목 : '+cats.join(', '));doc.moveDown(.5);doc.text('▶ 점검일시 : '+(d.inspection_period??`${d.year}년 ${d.quarter}분기(00.00~00.00)`));doc.moveDown(.5);doc.text('▶ 점검결과 : '+(d.special_note??''));
 for(const c of cats){if(doc.y>650)doc.addPage();doc.moveDown();doc.fontSize(11).text('- '+c);let list=photos.filter(p=>category(p)===c);
  for(let start=0;start<Math.max(1,list.length);start+=4){if(doc.y+408>800)doc.addPage();const y=doc.y+8;for(let slot=0;slot<4;slot++){const x=40+(slot%2)*240.66,top=y+Math.floor(slot/2)*199.15;doc.rect(x,top,240.66,199.15).stroke();if(list[start+slot])doc.image(list[start+slot].bytes,x+5,top+5,{fit:[230.66,189.15],align:'center',valign:'center'});}doc.y=y+398.3;}
 }
 if(d.location_map){doc.addPage({size:'A4',layout:'landscape',margin:24});doc.fontSize(16).text('점검위치도',{align:'center'});doc.image(d.location_map,24,52,{fit:[794,490],align:'center',valign:'center'});doc.fontSize(8).text('출처 : 브이월드 (https://www.vworld.kr)',24,550,{width:790,align:'center',lineBreak:false});}
 doc.end();return result;
}
export async function reportHwpx(d){
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'field-report-'));
 try{const photos=[];for(const p of d.photos){const img=path.join(temp,p.id+'.jpg');await fs.writeFile(img,p.bytes);const {bytes,...meta}=p;photos.push({...meta,image:img});}
 const json=path.join(temp,'input.json'),output=path.join(temp,'report.hwpx');let location_image;if(d.location_map){location_image=path.join(temp,'map.png');await fs.writeFile(location_image,d.location_map);}const {location_map,...rest}=d;await fs.writeFile(json,JSON.stringify({...rest,photos,location_image}));
 await promisify(execFile)(process.env.PYTHON_BIN??'python',[path.join(here,'client_hwpx_export.py'),json,output],{timeout:120000,windowsHide:true});return await fs.readFile(output);
 }finally{await fs.rm(temp,{recursive:true,force:true});}
}
export async function backupZip(d){const zip=new JSZip();const {photos,...rest}=d;const metadata=[];for(const p of photos){const {bytes,...meta}=p;metadata.push(meta);zip.file(`originals/${p.id}.${p.content_type==='image/png'?'png':'jpg'}`,bytes);}zip.file('manifest.json',JSON.stringify({...rest,photos:metadata,exported_at:new Date().toISOString(),timezone:'Asia/Seoul'},null,2));zip.file('README.txt','원본 JPEG/PNG와 촬영 메타데이터 백업입니다. manifest.json의 sha256으로 원본을 검증할 수 있습니다.\n사업 및 해당 분기의 사진과 현재 지점·레이어를 포함합니다. 계정·로그인 비밀정보는 포함하지 않습니다.');return zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});}
