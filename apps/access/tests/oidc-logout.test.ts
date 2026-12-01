import test from 'node:test';
import assert from 'node:assert/strict';
import { createOidcLogoutVerifier, oidcSessionDigest } from '../src/infrastructure/oidc/oidc-logout.ts';
import { issuer,origin,clientId,provider,signFixtureJwt } from './fixtures/oidc-provider.ts';
const config={issuer,origin,clientId};
const event='http://schemas.openid.net/event/backchannel-logout';
const now=Math.floor(Date.now()/1000);
const claims={iss:issuer,aud:clientId,iat:now,exp:now+60,jti:'synthetic-jti',sid:'synthetic-sid',events:{[event]:{}}};
test('valid signed logout token returns only issuer and digest',async()=>{
 const verify=await createOidcLogoutVerifier(config,provider().fetchImpl);
 assert.deepEqual(await verify(signFixtureJwt(claims)),{issuer,sessionDigest:oidcSessionDigest('synthetic-sid')});
});
for(const [name,change] of Object.entries({issuer:{iss:'https://wrong.example.test'},audience:{aud:'other'},expired:{exp:now-120},future:{iat:now+120},stale:{iat:now-600},nonce:{nonce:'not-allowed'},missingSid:{sid:undefined},missingJti:{jti:undefined},missingExp:{exp:undefined},missingEvent:{events:{}},invalidEvent:{events:{[event]:[]}}}))test('rejects '+name,async()=>{
 const verify=await createOidcLogoutVerifier(config,provider().fetchImpl);await assert.rejects(verify(signFixtureJwt({...claims,...change})));
});
test('rejects corrupted signature and malformed token',async()=>{const verify=await createOidcLogoutVerifier(config,provider().fetchImpl);await assert.rejects(verify(signFixtureJwt(claims,true)));await assert.rejects(verify('invalid'));});

import { createOidcClient } from '../src/infrastructure/oidc/oidc-client.ts';
import { handleOidcBackchannelLogout } from '../src/server/handlers/oidc-logout.ts';
import type { AccessRuntime } from '../src/server/runtime.ts';
test('RP logout uses only configured client and fixed return URL, no token hint',async()=>{
 const client=await createOidcClient(config,provider().fetchImpl);const url=client.endSessionUrl!();
 assert.equal(url.origin,new URL(issuer).origin);assert.equal(url.pathname,new URL(issuer+'/logout').pathname);
 assert.equal(url.searchParams.get('client_id'),clientId);assert.equal(url.searchParams.get('post_logout_redirect_uri'),origin+'/');assert.equal(url.searchParams.has('id_token_hint'),false);
 await assert.rejects(createOidcClient(config,provider({metadata:{end_session_endpoint:'https://foreign.example.test/logout'}}).fetchImpl));
});
test('backchannel accepts only signed form notification, no cookie or Origin required; replay idempotency is delegated to SQL',async()=>{
 let calls=0;const verify=await createOidcLogoutVerifier(config,provider().fetchImpl);
 const runtime={config:{providerKind:'oidc'},oidc:{verifyLogout:verify,revokeProviderSession:async(value:unknown)=>{assert.deepEqual(value,{issuer,sessionDigest:oidcSessionDigest('synthetic-sid')});calls++;}}} as unknown as AccessRuntime;
 const token=signFixtureJwt(claims);
 const request=(body:string,type='application/x-www-form-urlencoded')=>new Request(origin+'/auth/oidc/backchannel-logout',{method:'POST',headers:{'Content-Type':type},body});
 for(const body of ['','logout_token=x','logout_token='+token+'&logout_token='+token,'logout_token='+signFixtureJwt(claims,true),'x'.repeat(17000)])assert.equal((await handleOidcBackchannelLogout(request(body),runtime)).status,400);
 assert.equal((await handleOidcBackchannelLogout(request('logout_token='+token,'application/json'),runtime)).status,400);assert.equal(calls,0);
 for(let i=0;i<2;i++)assert.equal((await handleOidcBackchannelLogout(request('logout_token='+token),runtime)).status,200);assert.equal(calls,2);
 runtime.oidc!.revokeProviderSession=async()=>{throw new Error('test store unavailable');};assert.equal((await handleOidcBackchannelLogout(request('logout_token='+token),runtime)).status,400);
});
