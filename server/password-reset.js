export function installPasswordReset(app,{demo,url,key,createClient}) {
 const attempts=new Map();
 app.get('/api/auth-config',(_,res)=>res.set('Cache-Control','no-store').json({url:demo?null:url,key:demo?null:key}));
 app.post('/api/password-reset',async(req,res)=>{
  res.set('Cache-Control','no-store');
  const origin=req.headers.origin;
  if(origin&&origin!=='http://127.0.0.1:8788')return res.status(403).json({error:'관리자 웹에서 요청하세요.'});
  const email=typeof req.body?.email==='string'?req.body.email.trim():'';
  if(email.length>254||!/^\S+@\S+\.\S+$/.test(email))return res.status(400).json({error:'로그인 이메일을 입력하세요.'});
  if(demo)return res.status(400).json({error:'데모에서는 재설정 메일을 보내지 않습니다.'});
  const now=Date.now(),ip=req.ip;
  for(const [id,time]of attempts)if(now-time>60000)attempts.delete(id);
  if(attempts.has(ip))return res.status(429).json({error:'잠시 후 다시 시도하세요. (1분 간격)'});
  attempts.set(ip,now);
  try{
   const sb=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
   const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:'http://127.0.0.1:8788/recovery.html'});
   if(error)return res.status(400).json({error:'재설정 메일을 요청하지 못했습니다. 잠시 후 다시 시도하세요.'});
   res.json({message:'등록된 계정이면 재설정 메일이 발송됩니다. 받은메일함과 스팸함을 확인하세요.'});
  }catch{res.status(503).json({error:'인증 서버에 연결하지 못했습니다.'});}
 });
}
