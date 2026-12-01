// Isolated PostgreSQL lab only: synthetic identities and signed mock IdP responses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { Pool } from 'pg';
import { createAccessRuntime } from '../src/server/runtime.ts';
import { createLocalPostgresStore } from '../src/infrastructure/postgres/local-postgres.ts';
import { OidcTransactionStore } from '../src/infrastructure/oidc/oidc-transaction-store.ts';
import { handleOidcStart,handleOidcCallback } from '../src/server/handlers/oidc.ts';
import { handleOidcBackchannelLogout } from '../src/server/handlers/oidc-logout.ts';
import { handleLogout } from '../src/server/handlers/logout.ts';
import { sha256SessionSecret } from '../src/domain/session-service.ts';
import { origin,issuer,clientId,provider,signFixtureJwt } from './fixtures/oidc-provider.ts';
const socket=process.env.LF3B_SOCKET!;const port=Number(process.env.LF3B_PORT);const database='access_lf3b',role='lf3b_runtime';
const cfg={socket,port,database,role};const random=()=>randomBytes(32).toString('base64url');const sha=(v:string)=>createHash('sha256').update(v).digest('hex');
const phase=process.env.LF3B_PHASE;
if(phase==='concurrency')test('real PostgreSQL atomically limits admission and consumes one transaction only',async()=>{
 const raw=new Pool({host:socket,port,database,user:role,max:8});
 const local=createLocalPostgresStore(cfg); const store=new OidcTransactionStore(local.client);
 try{
 const inputs=Array.from({length:28},()=>({state:random(),nonce:random(),verifier:random(),binding:random()}));
 const decisions=await Promise.all(inputs.map(async t=>(await raw.query('SELECT public.access_oidc_transaction_create($1,$2,$3,$4) AS ok',[sha(t.state),sha(t.binding),t.nonce,t.verifier])).rows[0].ok));
 assert.equal(decisions.filter(Boolean).length,20);const first=inputs[decisions.indexOf(true)]!;
 assert.equal(await store.consume(first.state,random()),null);
 const consumed=await Promise.all(Array.from({length:12},()=>store.consume(first.state,first.binding)));assert.equal(consumed.filter(Boolean).length,1);assert.deepEqual(consumed.find(Boolean),{state:first.state,nonce:first.nonce,verifier:first.verifier});
 assert.equal(await store.consume(first.state,first.binding),null);
 for(let i=0;i<inputs.length;i++) if(decisions[i]&&inputs[i]!==first) assert.ok(await store.consume(inputs[i]!.state,inputs[i]!.binding));
 await assert.rejects(raw.query('SELECT nonce FROM trama_access_private.oidc_transactions'));
 await assert.rejects(raw.query('SELECT public.access_claim_pilot($1)',['pilot@example.test']));
 }finally{await local.close();await raw.end();}
});
if(phase==='http')test('OIDC routes exercise real local SQL and signed fixture tokens; session survives store reopening and is revoked',async()=>{
 const p=provider();
 const env:NodeJS.ProcessEnv={NODE_ENV:'production',ACCESS_PROVIDER_KIND:'oidc',ACCESS_STORE_KIND:'postgres',ACCESS_ORIGIN:origin,ACCESS_OIDC_ISSUER:issuer,ACCESS_OIDC_CLIENT_ID:clientId,ACCESS_LOCAL_POSTGRES_SOCKET:socket,ACCESS_LOCAL_POSTGRES_PORT:String(port),ACCESS_LOCAL_POSTGRES_DATABASE:database,ACCESS_LOCAL_POSTGRES_ROLE:role};
 let runtime=createAccessRuntime(env,p.fetchImpl);
 try {
  const start=await handleOidcStart(new Request(origin+'/api/auth/oidc/start',{method:'POST',headers:{Origin:origin}}),runtime);assert.equal(start.status,303);const target=new URL(start.headers.get('location')!);assert.equal(target.origin,new URL(issuer).origin);p.setNonce(target.searchParams.get('nonce')!);const binding=start.headers.getSetCookie().find(v=>v.startsWith('__Host-trama_access_oidc='))!.split(';')[0]!;
  const req=()=>new Request(`${origin}/auth/oidc/callback?code=synthetic-code&state=${target.searchParams.get('state')}`,{headers:{Cookie:binding}});
  const responses=await Promise.all([handleOidcCallback(req(),runtime),handleOidcCallback(req(),runtime)]);const authorized=responses.filter(r=>r.headers.get('location')===origin+'/');assert.equal(authorized.length,1);assert.equal(p.calls,1);
  const session=authorized[0]!.headers.getSetCookie().find(v=>v.startsWith('__Host-trama_access_session='))!.split(';')[0]!;const secret=session.split('=')[1]!;const digest=sha256SessionSecret(secret);assert.equal((await runtime.sessionStore.findByDigest(digest))?.authMethod,'OIDC_AUTH_CODE');
  await runtime.close?.();runtime=createAccessRuntime(env,p.fetchImpl);assert.equal((await runtime.sessionStore.findByDigest(digest))?.providerSubject,'synthetic-subject');
  const logout=await handleLogout(new Request(origin+'/api/auth/logout',{method:'POST',headers:{Origin:origin,Cookie:session}}),runtime);assert.equal(logout.status,303);assert.equal(new URL(logout.headers.get('location')!).pathname,new URL(issuer+'/logout').pathname);assert.ok((await runtime.sessionStore.findByDigest(digest))?.revokedAt);assert.match((await handleOidcCallback(req(),runtime)).headers.get('location')??'',/auth=invalid/);
 } finally {await runtime.close?.();}
});

