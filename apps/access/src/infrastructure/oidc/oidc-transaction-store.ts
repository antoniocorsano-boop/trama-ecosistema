import { createHash } from 'node:crypto';
import { runAccessRpc, type SupabaseRpcClientLike } from '../supabase/supabase-rpc.ts';
import { isOidcTransaction, type OidcTransaction } from './oidc-client.ts';
const RANDOM = /^[A-Za-z0-9_-]{43}$/;
const digest = (v:string) => createHash('sha256').update(v).digest('hex');
export interface OidcTransactions {
  create(transaction:OidcTransaction,binding:string):Promise<boolean>;
  consume(state:string,binding:string):Promise<OidcTransaction|null>;
}
export class OidcTransactionStore implements OidcTransactions {
  constructor(private readonly client:SupabaseRpcClientLike) {}
  async create(transaction:OidcTransaction,binding:string):Promise<boolean> {
    if(!isOidcTransaction(transaction)||!RANDOM.test(binding)) throw new Error('OIDC_TRANSACTION_INVALID');
    const result = await runAccessRpc<unknown>(this.client,'access_oidc_transaction_create',{
      p_state_digest:digest(transaction.state),p_binding_digest:digest(binding),p_nonce:transaction.nonce,p_verifier:transaction.verifier,
    });
    if(typeof result!=='boolean') throw new Error('OIDC_TRANSACTION_INVALID');
    return result;
  }
  async consume(state:string,binding:string):Promise<OidcTransaction|null> {
    if(!RANDOM.test(state)||!RANDOM.test(binding)) throw new Error('OIDC_TRANSACTION_INVALID');
    const result = await runAccessRpc<unknown>(this.client,'access_oidc_transaction_consume',{
      p_state_digest:digest(state),p_binding_digest:digest(binding),
    });
    if(result===null) return null;
    if(typeof result!=='object'||!result||!('nonce' in result)||!('verifier' in result)||typeof result.nonce!=='string'||typeof result.verifier!=='string') throw new Error('OIDC_TRANSACTION_INVALID');
    const transaction={state,nonce:result.nonce,verifier:result.verifier};
    if(!isOidcTransaction(transaction)) throw new Error('OIDC_TRANSACTION_INVALID');
    return transaction;
  }
}
