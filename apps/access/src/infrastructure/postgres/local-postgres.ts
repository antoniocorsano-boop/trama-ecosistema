import { Pool, type PoolClient } from 'pg';
import type { SupabaseRpcClientLike, SupabaseRpcQueryLike } from '../supabase/supabase-rpc.ts';

const specs: Record<string,readonly [string,string][]> = Object.freeze({
 access_find_alias_by_email:[['p_normalized_email','text']],
 access_find_alias_by_external_identity:[['p_provider_issuer','text'],['p_provider_subject','text']],
 access_get_alias:[['p_alias_id','text']],access_get_principal:[['p_principal_id','text']],
 access_list_active_contexts:[['p_principal_id','text']],
 access_list_entitlements:[['p_principal_id','text'],['p_context_id','text'],['p_at','timestamptz']],
 access_session_create:[['p_session_digest','text'],['p_principal_id','text'],['p_context_id','text'],['p_alias_id','text'],['p_provider_issuer','text'],['p_provider_subject','text'],['p_created_at','timestamptz'],['p_absolute_expires_at','timestamptz'],['p_revoked_at','timestamptz'],['p_auth_method','text'],['p_last_entitlement_check_at','timestamptz']],
 access_oidc_session_create:[['p_session_digest','text'],['p_principal_id','text'],['p_context_id','text'],['p_alias_id','text'],['p_provider_issuer','text'],['p_provider_subject','text'],['p_created_at','timestamptz'],['p_absolute_expires_at','timestamptz'],['p_revoked_at','timestamptz'],['p_auth_method','text'],['p_last_entitlement_check_at','timestamptz'],['p_provider_session_digest','text']],
 access_oidc_session_revoke:[['p_issuer','text'],['p_provider_session_digest','text']],
 access_session_find:[['p_session_digest','text']],access_session_revoke:[['p_session_digest','text'],['p_revoked_at','timestamptz']],
 access_oidc_transaction_create:[['p_state_digest','text'],['p_binding_digest','text'],['p_nonce','text'],['p_verifier','text']],
 access_oidc_transaction_consume:[['p_state_digest','text'],['p_binding_digest','text']],
 access_rate_limit_consume:[['p_scope','text'],['p_key_digest','text'],['p_limit','integer'],['p_window_seconds','integer']],
});
type Result<T> = { data: T; error: { message: string } | null };
const failure = <T>(): Result<T> => ({data: null as T, error: {message:'RPC_FAILED'}});
const abortError = () => new DOMException('Aborted','AbortError');
export interface LocalPostgresConfig { socket: string; port: number; database: string; role: string }
export function loadLocalPostgresConfig(env: NodeJS.ProcessEnv): LocalPostgresConfig {
 const socket=env.ACCESS_LOCAL_POSTGRES_SOCKET;
 const database=env.ACCESS_LOCAL_POSTGRES_DATABASE;
 const role=env.ACCESS_LOCAL_POSTGRES_ROLE;
 const rawPort=env.ACCESS_LOCAL_POSTGRES_PORT;
 const name=/^[a-z][a-z0-9_]{0,62}$/;
 if(!socket || !socket.startsWith('/') || socket.includes('\0') || socket.includes('..') || Buffer.byteLength(socket)>85 || !rawPort || !/^[0-9]{1,5}$/.test(rawPort) || Number(rawPort)<1 || Number(rawPort)>65535 || !database || !name.test(database) || !role || !name.test(role) || ['postgres','service_role','anon','authenticated'].includes(role)) throw new Error('LOCAL_POSTGRES_CONFIG_INVALID');
 return {socket,port:Number(rawPort),database,role};
}
class Query<T> implements SupabaseRpcQueryLike<T> {
 private signal?:AbortSignal;
 private result?:Promise<Result<T>>;
 constructor(private readonly run:(signal?:AbortSignal)=>Promise<Result<T>>){}
 abortSignal(signal:AbortSignal){if(this.result)throw new Error('RPC_ALREADY_STARTED');this.signal=signal;return this;}
 then<A=Result<T>,B=never>(ok?:((v:Result<T>)=>A|PromiseLike<A>)|null,fail?:((r:unknown)=>B|PromiseLike<B>)|null):PromiseLike<A|B>{return (this.result??=this.run(this.signal)).then(ok,fail);}
}
// One bounded pool per runtime. No SQL identifiers or casts come from request data.
// A timeout/abort discards the connection; an already committed write may survive.
// Never automatically retry a write with an unknown outcome.
export function createLocalPostgresStore(cfg:LocalPostgresConfig): {client:SupabaseRpcClientLike;close:()=>Promise<void>} {
 const pool=new Pool({host:cfg.socket,port:cfg.port,database:cfg.database,user:cfg.role,ssl:false,
  password:async()=>{throw new Error('LOCAL_POSTGRES_PEER_REQUIRED');},
  application_name:'trama-access-local',options:'-c search_path=pg_catalog',client_encoding:'UTF8',sslnegotiation:'postgres',
  max:4,connectionTimeoutMillis:1000,statement_timeout:1500,query_timeout:2000,idleTimeoutMillis:10000,allowExitOnIdle:true});
 // A failed idle connection is removed by pg. Do not expose details/credentials.
 pool.on('error',()=>{});
 let inFlight=0;let closing=false;let closePromise:Promise<void>|undefined;
 const client:SupabaseRpcClientLike={rpc<T=unknown>(fn:string,params:Record<string,unknown>={}){
  return new Query<T>(async signal=>{
   if(signal?.aborted)throw abortError();
   if(closing || inFlight>=16 || !Object.hasOwn(specs,fn))return failure<T>();
   const spec=specs[fn]!;
   if(Object.keys(params).length!==spec.length || spec.some(([k])=>!Object.hasOwn(params,k)))return failure<T>();
   const values=spec.map(([k])=>params[k]);
   if(values.some(v=>v!==null&&typeof v!=='string'&&typeof v!=='number'||typeof v==='string'&&(v.includes('\0')||v.length>16384)||typeof v==='number'&&!Number.isSafeInteger(v)))return failure<T>();
   const sql=`SELECT public.${fn}(${spec.map(([,t],i)=>`$${i+1}::${t}`).join(',')}) AS data`;
   inFlight++;
   let checked:PoolClient|undefined;let released=false;let cancelled=false;let timer:ReturnType<typeof setTimeout>|undefined;
   const release=(discard:boolean)=>{if(checked&&!released){released=true;checked.release(discard);}};
   let finishAbort:()=>void=()=>{};
   const cancellation=new Promise<Result<T>>((resolve,reject)=>{
    finishAbort=()=>{cancelled=true;release(true);reject(abortError());};
    timer=setTimeout(()=>{cancelled=true;release(true);resolve(failure<T>());},2500);
    signal?.addEventListener('abort',finishAbort,{once:true});
   });
   const work=(async()=>{
    try {
     checked=await pool.connect();
     if(cancelled||closing||signal?.aborted){release(true);return failure<T>();}
     const result=await checked.query<{data:T}>(sql,values);
     if(result.rows.length!==1 || !Object.hasOwn(result.rows[0]!, 'data')){release(true);return failure<T>();}
     release(false);
     return {data:result.rows[0]!.data,error:null};
    } catch {release(true);return failure<T>();}
    finally {inFlight--;}
   })();
   try {return await Promise.race([work,cancellation]);}
   finally {if(timer)clearTimeout(timer);signal?.removeEventListener('abort',finishAbort);}
  });
 }};
 return {client,close:()=>{closing=true;return closePromise??=pool.end();}};
}