if(phase==='revocation')test('real PostgreSQL revokes all correlated sessions, preserves other issuers and sids, and rejects racing creation',async()=>{
 const raw=new Pool({host:socket,port,database,user:role,max:8});
 const env:NodeJS.ProcessEnv={NODE_ENV:'production',ACCESS_PROVIDER_KIND:'oidc',ACCESS_STORE_KIND:'postgres',ACCESS_ORIGIN:origin,ACCESS_OIDC_ISSUER:issuer,ACCESS_OIDC_CLIENT_ID:clientId,ACCESS_LOCAL_POSTGRES_SOCKET:socket,ACCESS_LOCAL_POSTGRES_PORT:String(port),ACCESS_LOCAL_POSTGRES_DATABASE:database,ACCESS_LOCAL_POSTGRES_ROLE:role};
 const runtime=createAccessRuntime(env,provider().fetchImpl);
 const create=async(sid:string,iss=issuer)=>{const at=new Date();const digest=sha(random());await runtime.sessionStore.create({sessionDigest:digest,principalId:'lf3b-p',contextId:'lf3b-c',aliasId:'lf3b-a',providerIssuer:iss,providerSubject:'synthetic-subject',providerSessionDigest:sha(sid),createdAt:at,absoluteExpiresAt:new Date(+at+600000),authMethod:'OIDC_AUTH_CODE',lastEntitlementCheckAt:at});return digest;};
 const notify=(sid:string)=>{const now=Math.floor(Date.now()/1000);const token=signFixtureJwt({iss:issuer,aud:clientId,iat:now,exp:now+60,jti:'synthetic-notice',sid,events:{'http://schemas.openid.net/event/backchannel-logout':{}}});return handleOidcBackchannelLogout(new Request(origin+'/auth/oidc/backchannel-logout',{method:'POST',body:new URLSearchParams({logout_token:token})}),runtime);};
 try{
 const a=await create('revoke-sid'),b=await create('revoke-sid'),c=await create('other-sid'),d=await create('revoke-sid','https://other.example.test');
 assert.equal((await notify('revoke-sid')).status,200);const first=(await runtime.sessionStore.findByDigest(a))?.revokedAt;assert.ok(first);assert.ok((await runtime.sessionStore.findByDigest(b))?.revokedAt);assert.equal((await runtime.sessionStore.findByDigest(c))?.revokedAt,undefined);assert.equal((await runtime.sessionStore.findByDigest(d))?.revokedAt,undefined);
 assert.equal((await notify('revoke-sid')).status,200);assert.deepEqual((await runtime.sessionStore.findByDigest(a))?.revokedAt,first);await assert.rejects(create('revoke-sid'));
 // A revocation racing issuance must leave no active session regardless of ordering.
 const race=await Promise.allSettled([create('racing-sid'),notify('racing-sid')]);assert.equal(race[1].status,'fulfilled');if(race[1].status==='fulfilled')assert.equal(race[1].value.status,200);if(race[0].status==='fulfilled')assert.ok((await runtime.sessionStore.findByDigest(race[0].value))?.revokedAt);await assert.rejects(create('racing-sid'));
 await assert.rejects(raw.query('SELECT * FROM trama_access_private.oidc_revocations'));
 }finally{await runtime.close?.();await raw.end();}
});
