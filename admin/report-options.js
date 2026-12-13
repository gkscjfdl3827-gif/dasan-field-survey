export function reportOptions({name,year,quarter}){
 return new Promise(resolve=>{
  const dialog=document.createElement('dialog');dialog.style='width:min(540px,95vw)';
  const heading=document.createElement('h2');heading.textContent='현장조사 결과보고서';
  const form=document.createElement('form');form.style='display:grid;gap:16px';
  const input=(labelText,value,id,max)=>{const label=document.createElement('label'),field=document.createElement('input');label.textContent=labelText;label.style='display:grid;gap:6px';field.id=id;field.value=value;if(max)field.maxLength=max;label.append(field);form.append(label);return field;};
  const title=input('사업명',name,'reportTitle',200);title.required=true;
  const period=input('조사일시',`${year}년 ${quarter}분기(00.00~00.00)`,'reportPeriod',100);period.required=true;
  const specialNote=input('점검결과 · 특이사항 (한 줄, 40자 이내)','','reportNote',40);
  const next=document.createElement('button');next.textContent='다음 · 점검위치도 확인';next.type='submit';
  const cancel=document.createElement('button');cancel.textContent='취소';cancel.type='button';
  const finish=value=>{dialog.close();dialog.remove();resolve(value);};
  cancel.onclick=()=>finish(null);dialog.oncancel=e=>{e.preventDefault();finish(null);};
  form.onsubmit=e=>{e.preventDefault();finish({title:title.value.trim(),period:period.value.trim(),specialNote:specialNote.value.trim()});};
  form.append(next,cancel);dialog.append(heading,form);document.body.append(dialog);dialog.showModal();title.focus();
 });
}
