import * as oidc from 'openid-client';
import type { VerifiedExternalIdentity } from '../../domain/types.ts';
import { oidcSessionDigest } from './oidc-session-id.ts';
import { isLoginEmailShape, normalizeLoginEmail } from '../../domain/email.ts';

export interface OidcConfig { issuer: string; clientId: string; origin: string }
export interface OidcTransaction { state: string; nonce: string; verifier: string }
export interface VerifiedOidcIdentity extends VerifiedExternalIdentity { providerSessionDigest: string }
export interface AccessOidcClient {
  begin(): Promise<{url: URL; transaction: OidcTransaction}>;
  endSessionUrl?(): URL;
  complete(callback: URL, transaction: OidcTransaction): Promise<VerifiedOidcIdentity>;
}
const RANDOM = /^[A-Za-z0-9_-]{43}$/;
const invalid = () => new Error('OIDC_CONFIG_INVALID');
function httpsUrl(value: string): URL {
  let url: URL;
  try { url = new URL(value); } catch { throw invalid(); }
  if(url.protocol!=='https:' || url.username || url.password || url.search || url.hash) throw invalid();
  return url;
}
export function loadOidcConfig(env: Readonly<Record<string, string | undefined>>, origin: string): OidcConfig {
  const issuer = env.ACCESS_OIDC_ISSUER ?? '';
  const clientId = env.ACCESS_OIDC_CLIENT_ID ?? '';
  if(httpsUrl(origin).origin!==origin || httpsUrl(issuer).href!==issuer || !/^[A-Za-z0-9._-]{1,128}$/.test(clientId)) throw invalid();
  return {issuer, clientId, origin};
}
export function isOidcTransaction(value: OidcTransaction): boolean {
  return RANDOM.test(value.state) && RANDOM.test(value.nonce) && RANDOM.test(value.verifier);
}
export async function discoverOidc(raw: OidcConfig, fetchImpl: typeof fetch = fetch) {
  const cfg = loadOidcConfig({ACCESS_OIDC_ISSUER:raw.issuer, ACCESS_OIDC_CLIENT_ID:raw.clientId},raw.origin);
  const issuerOrigin = httpsUrl(cfg.issuer).origin;
  const guardedFetch: oidc.CustomFetch = async (input, options) => {
    if(httpsUrl(input).origin !== issuerOrigin) throw invalid();
    const body = options.body instanceof Uint8Array ? Uint8Array.from(options.body).buffer : options.body;
    const response = await fetchImpl(input,{...options, body, redirect:'error', cache:'no-store'});
    if(response.status>=300 && response.status<400) throw invalid();
    return response;
  };
  const config = await oidc.discovery(new URL(cfg.issuer),cfg.clientId,{id_token_signed_response_alg:'RS256'},oidc.None(),{
    [oidc.customFetch]: guardedFetch, timeout:3, execute:[oidc.enableNonRepudiationChecks],
  });
  const meta = config.serverMetadata();
  if(meta.issuer!==cfg.issuer || !meta.code_challenge_methods_supported?.includes('S256') || !meta.response_types_supported?.includes('code') || !meta.id_token_signing_alg_values_supported?.includes('RS256')) throw invalid();
  for(const endpoint of [meta.authorization_endpoint,meta.token_endpoint,meta.jwks_uri]) {
    if(!endpoint || httpsUrl(endpoint).origin!==issuerOrigin) throw invalid();
  }
  return {cfg,config,meta};
}
export async function createOidcClient(raw:OidcConfig,fetchImpl:typeof fetch=fetch):Promise<AccessOidcClient> {
  const {cfg,config,meta}=await discoverOidc(raw,fetchImpl);
  if(meta.backchannel_logout_supported!==true||meta.backchannel_logout_session_supported!==true)throw invalid();
  if(!meta.end_session_endpoint || httpsUrl(meta.end_session_endpoint).origin!==httpsUrl(cfg.issuer).origin)throw invalid();
  const callbackUrl=new URL('/auth/oidc/callback',cfg.origin);
  return {
    endSessionUrl(){return oidc.buildEndSessionUrl(config,{client_id:cfg.clientId,post_logout_redirect_uri:new URL('/',cfg.origin).href});},
    async begin() {
      const transaction = {state:oidc.randomState(),nonce:oidc.randomNonce(),verifier:oidc.randomPKCECodeVerifier()};
      if(!isOidcTransaction(transaction)) throw invalid();
      const url = oidc.buildAuthorizationUrl(config,{redirect_uri:callbackUrl.href,scope:'openid email',state:transaction.state,nonce:transaction.nonce,code_challenge:await oidc.calculatePKCECodeChallenge(transaction.verifier),code_challenge_method:'S256',prompt:'login'});
      return {url,transaction};
    },
    async complete(callback,transaction) {
      if(!isOidcTransaction(transaction) || callback.origin!==callbackUrl.origin || callback.pathname!==callbackUrl.pathname || callback.username || callback.password || callback.hash || callback.searchParams.getAll('code').length!==1 || callback.searchParams.getAll('state').length!==1 || callback.searchParams.get('state')!==transaction.state || !callback.searchParams.get('code') || callback.searchParams.get('code')!.length>4096) throw new Error('OIDC_CALLBACK_INVALID');
      const tokens = await oidc.authorizationCodeGrant(config,callback,{pkceCodeVerifier:transaction.verifier,expectedState:transaction.state,expectedNonce:transaction.nonce,idTokenExpected:true});
      const claims = tokens.claims();
      if(!claims || claims.iss!==cfg.issuer || typeof claims.sub!=='string' || !claims.sub || claims.sub.length>255 || claims.email_verified!==true || typeof claims.email!=='string' || !isLoginEmailShape(claims.email)) throw new Error('OIDC_IDENTITY_INVALID');
      // Never pass tokens, token responses, or provider session objects across this boundary.
      return {issuer:claims.iss,subject:claims.sub,verifiedEmail:normalizeLoginEmail(claims.email),providerSessionDigest:oidcSessionDigest(claims.sid)};
    },
  };
}
