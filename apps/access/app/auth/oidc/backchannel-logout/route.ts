import { getRuntime } from '../../../../src/server/runtime.ts';
import { handleOidcBackchannelLogout } from '../../../../src/server/handlers/oidc-logout.ts';
export async function POST(request:Request){return handleOidcBackchannelLogout(request,getRuntime());}
