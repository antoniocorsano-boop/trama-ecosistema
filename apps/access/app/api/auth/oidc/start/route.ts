import { getRuntime } from '../../../../../src/server/runtime.ts';
import { handleOidcStart } from '../../../../../src/server/handlers/oidc.ts';
export const dynamic = 'force-dynamic';
export async function POST(request:Request) { return handleOidcStart(request,getRuntime()); }
