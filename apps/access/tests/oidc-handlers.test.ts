import test from 'node:test';
import assert from 'node:assert/strict';
import { InMemoryIdentityRepository } from '../src/testing/in-memory-identity-repository.ts';
import { InMemorySessionStore } from '../src/testing/in-memory-session-store.ts';
import { InMemoryRateLimiter } from '../src/testing/in-memory-rate-limiter.ts';
import { FakeAuthProvider } from '../src/testing/fake-auth-provider.ts';
import { APPLICATION_REGISTRY } from '../src/config/application-registry.ts';
import { loadAccessConfig } from '../src/config/access-config.ts';
import type { AccessRuntime } from '../src/server/runtime.ts';
import { handleOidcStart,handleOidcCallback } from '../src/server/handlers/oidc.ts';
import { handleRequestMagicLink } from '../src/server/handlers/request-magic-link.ts';
import { handleMagicLinkCallback } from '../src/server/handlers/magic-link-callback.ts';
import { handleLogout } from '../src/server/handlers/logout.ts';
import { handleLaunch } from '../src/server/handlers/launch.ts';
import { sessionMatchesProvider } from '../src/domain/session-service.ts';
import type { OidcTransaction } from '../src/infrastructure/oidc/oidc-client.ts';
const origin='https://access.example.test',issuer='https://identity.example.test/realms/trama';
const txn={state:'a'.repeat(43),nonce:'b'.repeat(43),verifier:'c'.repeat(43)};
function fixture(opts:{subject?:string;entitlement?:boolean;tokenFailure?:boolean;storeFailure?:boolean}={}){
 const store=new InMemorySessionStore(); let completeCalls=0, discoveryCalls=0, bound:string|undefined, saved:OidcTransaction|undefined;
 const runtime:AccessRuntime={config:{origin,providerKind:'oidc',storeKind:'postgres',sessionTtlSeconds:600,nodeEnv:'test'},
 identityRepository:new InMemoryIdentityRepository({principals:[{principalId:'p',status:'ACTIVE'}],aliases:[{aliasId:'a',principalId:'p',kind:'EMAIL',normalizedValue:'pilot@example.test',status:'ACTIVE',providerIssuer:issuer,providerSubject:'sub',pilotAllowed:true}],contexts:[{contextId:'c',principalId:'p',contextType:'INSTITUTION',institutionRef:'synthetic',status:'ACTIVE'}],entitlements:opts.entitlement===false?[]:[{entitlementId:'e',principalId:'p',contextId:'c',applicationKey:'DOCENTE_OS',entitlementKey:'USE',status:'ACTIVE',validFrom:new Date('2026-01-01')}] }),sessionStore:store,rateLimiter:new InMemoryRateLimiter(),authProvider:new FakeAuthProvider({issuer,subject:'sub',email:'pilot@example.test',otp:'unused'}),applicationRegistry:APPLICATION_REGISTRY,now:()=>new Date('2026-12-01T00:00:00Z'),
 oidc:{getClient:async()=>{discoveryCalls++;return {endSessionUrl:()=>new URL(issuer+'/logout'),begin:async()=>({url:new URL(`${issuer}/auth?state=${txn.state}`),transaction:txn}),complete:async()=>{completeCalls++;if(opts.tokenFailure)throw new Error('test token failure');return {issuer,subject:opts.subject??'sub',verifiedEmail:'pilot@example.test',providerSessionDigest:'a'.repeat(64)};}}},transactions:{create:async(t,b)=>{if(opts.storeFailure)throw new Error('test store outage');saved=t;bound=b;return true;},consume:async(s,b)=>{if(opts.storeFailure)throw new Error('test store outage');if(saved?.state!==s||bound!==b)return null;const t=saved;saved=undefined;bound=undefined;return t;}}}};
 return {runtime,store,get completeCalls(){return completeCalls},get discoveryCalls(){return discoveryCalls}};
}
const start=(r:AccessRuntime,from=origin)=>handleOidcStart(new Request(origin+'/api/auth/oidc/start',{method:'POST',headers:{Origin:from}}),r);
const cb=(r:AccessRuntime,cookie:string,state=txn.state,extra='')=>handleOidcCallback(new Request(`${origin}/auth/oidc/callback?code=synthetic-code&state=${state}${extra}`,{headers:{Cookie:cookie}}),r);
function pair(response:Response,name:string){const s=response.headers.getSetCookie().find(c=>c.startsWith(name+'='));assert.ok(s);return s.split(';')[0]!;}
test('OIDC requires explicit postgres store; never memory or Supabase store',()=>{for(const kind of ['memory','supabase','disabled'])assert.throws(()=>loadAccessConfig({NODE_ENV:'test',ACCESS_PROVIDER_KIND:'oidc',ACCESS_STORE_KIND:kind}));assert.equal(loadAccessConfig({NODE_ENV:'test',ACCESS_PROVIDER_KIND:'oidc',ACCESS_STORE_KIND:'postgres'}).providerKind,'oidc');});
test('governed OIDC session, one-time callback, secure cookie and local logout',async()=>{const f=fixture(),s=await start(f.runtime);assert.equal(s.status,303);assert.match(s.headers.get('set-cookie')??'',/HttpOnly; Secure; SameSite=Lax/);assert.equal(s.headers.get('cache-control'),'no-store');const cookie=pair(s,'__Host-trama_access_oidc');const res=await cb(f.runtime,cookie);assert.equal(res.headers.get('location'),origin+'/');const session=pair(res,'__Host-trama_access_session');assert.equal(f.store.records.length,1);assert.equal(f.store.records[0]?.authMethod,'OIDC_AUTH_CODE');assert.equal(sessionMatchesProvider(f.store.records[0]!,'supabase'),false);assert.equal(sessionMatchesProvider({...f.store.records[0]!,authMethod:'EMAIL_MAGIC_LINK'},'oidc'),false);assert.equal(f.completeCalls,1);assert.match((await cb(f.runtime,cookie)).headers.get('location')??'',/auth=invalid/);assert.equal(f.completeCalls,1);const launch=()=>handleLaunch(new Request(origin+'/api/launch',{method:'POST',headers:{Origin:origin,Cookie:session,'Content-Type':'application/json'},body:JSON.stringify({applicationKey:'DOCENTE_OS'})}),f.runtime);assert.notEqual((await launch()).status,401);const logout=await handleLogout(new Request(origin+'/api/auth/logout',{method:'POST',headers:{Origin:origin,Cookie:session}}),f.runtime);assert.equal(logout.status,303);assert.equal(logout.headers.get('location'),issuer+'/logout');assert.equal((await launch()).status,401);});
test('wrong browser binding and duplicate callback do not reach provider or consume original transaction',async()=>{const f=fixture(),cookie=pair(await start(f.runtime),'__Host-trama_access_oidc');for(const [c,extra] of [['__Host-trama_access_oidc='+ 'z'.repeat(43),''],[cookie,'&code=duplicate'],[cookie+'; '+cookie,'']])assert.match((await cb(f.runtime,c,txn.state,extra)).headers.get('location')??'',/auth=invalid/);assert.equal(f.completeCalls,0);assert.equal((await cb(f.runtime,cookie)).headers.get('location'),origin+'/');});
for(const [name,opts] of Object.entries({wrongSubject:{subject:'wrong'},noEntitlement:{entitlement:false},invalidToken:{tokenFailure:true}}))test(`denies ${name} without issuing session and consumes transaction`,async()=>{const f=fixture(opts),cookie=pair(await start(f.runtime),'__Host-trama_access_oidc');const res=await cb(f.runtime,cookie);assert.match(res.headers.get('location')??'',/auth=(denied|invalid)/);assert.equal(f.store.records.length,0);assert.doesNotMatch(res.headers.get('set-cookie')??'',/__Host-trama_access_session/);await cb(f.runtime,cookie);assert.equal(f.completeCalls,1);});
test('provider selection, cross-origin rejection and database failure fail closed',async()=>{const f=fixture({storeFailure:true});assert.equal((await start(f.runtime,'https://foreign.example.test')).status,403);assert.equal(f.discoveryCalls,0);assert.equal((await handleRequestMagicLink(new Request(origin+'/api/auth/request-magic-link',{method:'POST'}),f.runtime)).status,404);assert.equal((await handleMagicLinkCallback(new Request(origin+'/auth/confirm'),f.runtime)).status,404);assert.match((await start(f.runtime)).headers.get('location')??'',/auth=unavailable/);assert.equal(f.store.records.length,0);});

