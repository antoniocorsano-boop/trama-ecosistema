import type { AccessRuntime } from '../runtime.ts';
import { assertSameOrigin } from '../origin-guard.ts';
import { readAccessSessionSecret } from '../session-cookie.ts';
import { sha256SessionSecret, sessionMatchesProvider } from '../../domain/session-service.ts';
import { isActivePilotInstitutionalContext, isSessionBindingCurrent } from '../../domain/principal-service.ts';
import { isSessionWithinLifetime } from '../../domain/session-policy.ts';
import { authorizeLaunch } from '../../domain/launcher-service.ts';
import type { CanonicalApplicationKey } from '../../domain/types.ts';
export async function handleLaunch(request: Request, runtime: AccessRuntime): Promise<Response> {
  try { assertSameOrigin(request, runtime.config.origin); } catch { return Response.json({ status: 'ACCESS_DENIED' }, { status: 403 }); }
  const secret = readAccessSessionSecret(request);
  if (!secret) return Response.json({ status: 'ACCESS_DENIED' }, { status: 401 });
  const record = await runtime.sessionStore.findByDigest(sha256SessionSecret(secret));
  if (!record || record.revokedAt || !isSessionWithinLifetime(record, runtime.now()) || !sessionMatchesProvider(record, runtime.config.providerKind)) return Response.json({ status: 'ACCESS_DENIED' }, { status: 401 });
  const principal = await runtime.identityRepository.getPrincipal(record.principalId);
  const contexts = await runtime.identityRepository.listActiveContexts(record.principalId);
  const context = contexts.length === 1 ? contexts[0] : undefined;
  const bindingCurrent = await isSessionBindingCurrent(runtime.identityRepository, record);
  if (!principal || principal.status !== 'ACTIVE' || !context || context.contextId !== record.contextId || !isActivePilotInstitutionalContext(context) || !bindingCurrent) return Response.json({ status: 'ACCESS_DENIED' }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ status: 'INVALID_REQUEST' }, { status: 400 }); }
  const applicationKey = typeof body === 'object' && body !== null && 'applicationKey' in body ? (body as { applicationKey?: unknown }).applicationKey : undefined;
  if (typeof applicationKey !== 'string' || !runtime.applicationRegistry.some((entry) => entry.applicationKey === applicationKey)) return Response.json({ status: 'ACCESS_DENIED' }, { status: 403 });
  const entitlements = await runtime.identityRepository.listEntitlements(record.principalId, record.contextId, runtime.now());
  const decisionAt = runtime.now();
  if (!isSessionWithinLifetime(record, decisionAt)) return Response.json({ status: 'ACCESS_DENIED' }, { status: 401 });
  const decision = authorizeLaunch({ applicationKey: applicationKey as CanonicalApplicationKey, entitlements, registry: runtime.applicationRegistry, at: decisionAt });
  if (decision.allowed) return Response.json({ status: 'READY' }, { status: 501 });
  if (decision.code === 'NOT_FEDERATED') return Response.json({ status: 'NOT_FEDERATED' }, { status: 409 });
  return Response.json({ status: 'ACCESS_DENIED' }, { status: 403 });
}
