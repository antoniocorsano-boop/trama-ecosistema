import type { AccessRuntime } from '../runtime.ts';
import { assertSameOrigin } from '../origin-guard.ts';
import { clearAccessSessionCookie, readAccessSessionSecret } from '../session-cookie.ts';
import { revokeAccessSession, sha256SessionSecret, sessionMatchesProvider } from '../../domain/session-service.ts';
import { isSessionWithinLifetime } from '../../domain/session-policy.ts';
export async function handleLogout(request: Request, runtime: AccessRuntime): Promise<Response> {
  try { if(request.method!=='POST')throw new Error();assertSameOrigin(request, runtime.config.origin); } catch { return Response.json({ status: 'ACCESS_DENIED' }, { status: 403 }); }
  const secret = readAccessSessionSecret(request);
  if(runtime.config.providerKind!=='oidc'){
    if (secret) await revokeAccessSession({ store: runtime.sessionStore, secret, now: runtime.now() });
    return new Response(null, { status: 204, headers: { 'Set-Cookie': clearAccessSessionCookie() } });
  }
  const headers=new Headers({'Set-Cookie':clearAccessSessionCookie(),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
  const local=new URL('/',runtime.config.origin);
  try{
    const record=secret?await runtime.sessionStore.findByDigest(sha256SessionSecret(secret)):null;
    const active=!!(record&&!record.revokedAt&&isSessionWithinLifetime(record,runtime.now())&&sessionMatchesProvider(record,'oidc'));
    if(secret)await revokeAccessSession({store:runtime.sessionStore,secret,now:runtime.now()});
    if(active){
      try{
        const client=await runtime.oidc?.getClient();
        if(!client?.endSessionUrl)throw new Error('OIDC_LOGOUT_UNAVAILABLE');
        const url=client.endSessionUrl();
        headers.set('Location',url.href);
        return new Response(null,{status:303,headers});
      }catch{local.searchParams.set('auth','logout-provider-unavailable');}
    }
  }catch{local.searchParams.set('auth','logout-unconfirmed');}
  headers.set('Location',local.href);
  return new Response(null,{status:303,headers});
}
