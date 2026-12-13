import test from 'node:test';
import assert from 'node:assert/strict';
import {installPasswordReset} from '../server/password-reset.js';
function setup(options={}){
 const routes={},calls=[];
 installPasswordReset({get:(p,f)=>routes[p]=f,post:(p,f)=>routes[p]=f},{demo:false,url:'https://example.supabase.co',key:'public-test',createClient:()=>({auth:{resetPasswordForEmail:async(...args)=>{calls.push(args);return options.result??{};}}}),...options});
 const res={code:200,set(){return this;},status(code){this.code=code;return this;},json(body){this.body=body;return this;}};
 return {routes,calls,res};
}
test('recovery validates requests and never emails from demo or foreign origin',async()=>{
 for(const [options,request,code]of [[{}, {email:'invalid'},400],[{demo:true},{email:'test@example.com'},400]]){
  const {routes,calls,res}=setup(options);await routes['/api/password-reset']({body:request,headers:{},ip:'a'},res);assert.equal(res.code,code);assert.equal(calls.length,0);
 }
 const {routes,calls,res}=setup();await routes['/api/password-reset']({body:{email:'test@example.com'},headers:{origin:'https://foreign.example'},ip:'a'},res);assert.equal(res.code,403);assert.equal(calls.length,0);
});
test('recovery uses fixed allowlisted redirect and limits repeated requests',async()=>{
 const {routes,calls,res}=setup();const request={body:{email:'test@example.com',redirectTo:'https://foreign.example'},headers:{origin:'http://127.0.0.1:8788'},ip:'b'};
 await routes['/api/password-reset'](request,res);assert.equal(res.code,200);assert.deepEqual(calls[0],['test@example.com',{redirectTo:'http://127.0.0.1:8788/recovery.html'}]);
 await routes['/api/password-reset'](request,res);assert.equal(res.code,429);assert.equal(calls.length,1);
});
test('provider errors do not expose account or sensitive response details',async()=>{
 const {routes,res}=setup({result:{error:{message:'private details'}}});await routes['/api/password-reset']({body:{email:'test@example.com'},headers:{},ip:'c'},res);assert.equal(res.code,400);assert.ok(!JSON.stringify(res.body).includes('private details'));
});
