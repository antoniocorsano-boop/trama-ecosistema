import test from 'node:test';
import assert from 'node:assert/strict';
import { createOidcClient, loadOidcConfig } from '../src/infrastructure/oidc/oidc-client.ts';
import { oidcSessionDigest } from '../src/infrastructure/oidc/oidc-session-id.ts';
import { issuer,origin,clientId,provider } from './fixtures/oidc-provider.ts';
const cfg = {issuer,clientId,origin};
function callback(state:string, code='synthetic-code'){return new URL(`${origin}/auth/oidc/callback?code=${code}&state=${state}`)}

test('OIDC configuration strictly requires HTTPS, exact origin and explicit client ID',()=>{
  assert.deepEqual(loadOidcConfig({ACCESS_OIDC_ISSUER:issuer,ACCESS_OIDC_CLIENT_ID:clientId},origin),cfg);
  for(const [badIssuer,badOrigin] of [['http://identity.example.test',origin],[issuer+'?x=1',origin],[issuer,'https://access.example.test/path'],[issuer,'http://access.example.test'],['https://user:pass@identity.example.test',origin]]) assert.throws(()=>loadOidcConfig({ACCESS_OIDC_ISSUER:badIssuer,ACCESS_OIDC_CLIENT_ID:clientId},badOrigin));
});
test('verified OIDC returns only identity; state, nonce and verifier are random and PKCE is S256',async()=>{
  const p=provider(),client=await createOidcClient(cfg,p.fetchImpl); const a=await client.begin(),b=await client.begin();
  assert.notEqual(a.transaction.state,b.transaction.state);assert.notEqual(a.transaction.nonce,b.transaction.nonce);assert.notEqual(a.transaction.verifier,b.transaction.verifier);
  assert.equal(a.url.searchParams.get('code_challenge_method'),'S256');assert.equal(a.url.searchParams.get('redirect_uri'),origin+'/auth/oidc/callback');assert.equal(a.url.searchParams.get('prompt'),'login');
  p.setNonce(a.transaction.nonce);
  assert.deepEqual(await client.complete(callback(a.transaction.state),a.transaction),{issuer,subject:'synthetic-subject',verifiedEmail:'pilot@example.test',providerSessionDigest:oidcSessionDigest('synthetic-sid')});assert.equal(p.verifier,a.transaction.verifier);
});
for(const [name,opts] of Object.entries({signature:{corrupt:true},issuer:{claims:{iss:'https://wrong.example.test'}},audience:{claims:{aud:'wrong-client'}},nonce:{claims:{nonce:'wrong'}},expired:{claims:{exp:1}},unverifiedEmail:{claims:{email_verified:false}},missingSid:{claims:{sid:undefined}},redirect:{redirect:true}})) test(`OIDC rejects ${name}`,async()=>{
  const p=provider(opts),client=await createOidcClient(cfg,p.fetchImpl),a=await client.begin();p.setNonce(a.transaction.nonce);await assert.rejects(client.complete(callback(a.transaction.state),a.transaction));
});
test('wrong state, duplicate code, and foreign callback fail before token request',async()=>{
  const p=provider(),client=await createOidcClient(cfg,p.fetchImpl),a=await client.begin();
  for(const url of [callback('wrong'),new URL(callback(a.transaction.state)+'&code=duplicate'),new URL(`https://wrong.example.test/auth/oidc/callback?code=x&state=${a.transaction.state}`)]) await assert.rejects(client.complete(url,a.transaction));assert.equal(p.calls,0);
});
test('discovery rejects other origin, absent PKCE support and issuer mismatch',async()=>{
  for(const metadata of [{token_endpoint:'https://wrong.example.test/token'},{code_challenge_methods_supported:['plain']},{issuer:'https://wrong.example.test'}]) await assert.rejects(createOidcClient(cfg,provider({metadata}).fetchImpl));
});

 test('canonical issuer contract excludes origin without slash and preserves exact issuer spelling',()=>{
 const base='https://identity.example.test';
 assert.throws(()=>loadOidcConfig({ACCESS_OIDC_ISSUER:base,ACCESS_OIDC_CLIENT_ID:clientId},origin));
 assert.equal(loadOidcConfig({ACCESS_OIDC_ISSUER:base+'/',ACCESS_OIDC_CLIENT_ID:clientId},origin).issuer,base+'/');
 assert.equal(loadOidcConfig({ACCESS_OIDC_ISSUER:issuer,ACCESS_OIDC_CLIENT_ID:clientId},origin).issuer,issuer);
});
