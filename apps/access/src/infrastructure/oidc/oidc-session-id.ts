import { createHash } from 'node:crypto';
export const isOidcIdentifier=(value:unknown):value is string=>typeof value==='string'&&value.length>0&&value.length<=255&&/^[\x21-\x7e]+$/.test(value);
export function oidcSessionDigest(sid:unknown):string {
 if(!isOidcIdentifier(sid)) throw new Error('OIDC_SESSION_INVALID');
 return createHash('sha256').update(sid).digest('hex');
}