test('lost OIDC revocation is bounded by an absolute ten-minute lifetime without renewal',async()=>{
 const f=fixture();let clock=new Date('2026-12-01T00:00:00Z');f.runtime.now=()=>clock;
 const binding=pair(await start(f.runtime),'__Host-trama_access_oidc');
 const response=await cb(f.runtime,binding);const session=pair(response,'__Host-trama_access_session');
 assert.match(response.headers.getSetCookie().find(c=>c.startsWith('__Host-trama_access_session='))??'',/Max-Age=600;/);
 const record=f.store.records[0]!;assert.equal(+record.absoluteExpiresAt-+record.createdAt,600_000);
 const launch=()=>handleLaunch(new Request(origin+'/api/launch',{method:'POST',headers:{Origin:origin,Cookie:session,'Content-Type':'application/json'},body:JSON.stringify({applicationKey:'DOCENTE_OS'})}),f.runtime);
 clock=new Date(+record.createdAt+599_999);assert.equal((await launch()).status,409);
 assert.equal(+record.absoluteExpiresAt-+record.createdAt,600_000);
 clock=new Date(+record.createdAt+600_000);assert.equal((await launch()).status,401);
 clock=new Date(+record.createdAt+600_001);assert.equal((await launch()).status,401);
 assert.equal(f.completeCalls,1);
});
test('rejects pre-policy eight-hour OIDC record and fails closed at expiry during authorization',async()=>{
 const f=fixture();let clock=new Date('2026-12-01T00:00:00Z');f.runtime.now=()=>clock;
 const binding=pair(await start(f.runtime),'__Host-trama_access_oidc');const session=pair(await cb(f.runtime,binding),'__Host-trama_access_session');
 const record=f.store.records[0]!;
 const launch=()=>handleLaunch(new Request(origin+'/api/launch',{method:'POST',headers:{Origin:origin,Cookie:session,'Content-Type':'application/json'},body:JSON.stringify({applicationKey:'DOCENTE_OS'})}),f.runtime);
 record.absoluteExpiresAt=new Date(+record.createdAt+28_800_000);assert.equal((await launch()).status,401);
 record.absoluteExpiresAt=new Date(+record.createdAt+600_000);clock=new Date(+record.createdAt+599_999);
 const list=f.runtime.identityRepository.listEntitlements.bind(f.runtime.identityRepository);
 f.runtime.identityRepository.listEntitlements=async(...args)=>{const entries=await list(...args);clock=new Date(+record.createdAt+600_000);return entries;};
 assert.equal((await launch()).status,401);
});


