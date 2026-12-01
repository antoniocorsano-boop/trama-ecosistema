import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { OidcTransactionStore } from '../src/infrastructure/oidc/oidc-transaction-store.ts';
import type { SupabaseRpcClientLike } from '../src/infrastructure/supabase/supabase-rpc.ts';
const state='a'.repeat(43), nonce='b'.repeat(43), verifier='c'.repeat(43), binding='d'.repeat(43);
const hash=(v:string)=>createHash('sha256').update(v).digest('hex');
function fixture(data:unknown,error: {message:string}|null=null){
 const calls:unknown[]=[];
 const client={rpc(name:string,params:unknown){calls.push([name,params]);return {then(resolve:(v:unknown)=>unknown){return Promise.resolve({data,error}).then(resolve);}}}} as unknown as SupabaseRpcClientLike;
 return {calls,store:new OidcTransactionStore(client)};
}
test('transaction creation persists digests, ephemeral nonce/verifier, never browser secret or raw state',async()=>{
 const f=fixture(true);assert.equal(await f.store.create({state,nonce,verifier},binding),true);
 assert.deepEqual(f.calls,[['access_oidc_transaction_create',{p_state_digest:hash(state),p_binding_digest:hash(binding),p_nonce:nonce,p_verifier:verifier}]]);
});
test('one atomic consume call returns only the expected transaction or null',async()=>{
 const f=fixture({nonce,verifier});assert.deepEqual(await f.store.consume(state,binding),{state,nonce,verifier});
 assert.deepEqual(f.calls,[['access_oidc_transaction_consume',{p_state_digest:hash(state),p_binding_digest:hash(binding)}]]);
 assert.equal(await fixture(null).store.consume(state,binding),null);
});
test('invalid inputs never reach SQL; malformed results and store errors fail closed',async()=>{
 const f=fixture(true);await assert.rejects(f.store.create({state:'bad',nonce,verifier},binding));await assert.rejects(f.store.consume(state,'bad'));assert.deepEqual(f.calls,[]);
 await assert.rejects(fixture({nonce:'bad',verifier}).store.consume(state,binding));await assert.rejects(fixture(null,{message:'private error'}).store.consume(state,binding),/ACCESS_STORE_UNAVAILABLE/);
 await assert.rejects(fixture('true').store.create({state,nonce,verifier},binding));
});
