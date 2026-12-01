import { createHash, randomBytes } from 'node:crypto';
import type { SessionStore } from '../ports/session-store.ts';
import type { AccessSessionRecord, AccessAuthMethod } from './types.ts';
import type { AccessProviderKind } from '../config/access-config.ts';
import { sessionTtlSeconds, hasValidSessionLifetime, isSessionWithinLifetime } from './session-policy.ts';
export function sha256SessionSecret(secret: string): string {
  return createHash('sha256').update(secret).digest('hex');
}
export async function issueAccessSession(input: {
  store: SessionStore;
  principalId: string;
  contextId: string;
  aliasId: string;
  providerIssuer: string;
  providerSubject: string;
  now: Date;
  authMethod?: AccessAuthMethod;
  providerSessionDigest?: string;
}): Promise<{ secret: string; record: AccessSessionRecord }> {
  if(input.authMethod==='OIDC_AUTH_CODE'&&!/^[0-9a-f]{64}$/.test(input.providerSessionDigest??'')) throw new Error('OIDC_SESSION_INVALID');
  if(input.authMethod!=='OIDC_AUTH_CODE'&&input.providerSessionDigest!==undefined) throw new Error('OIDC_SESSION_INVALID');
  const secret = randomBytes(32).toString('base64url');
  const record: AccessSessionRecord = {
    sessionDigest: sha256SessionSecret(secret),
    principalId: input.principalId,
    contextId: input.contextId,
    aliasId: input.aliasId,
    providerIssuer: input.providerIssuer,
    providerSubject: input.providerSubject,
    ...(input.providerSessionDigest ? {providerSessionDigest:input.providerSessionDigest}:{}),
    createdAt: input.now,
    absoluteExpiresAt: new Date(input.now.getTime() + sessionTtlSeconds(input.authMethod ?? 'EMAIL_MAGIC_LINK') * 1000),
    authMethod: input.authMethod ?? 'EMAIL_MAGIC_LINK',
    lastEntitlementCheckAt: input.now,
  };
  await input.store.create(record);
  return { secret, record };
}
export function sessionMatchesProvider(record: AccessSessionRecord, provider: AccessProviderKind): boolean {
  return provider === 'oidc' ? record.authMethod === 'OIDC_AUTH_CODE' && /^[0-9a-f]{64}$/.test(record.providerSessionDigest??'') : (provider === 'fake' || provider === 'supabase') && record.authMethod === 'EMAIL_MAGIC_LINK';
}
export type SessionValidation = { ok: true; record: AccessSessionRecord } | { ok: false; code: 'SESSION_MISSING' | 'SESSION_EXPIRED' | 'SESSION_REVOKED' | 'SESSION_INVALID' };
export async function validateAccessSession(input: { store: SessionStore; secret: string; now: Date; principalActive: boolean; contextActive: boolean; bindingActive: boolean }): Promise<SessionValidation> {
  const record = await input.store.findByDigest(sha256SessionSecret(input.secret));
  if (!record) return { ok: false, code: 'SESSION_MISSING' };
  if (record.revokedAt) return { ok: false, code: 'SESSION_REVOKED' };
  if (!hasValidSessionLifetime(record) || !Number.isFinite(input.now.getTime()) || (record.authMethod === 'OIDC_AUTH_CODE' && input.now < record.createdAt)) return { ok: false, code: 'SESSION_INVALID' };
  if (!isSessionWithinLifetime(record, input.now)) return { ok: false, code: 'SESSION_EXPIRED' };
  if (!input.principalActive || !input.contextActive || !input.bindingActive) return { ok: false, code: 'SESSION_INVALID' };
  return { ok: true, record };
}
export async function revokeAccessSession(input: { store: SessionStore; secret: string; now: Date }): Promise<void> {
  await input.store.revoke(sha256SessionSecret(input.secret), input.now);
}