test('OIDC discovery failure at callback is unavailable, consumes transaction and never issues a session',async()=>{
 const f=fixture(),cookie=pair(await start(f.runtime),'__Host-trama_access_oidc');
 const oidc=f.runtime.oidc!;
 const getClient=oidc.getClient;
 let attempts=0;
 oidc.getClient=async()=>{attempts++;throw new Error('synthetic discovery outage');};
 const response=await cb(f.runtime,cookie);
 assert.equal(response.headers.get('location'),origin+'/?auth=unavailable');
 assert.equal(f.store.records.length,0);assert.equal(f.completeCalls,0);
 assert.doesNotMatch(response.headers.get('set-cookie')??'',/__Host-trama_access_session/);
 assert.match(response.headers.get('set-cookie')??'',/__Host-trama_access_oidc=; Path=\/; Max-Age=0/);
 assert.equal(attempts,1);
 oidc.getClient=getClient;
 assert.equal((await cb(f.runtime,cookie)).headers.get('location'),origin+'/?auth=invalid');
 assert.equal(f.completeCalls,0);assert.equal(f.store.records.length,0);
});
test('OIDC token exchange failure remains invalid and consumes transaction',async()=>{
 const f=fixture({tokenFailure:true}),cookie=pair(await start(f.runtime),'__Host-trama_access_oidc');
 assert.equal((await cb(f.runtime,cookie)).headers.get('location'),origin+'/?auth=invalid');
 assert.equal(f.completeCalls,1);assert.equal(f.store.records.length,0);
 assert.equal((await cb(f.runtime,cookie)).headers.get('location'),origin+'/?auth=invalid');
 assert.equal(f.completeCalls,1);
});
