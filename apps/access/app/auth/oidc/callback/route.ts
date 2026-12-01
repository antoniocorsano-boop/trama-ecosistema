import { getRuntime } from '../../../../src/server/runtime.ts';
import { handleOidcCallback } from '../../../../src/server/handlers/oidc.ts';
export const dynamic = 'force-dynamic';
export async function GET(request:Request) { return handleOidcCallback(request,getRuntime()); }
