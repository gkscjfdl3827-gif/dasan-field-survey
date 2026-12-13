const params=new URLSearchParams(location.hash.slice(1));
let recoveryToken=params.get('type')==='recovery'?params.get('access_token'):null;
const hasError=params.has('error');
params.delete('access_token');params.delete('refresh_token');
history.replaceState(null,'',location.pathname);
const form=document.querySelector('#resetForm'),message=document.querySelector('#message');
if(!recoveryToken||hasError){message.textContent='재설정 링크가 없거나 만료되었습니다. 로그인 화면에서 새 링크를 요청하세요.';}else{
 message.textContent='새 비밀번호를 8자 이상으로 입력하세요.';form.hidden=false;
 form.onsubmit=async event=>{
  event.preventDefault();
  const password=document.querySelector('#newPassword'),confirm=document.querySelector('#confirmPassword'),button=document.querySelector('#savePassword');
  if(password.value!==confirm.value){message.textContent='두 비밀번호가 다릅니다.';return;}
  button.disabled=true;
  try{
   const configResponse=await fetch('/api/auth-config',{cache:'no-store'});if(!configResponse.ok)throw Error();
   const config=await configResponse.json();if(!config.url||!config.key)throw Error();
   const response=await fetch(config.url+'/auth/v1/user',{method:'PUT',headers:{apikey:config.key,Authorization:'Bearer '+recoveryToken,'Content-Type':'application/json'},body:JSON.stringify({password:password.value})});
   if(!response.ok){message.textContent='변경하지 못했습니다. 이전과 다른 비밀번호를 사용하거나 새 재설정 링크를 요청하세요.';return;}
   recoveryToken=null;form.reset();form.hidden=true;sessionStorage.clear();message.textContent='비밀번호를 변경했습니다. 관리자 로그인으로 돌아가 새 비밀번호로 로그인하세요.';
  }catch{message.textContent='서버 연결을 확인하고 다시 시도하세요.';}finally{button.disabled=false;}
 };
}
