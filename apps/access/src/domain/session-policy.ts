import type { AccessAuthMethod, AccessSessionRecord } from './types.ts';

// The legacy Magic Link contract remains unchanged. OIDC sessions cannot be
// refreshed locally: a new, interactive authorization-code exchange is required.
export const MAGIC_LINK_SESSION_TTL_SECONDS = 28_800;
export const OIDC_SESSION_TTL_SECONDS = 600;
export function sessionTtlSeconds(method: AccessAuthMethod): 28800 | 600 {
  return method === 'OIDC_AUTH_CODE' ? OIDC_SESSION_TTL_SECONDS : MAGIC_LINK_SESSION_TTL_SECONDS;
}
export function hasValidSessionLifetime(record: AccessSessionRecord): boolean {
  const created = record.createdAt.getTime();
  const expires = record.absoluteExpiresAt.getTime();
  return Number.isFinite(created) && Number.isFinite(expires) && expires > created &&
    (record.authMethod !== 'OIDC_AUTH_CODE' || expires - created <= OIDC_SESSION_TTL_SECONDS * 1000);
}
export function isSessionWithinLifetime(record: AccessSessionRecord, now: Date): boolean {
  const time = now.getTime();
  return hasValidSessionLifetime(record) && Number.isFinite(time) &&
    (record.authMethod !== 'OIDC_AUTH_CODE' || time >= record.createdAt.getTime()) && time < record.absoluteExpiresAt.getTime();
}
