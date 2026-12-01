import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalPostgresStore } from '../src/infrastructure/postgres/local-postgres.ts';
import { createAccessRuntime } from '../src/server/runtime.ts';
import { handleRequestMagicLink } from '../src/server/handlers/request-magic-link.ts';
import { handleMagicLinkCallback } from '../src/server/handlers/magic-link-callback.ts';
import { handleLaunch } from '../src/server/handlers/launch.ts';
import { handleLogout } from '../src/server/handlers/logout.ts';
import { SupabaseIdentityRepository } from '../src/infrastructure/supabase/supabase-identity-repository.ts';
import { SupabaseSessionStore } from '../src/infrastructure/supabase/supabase-session-store.ts';
import { SupabaseRateLimiter } from '../src/infrastructure/supabase/supabase-rate-limiter.ts';
import { FakeAuthProvider } from '../src/testing/fake-auth-provider.ts';
import { verifyPilotMagicLink, requestPilotMagicLink } from '../src/domain/auth-service.ts';
import { sha256SessionSecret, validateAccessSession, revokeAccessSession } from '../src/domain/session-service.ts';
import { runAccessRpc } from '../src/infrastructure/supabase/supabase-rpc.ts';
const socket = process.env.LF2_SOCKET!;
const local=createLocalPostgresStore({socket,port:55441,database:'access_lf2',role:'lf2_runtime'});
const client = () => local.client;
test.after(async()=>local.close());
const now = new Date();
const repo = new SupabaseIdentityRepository(client());
const store = new SupabaseSessionStore(client());
const key = 'lf2-session-digest';
const phase = process.env.LF2_PHASE ?? 'first';
if (phase === 'first') {
 test('identity and all six read RPCs, including absent/injection-shaped values', async () => {
  assert.equal((await repo.findAliasByEmail('lf2@example.test'))?.aliasId,'lf2-a');
  assert.equal(await repo.findAliasByEmail("x' OR 1=1 --"),null);
  assert.equal((await repo.findAliasByExternalIdentity({issuer:'https://synthetic.example.test/auth/v1',subject:'lf2-sub'}))?.aliasId,'lf2-a');
  assert.equal(await repo.findAliasByExternalIdentity({issuer:'https://wrong.example.test',subject:'lf2-sub'}),null);
  assert.equal((await repo.getAlias('lf2-a'))?.principalId,'lf2-p');
  assert.equal((await repo.getPrincipal('lf2-p'))?.status,'ACTIVE');
  assert.equal((await repo.listActiveContexts('lf2-p'))[0]?.contextId,'lf2-c');
  assert.equal((await repo.listEntitlements('lf2-p','lf2-c',now))[0]?.applicationKey,'DOCENTE_OS');
 });
 test('session create/read/revoke through existing store', async () => {
  assert.equal(await store.findByDigest(key),null);
  await store.create({sessionDigest:key,principalId:'lf2-p',contextId:'lf2-c',aliasId:'lf2-a',providerIssuer:'https://synthetic.example.test/auth/v1',providerSubject:'lf2-sub',createdAt:now,absoluteExpiresAt:new Date(+now+28800000),authMethod:'EMAIL_MAGIC_LINK',lastEntitlementCheckAt:now});
  assert.equal((await store.findByDigest(key))?.authMethod,'EMAIL_MAGIC_LINK');
  await store.revoke(key,now);
  assert.equal(+(await store.findByDigest(key))!.revokedAt!,+now);
 });
 for (const [scope,limit] of [['OTP_REQUEST',5],['OTP_VERIFY',10],['OTP_REQUEST_GLOBAL',20],['OTP_VERIFY_GLOBAL',20]] as const) test(`shared concurrent ${scope}`,async()=>{
  const a=new SupabaseRateLimiter(client()),b=new SupabaseRateLimiter(client());
  const decisions=[]; for(let start=0;start<limit+3;start+=12){decisions.push(...await Promise.all(Array.from({length:Math.min(12,limit+3-start)},(_,i)=>(i%2?a:b).consume({scope,keyDigest:'lf2-'+scope,now}))));}
  assert.equal(decisions.filter(d=>d.allowed).length,limit);
  assert.equal(decisions.filter(d=>!d.allowed).length,3);
 });
 test('abort and disallowed RPC fail closed',async()=>{
  const c=new AbortController(); c.abort();
  await assert.rejects(repo.findAliasByEmail('lf2@example.test',{signal:c.signal}),{name:'AbortError'});
  await assert.rejects(runAccessRpc(client(),'access_provision_pilot',{}),{message:'ACCESS_STORE_UNAVAILABLE'});
  await assert.rejects(runAccessRpc(client(),'access_get_alias',{p_alias_id:'lf2-a',extra:true}),{message:'ACCESS_STORE_UNAVAILABLE'});
 });
} else if (phase === 'domain') {
 test('original domain, real local store, synthetic provider: admit, validate, revoke and deny wrong issuer',async()=>{
  const provider=new FakeAuthProvider({issuer:'https://synthetic.example.test/auth/v1',subject:'lf2-sub',email:'lf2@example.test'});
  const limiter=new SupabaseRateLimiter(client());
  const req={repo,provider,redirectTo:'https://synthetic.example.test/auth/confirm',codeVerifier:'synthetic-verifier',rateLimiter:limiter,now,timing:{providerBudgetMs:800,publicFloorMs:850}};
  assert.equal((await requestPilotMagicLink({...req,email:'lf2@example.test'})).status,'MAGIC_LINK_REQUESTED');
  assert.equal(provider.requestCount,1);
  assert.equal((await requestPilotMagicLink({...req,email:'unknown@example.test'})).status,'MAGIC_LINK_REQUESTED');
  assert.equal(provider.requestCount,1);
  const verify={repo,provider,store,rateLimiter:limiter,callback:{code:'synthetic-code',codeVerifier:'synthetic-verifier'},now};
  const result=await verifyPilotMagicLink(verify);
  assert.equal(result.status,'AUTHENTICATED');
  if(result.status!=='AUTHENTICATED')throw new Error('not admitted');
  const digest=sha256SessionSecret(result.sessionSecret);
  assert.ok(await store.findByDigest(digest));assert.equal(await store.findByDigest(result.sessionSecret),null);
  const validation={store,secret:result.sessionSecret,now,principalActive:true,contextActive:true,bindingActive:true};
  assert.equal((await validateAccessSession(validation)).ok,true);
  assert.deepEqual(await validateAccessSession({...validation,now:new Date(+now+28800000)}),{ok:false,code:'SESSION_EXPIRED'});
  await revokeAccessSession({store,secret:result.sessionSecret,now});
  assert.deepEqual(await validateAccessSession(validation),{ok:false,code:'SESSION_REVOKED'});
  provider.issuer='https://wrong.example.test';
  assert.equal((await verifyPilotMagicLink(verify)).status,'ACCESS_DENIED');assert.equal(provider.logoutCount,1);
 });
} else if (phase === 'http') {
 test('HTTP handlers with real local persistence and synthetic provider responses: PKCE, launch denial, logout',async()=>{
  const origin='https://access.example.test';const remote='https://synthetic.example.test';
  const seen:string[]=[];let subject='lf2-sub';
  const fetchImpl:typeof fetch=async(input,init)=>{
   const url=new URL(String(input));assert.equal(url.origin,remote);seen.push(url.pathname);
   if(url.pathname==='/auth/v1/health')return new Response('{}');
   if(url.pathname==='/auth/v1/otp'){
    const body=JSON.parse(String(init?.body));assert.equal(body.create_user,false);assert.equal(body.code_challenge_method,'s256');assert.equal(url.searchParams.get('redirect_to'),origin+'/auth/confirm');return new Response('{}');
   }
   if(url.pathname==='/auth/v1/token')return Response.json({user:{id:subject,email:'lf2@example.test'},access_token:'synthetic-transient-token'});
   if(url.pathname==='/auth/v1/logout')return new Response(null,{status:204});
   throw new Error('unexpected synthetic endpoint');
  };
  const runtime=createAccessRuntime({NODE_ENV:'production',ACCESS_ORIGIN:origin,ACCESS_PROVIDER_KIND:'supabase',ACCESS_STORE_KIND:'postgres',ACCESS_SUPABASE_URL:remote,ACCESS_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_synthetic',ACCESS_LOCAL_POSTGRES_SOCKET:socket,ACCESS_LOCAL_POSTGRES_PORT:'55441',ACCESS_LOCAL_POSTGRES_DATABASE:'access_lf2',ACCESS_LOCAL_POSTGRES_ROLE:'lf2_runtime'},fetchImpl);
  try {
   const post=(path:string,body:unknown,cookie?:string)=>new Request(origin+path,{method:'POST',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body)});
   const request=await handleRequestMagicLink(post('/api/auth/request-magic-link',{email:'lf2@example.test'}),runtime);assert.equal(request.status,202);
   const pkce=request.headers.get('set-cookie')!.split(';')[0]!;assert.match(pkce,/^__Host-trama_access_pkce=/);assert.match(request.headers.get('set-cookie')!,/HttpOnly; Secure/);
   const unknown=await handleRequestMagicLink(post('/api/auth/request-magic-link',{email:'unknown@example.test'}),runtime);assert.equal(unknown.status,202);assert.equal(seen.filter(x=>x==='/auth/v1/otp').length,1);
   const bad=await handleMagicLinkCallback(new Request(origin+'/auth/confirm?code=one&code=two',{headers:{cookie:pkce}}),runtime);assert.match(bad.headers.get('location')!,/auth=invalid/);
   const good=await handleMagicLinkCallback(new Request(origin+'/auth/confirm?code=synthetic-code',{headers:{cookie:pkce}}),runtime);assert.equal(good.status,303);assert.equal(good.headers.get('location'),origin+'/');
   const session=good.headers.getSetCookie().find(s=>s.startsWith('__Host-trama_access_session='))!;assert.match(session,/HttpOnly; Secure/);const cookie=session.split(';')[0]!;const secret=cookie.split('=')[1]!;
   assert.ok(await runtime.sessionStore.findByDigest(sha256SessionSecret(secret)));assert.equal(await runtime.sessionStore.findByDigest(secret),null);
   const launch=await handleLaunch(post('/api/launch',{applicationKey:'DOCENTE_OS'},cookie),runtime);assert.equal(launch.status,409);assert.deepEqual(await launch.json(),{status:'NOT_FEDERATED'});
   const logout=await handleLogout(post('/api/auth/logout',{},cookie),runtime);assert.equal(logout.status,204);assert.ok((await runtime.sessionStore.findByDigest(sha256SessionSecret(secret)))?.revokedAt);assert.equal((await handleLaunch(post('/api/launch',{applicationKey:'DOCENTE_OS'},cookie),runtime)).status,401);
   subject='wrong-subject';const denied=await handleMagicLinkCallback(new Request(origin+'/auth/confirm?code=synthetic-wrong',{headers:{cookie:pkce}}),runtime);assert.match(denied.headers.get('location')!,/auth=denied/);assert.equal(denied.headers.getSetCookie().some(s=>s.startsWith('__Host-trama_access_session=')),false);
  } finally {await runtime.close?.();}
 });
} else if (phase === 'locked') {
 test('query timeout and abort while database is locked',async()=>{
  const before=performance.now();
  await assert.rejects(repo.findAliasByEmail('lf2@example.test'),{message:'ACCESS_STORE_UNAVAILABLE'});
  assert.ok(performance.now()-before<5000);
  const c=new AbortController();const start=performance.now();const task=repo.findAliasByEmail('lf2@example.test',{signal:c.signal});setTimeout(()=>c.abort(),100);
  await assert.rejects(task,{name:'AbortError'});assert.ok(performance.now()-start<1000);
 });
 test('bounded admission and cancellation of queued work',async()=>{
  // Isolate capacity from the preceding cancelled query, whose cleanup may still be pending.
  const isolated=createLocalPostgresStore({socket,port:55441,database:'access_lf2',role:'lf2_runtime'});
  const other=new SupabaseIdentityRepository(isolated.client);
  try {
   const controllers=Array.from({length:16},()=>new AbortController());
   const tasks=controllers.map(c=>other.findAliasByEmail('lf2@example.test',{signal:c.signal}));
   const settled=Promise.allSettled(tasks);
   await new Promise(r=>setTimeout(r,50));const before=performance.now();
   await assert.rejects(other.findAliasByEmail('lf2@example.test'),{message:'ACCESS_STORE_UNAVAILABLE'});
   assert.ok(performance.now()-before<500);
   controllers.forEach(c=>c.abort());const results=await settled;
   assert.equal(results.filter(x=>x.status==='rejected'&&x.reason.name==='AbortError').length,16);
   // The server lock is released by the qualification harness. Reuse this same pool.
   const deadline=performance.now()+12000;let recovered=false;
   while(performance.now()<deadline){try{recovered=(await other.findAliasByEmail('lf2@example.test'))?.aliasId==='lf2-a';if(recovered)break;}catch{}await new Promise(r=>setTimeout(r,100));}
   assert.equal(recovered,true);
  } finally {await isolated.close();}
 });
} else if (phase === 'recovered') {
 test('fresh pool supports a normal request; after close it denies',async()=>{assert.equal((await repo.findAliasByEmail('lf2@example.test'))?.aliasId,'lf2-a');await local.close();await assert.rejects(repo.findAliasByEmail('lf2@example.test'),{message:'ACCESS_STORE_UNAVAILABLE'});});
} else if (phase === 'down') {
 test('database unavailable: no silent memory fallback',async()=>{await assert.rejects(store.findByDigest(key),{message:'ACCESS_STORE_UNAVAILABLE'});});
} else if (phase === 'restart') {
 test('revocation survives restart',async()=>{assert.ok((await store.findByDigest(key))?.revokedAt);});
 test('limits survive restart',async()=>{const l=new SupabaseRateLimiter(client());assert.equal((await l.consume({scope:'OTP_REQUEST',keyDigest:'lf2-OTP_REQUEST',now})).allowed,false);});
}
