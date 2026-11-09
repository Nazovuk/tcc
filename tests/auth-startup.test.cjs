require('./register-typescript.cjs');
const assert=require('node:assert/strict');
const Module=require('node:module');
const {NextRequest}=require('next/server');
const {withAuthDeadline,AuthUnavailableError,authFetch}=require('../lib/auth-deadline.ts');
const owner='11111111-1111-4111-8111-111111111111';
process.env.TCC_OWNER_USER_ID=owner;
process.env.NEXT_PUBLIC_SUPABASE_URL='https://synthetic.supabase.test';
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY='sb_publishable_synthetic';
let mode='owner',observedSignal,lateResolve,userCalls=0,claimsCalls=0;
const load=Module._load;
Module._load=function(name,parent,main){
 if(name==='next/headers')return {cookies:async()=>{const jar=new Map();return {getAll:()=>Array.from(jar,([name,value])=>({name,value})),set:(name,value)=>{jar.set(name,value);}};}};
 if(name==='@supabase/ssr')return {createServerClient:(_url,_key,options)=>({auth:{
  getUser:async()=>{userCalls++;
   if(mode==='throw')throw new Error('synthetic provider failure');
   if(mode==='hang') {options.cookies.setAll([{name:'synthetic-session',value:'',options:{maxAge:0}}]);return new Promise(resolve=>{lateResolve=resolve;});}
   if(mode==='transport')return {data:{user:null},error:{name:'AuthRetryableFetchError',status:0}};
   if(mode==='signed-out')return {data:{user:null},error:{name:'AuthSessionMissingError',status:400}};
   options.cookies.setAll([{name:'synthetic-session',value:'refreshed',options:{path:'/'}}]);
   assert.equal(options.cookies.getAll().find(cookie=>cookie.name==='synthetic-session').value,'refreshed','SDK reads staged refresh within its own operation');
   options.cookies.setAll([{name:'synthetic-second-chunk',value:'second',options:{path:'/'}}]);
   return {data:{user:{id:mode==='denied'?'22222222-2222-4222-8222-222222222222':owner}},error:null};
  },getClaims:async()=>{claimsCalls++;if(mode==='claims-hang')return new Promise(()=>{});return {data:{claims:{}},error:null};}
 }})};
 return load.call(this,name,parent,main);
};
const {refreshSupabaseSession}=require('../lib/supabase/middleware.ts');
const {resolveTccOwnerAccess,tccOwnerDeniedResponse}=require('../lib/tcc-owner.ts');
function request(){return new NextRequest('https://tcc.example.test/',{headers:{cookie:'synthetic-session=existing'}});}
(async()=>{
 await assert.rejects(withAuthDeadline(signal=>{observedSignal=signal;return new Promise(()=>{});},10),AuthUnavailableError);
 assert.equal(observedSignal.aborted,true);
 const realFetch=global.fetch;
 let delivered;
 global.fetch=async(_input,init)=>{delivered=init.signal;return new Response('ok');};
 const outer=new AbortController(),incoming=new AbortController();
 await authFetch(outer.signal)('https://synthetic.example.test',{signal:incoming.signal});
 incoming.abort();assert.equal(delivered.aborted,true);global.fetch=realFetch;
 const healthy=await refreshSupabaseSession(request(),50);
 assert.equal(healthy.status,200);assert.match(healthy.headers.get('set-cookie'),/refreshed/);
 assert.match(healthy.headers.get('set-cookie'),/synthetic-second-chunk=second/,'All SDK refresh batches reach the response');
 assert.equal(userCalls,1);assert.equal(claimsCalls,0,'Root verifies the owner once, without a redundant claims call');
 mode='denied';assert.match((await refreshSupabaseSession(request(),50)).headers.get('x-middleware-rewrite'),/reason=denied/);
 mode='signed-out';assert.equal((await refreshSupabaseSession(request(),50)).status,200,'Existing local-first signed-out mode remains available');
 mode='hang';const original=request();const start=Date.now();const timeout=await refreshSupabaseSession(original,10);
 assert.ok(Date.now()-start<500,'Stalled SDK cannot wait for platform timeout');
 assert.equal(timeout.status,503);assert.match(timeout.headers.get('x-middleware-rewrite'),/reason=unavailable/);
 assert.match(timeout.headers.get('cache-control'),/no-store/);
 assert.equal(timeout.headers.get('set-cookie'),null);assert.equal(original.cookies.get('synthetic-session').value,'existing');
 lateResolve({data:{user:{id:owner}},error:null});await new Promise(resolve=>setImmediate(resolve));
 assert.equal(original.cookies.get('synthetic-session').value,'existing','Late SDK completion cannot mutate the request after timeout');
 mode='transport';assert.equal((await refreshSupabaseSession(request(),50)).status,503);
 assert.deepEqual(await resolveTccOwnerAccess(50),{ok:false,reason:'auth-unavailable'});
 mode='claims-hang';const apiRequest=new NextRequest('https://tcc.example.test/api/tcc-owner/status',{headers:{cookie:'synthetic-session=existing'}});
 assert.equal((await refreshSupabaseSession(apiRequest,10)).headers.get('x-middleware-next'),'1');
 assert.equal(apiRequest.cookies.get('synthetic-session').value,'existing');
 mode='hang';assert.deepEqual(await resolveTccOwnerAccess(10),{ok:false,reason:'auth-unavailable'});
 mode='throw';assert.deepEqual(await resolveTccOwnerAccess(50),{ok:false,reason:'auth-unavailable'},'Uncertain provider failure cannot become signed-out local access');
 mode='signed-out';assert.deepEqual(await resolveTccOwnerAccess(50),{ok:false,reason:'not-authenticated'});
 mode='owner';assert.deepEqual(await resolveTccOwnerAccess(50),{ok:true,user:{id:owner}});
 mode='denied';assert.deepEqual(await resolveTccOwnerAccess(50),{ok:false,reason:'not-owner'});
 assert.equal(tccOwnerDeniedResponse('auth-unavailable').status,503);
 delete process.env.TCC_OWNER_USER_ID;
 assert.equal((await refreshSupabaseSession(request(),50)).status,503,'Missing owner configuration still fails closed');
 Module._load=load;console.log('Bounded startup authentication tests passed');
})().catch(error=>{Module._load=load;console.error(error);process.exitCode=1;});
