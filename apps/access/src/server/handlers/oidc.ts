import { randomBytes } from 'node:crypto';
import type { AccessRuntime } from '../runtime.ts';
import { assertSameOrigin } from '../origin-guard.ts';
import { digestRateLimitKey } from '../../ports/rate-limiter.ts';
import { resolvePrincipalForVerifiedIdentity } from '../../domain/principal-service.ts';
import { issueAccessSession } from '../../domain/session-service.ts';
import { serializeAccessSessionCookie } from '../session-cookie.ts';

const COOKIE='__Host-trama_access_oidc';
const RANDOM=/^[A-Za-z0-9_-]{43}$/;
const clear=`${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
function browserBinding(request:Request):string|null {
  const values=(request.headers.get('cookie')??'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(`${COOKIE}=`)).map(s=>s.slice(COOKIE.length+1));
  return values.length===1 && RANDOM.test(values[0]!) ? values[0]! : null;
}
function redirect(location:string, cookies:string[]=[]):Response {
  const headers=new Headers({Location:location,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
  for(const cookie of cookies) headers.append('Set-Cookie',cookie);
  return new Response(null,{status:303,headers});
}
function result(runtime:AccessRuntime,status?:'invalid'|'denied'|'unavailable',secret?:string):Response {
  const target=new URL('/',runtime.config.origin);
  if(status) target.searchParams.set('auth',status);
  return redirect(target.href,[clear,...(secret?[serializeAccessSessionCookie(secret, 'OIDC_AUTH_CODE')]:[])]);
}
export async function handleOidcStart(request:Request,runtime:AccessRuntime):Promise<Response> {
  if(runtime.config.providerKind!=='oidc'||!runtime.oidc) return new Response(null,{status:404});
  try { if(request.method!=='POST') throw new Error(); assertSameOrigin(request,runtime.config.origin); }
  catch { return new Response(null,{status:403}); }
  try {
    const budget=await runtime.rateLimiter.consume({scope:'OTP_REQUEST_GLOBAL',keyDigest:digestRateLimitKey('trama-access:otp-request:global'),now:runtime.now()});
    if(!budget.allowed) return result(runtime,'denied');
    const client=await runtime.oidc.getClient();
    const {url,transaction}=await client.begin();
    const binding=randomBytes(32).toString('base64url');
    if(!await runtime.oidc.transactions.create(transaction,binding)) return result(runtime,'denied');
    return redirect(url.href,[`${COOKIE}=${binding}; Path=/; Max-Age=300; HttpOnly; Secure; SameSite=Lax`]);
  } catch { return result(runtime,'unavailable'); }
}
export async function handleOidcCallback(request:Request,runtime:AccessRuntime):Promise<Response> {
  if(runtime.config.providerKind!=='oidc'||!runtime.oidc) return new Response(null,{status:404});
  let callback:URL;
  try { callback=new URL(request.url); } catch { return result(runtime,'invalid'); }
  const state=callback.searchParams.get('state');
  const code=callback.searchParams.get('code');
  const binding=browserBinding(request);
  if(request.method!=='GET'||callback.origin!==runtime.config.origin||callback.pathname!=='/auth/oidc/callback'||callback.hash||callback.searchParams.getAll('state').length!==1||callback.searchParams.getAll('code').length!==1||!state||!RANDOM.test(state)||!code||code.length>4096||!binding) return result(runtime,'invalid');
  try {
    const budget=await runtime.rateLimiter.consume({scope:'OTP_VERIFY_GLOBAL',keyDigest:digestRateLimitKey('trama-access:otp-verify:global'),now:runtime.now()});
    if(!budget.allowed) return result(runtime,'denied');
    // Atomic consume before contacting the identity provider. Failed/aborted exchanges are never retried.
    const transaction=await runtime.oidc.transactions.consume(state,binding);
    if(!transaction) return result(runtime,'invalid');
    const client=await runtime.oidc.getClient();
    let verified;
    try { verified=await client.complete(callback,transaction); }
    catch { return result(runtime,'invalid'); }
    const now=runtime.now();
    const identityRateKey=verified.verifiedEmail??`${verified.issuer}:${verified.subject}`;
    const rate=await runtime.rateLimiter.consume({scope:'OTP_VERIFY',keyDigest:digestRateLimitKey(identityRateKey),now});
    if(!rate.allowed) return result(runtime,'denied');
    const resolution=await resolvePrincipalForVerifiedIdentity(runtime.identityRepository,verified);
    if(!resolution.ok) return result(runtime,'denied');
    if(!(await runtime.identityRepository.listEntitlements(resolution.principal.principalId,resolution.context.contextId,now)).length) return result(runtime,'denied');
    const {secret}=await issueAccessSession({store:runtime.sessionStore,principalId:resolution.principal.principalId,contextId:resolution.context.contextId,aliasId:resolution.alias.aliasId,providerIssuer:resolution.alias.providerIssuer,providerSubject:resolution.alias.providerSubject,now,authMethod:'OIDC_AUTH_CODE',providerSessionDigest:verified.providerSessionDigest});
    return result(runtime,undefined,secret);
  } catch { return result(runtime,'unavailable'); }
}
