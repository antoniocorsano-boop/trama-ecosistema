import { createRemoteJWKSet, jwtVerify, customFetch } from 'jose';
import type { OidcConfig } from './oidc-client.ts';
import { discoverOidc } from './oidc-client.ts';
import { isOidcIdentifier,oidcSessionDigest } from './oidc-session-id.ts';
export {oidcSessionDigest} from './oidc-session-id.ts';

const EVENT='http://schemas.openid.net/event/backchannel-logout';
const object=(value:unknown):value is Record<string,unknown>=>typeof value==='object'&&value!==null&&!Array.isArray(value);
export interface VerifiedOidcLogout {issuer:string;sessionDigest:string}
export async function createOidcLogoutVerifier(cfg:OidcConfig,fetchImpl:typeof fetch=fetch):Promise<(token:string)=>Promise<VerifiedOidcLogout>> {
 const {meta}=await discoverOidc(cfg,fetchImpl);
 // The deployment requires a session-specific back-channel notification (not subject-wide logout).
 if(meta.backchannel_logout_supported!==true||meta.backchannel_logout_session_supported!==true)throw new Error('OIDC_LOGOUT_UNSUPPORTED');
 const jwks=new URL(meta.jwks_uri!);
 const keySet=createRemoteJWKSet(jwks,{timeoutDuration:3000,[customFetch]:async (url,options)=>{
  if(url!==jwks.href)throw new Error('OIDC_LOGOUT_INVALID');
  return fetchImpl(url,{...options,redirect:'error',cache:'no-store'});
 }});
 return async token=>{
  if(typeof token!=='string'||token.length>8192||!/^[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+$/.test(token))throw new Error('OIDC_LOGOUT_INVALID');
  const {payload,protectedHeader}=await jwtVerify(token,keySet,{algorithms:['RS256'],issuer:cfg.issuer,audience:cfg.clientId,requiredClaims:['iss','aud','iat','exp','jti','sid','events'],maxTokenAge:'5 minutes',clockTolerance:5});
  if(protectedHeader.typ!==undefined&&!['JWT','logout+jwt','application/logout+jwt'].includes(protectedHeader.typ)||!isOidcIdentifier(payload.jti)||Object.hasOwn(payload,'nonce')||!object(payload.events)||!Object.hasOwn(payload.events,EVENT)||!object(payload.events[EVENT])||!Number.isSafeInteger(payload.iat)||!Number.isSafeInteger(payload.exp)||payload.exp!<=payload.iat!)throw new Error('OIDC_LOGOUT_INVALID');
  return {issuer:cfg.issuer,sessionDigest:oidcSessionDigest(payload.sid)};
 };
}
