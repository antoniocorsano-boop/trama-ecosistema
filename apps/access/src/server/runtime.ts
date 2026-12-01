import { loadAccessConfig, type AccessConfig } from '../config/access-config.ts';
import { APPLICATION_REGISTRY, type ApplicationRegistryEntry } from '../config/application-registry.ts';
import type { IdentityRepository } from '../ports/identity-repository.ts';
import type { SessionStore } from '../ports/session-store.ts';
import type { RateLimiter } from '../ports/rate-limiter.ts';
import type { AuthProviderAdapter, MagicLinkCallbackInput } from '../ports/auth-provider.ts';
import type { VerifiedExternalIdentity } from '../domain/types.ts';
import { InMemoryIdentityRepository } from '../testing/in-memory-identity-repository.ts';
import { InMemorySessionStore } from '../testing/in-memory-session-store.ts';
import { InMemoryRateLimiter } from '../testing/in-memory-rate-limiter.ts';
import { FakeAuthProvider } from '../testing/fake-auth-provider.ts';
import { createSupabaseServerClient } from '../infrastructure/supabase/supabase-client.ts';
import { SupabaseAuthProvider } from '../infrastructure/supabase/supabase-auth-provider.ts';
import { SupabaseIdentityRepository } from '../infrastructure/supabase/supabase-identity-repository.ts';
import { SupabaseSessionStore } from '../infrastructure/supabase/supabase-session-store.ts';
import { SupabaseRateLimiter } from '../infrastructure/supabase/supabase-rate-limiter.ts';
import { createLocalPostgresStore, loadLocalPostgresConfig } from '../infrastructure/postgres/local-postgres.ts';

import { createOidcClient, loadOidcConfig, type AccessOidcClient } from '../infrastructure/oidc/oidc-client.ts';
import { createOidcLogoutVerifier, type VerifiedOidcLogout } from '../infrastructure/oidc/oidc-logout.ts';
import { runAccessRpc } from '../infrastructure/supabase/supabase-rpc.ts';
import { OidcTransactionStore, type OidcTransactions } from '../infrastructure/oidc/oidc-transaction-store.ts';

export interface AccessRuntime {
  config: AccessConfig;
  identityRepository: IdentityRepository;
  sessionStore: SessionStore;
  rateLimiter: RateLimiter;
  authProvider: AuthProviderAdapter;
  applicationRegistry: readonly ApplicationRegistryEntry[];
  now: () => Date;
  close?: () => Promise<void>;
  oidc?: { getClient: () => Promise<AccessOidcClient>; transactions: OidcTransactions; verifyLogout?: (token:string)=>Promise<VerifiedOidcLogout>; revokeProviderSession?: (logout:VerifiedOidcLogout)=>Promise<void> };
}
class DisabledProvider implements AuthProviderAdapter {
  async checkAvailability(_input: { signal: AbortSignal }): Promise<boolean> { return false; }
  async requestEmailMagicLink(_input: { email: string; redirectTo: string; codeVerifier: string; signal: AbortSignal }): Promise<void> { throw new Error('PROVIDER_UNAVAILABLE'); }
  async verifyEmailMagicLink(_input: MagicLinkCallbackInput & { signal: AbortSignal }): Promise<VerifiedExternalIdentity> { throw new Error('PROVIDER_UNAVAILABLE'); }
}

declare global {
  var __tramaAccessPhase2Runtime: AccessRuntime | undefined;
}

function requiredSupabaseProviderConfig(env: NodeJS.ProcessEnv): { url: string; publishableKey: string; issuer: string } {
  const rawUrl = env.ACCESS_SUPABASE_URL?.trim();
  const publishableKey = env.ACCESS_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!rawUrl || !publishableKey) throw new Error('SUPABASE_CONFIG_MISSING');
  if (publishableKey.startsWith('sb_secret_')) throw new Error('SUPABASE_PUBLISHABLE_KEY_INVALID');
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('SUPABASE_URL_INVALID');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('SUPABASE_URL_INVALID');
  }
  const normalizedUrl = url.origin;
  return { url: normalizedUrl, publishableKey, issuer: `${normalizedUrl}/auth/v1` };
}

function createAvailabilityProbe(
  url: string,
  publishableKey: string,
  fetchImpl: typeof fetch,
): (signal: AbortSignal) => Promise<boolean> {
  return async (signal) => {
    if (signal.aborted) return false;
    try {
      const response = await fetchImpl(`${url}/auth/v1/health`, {
        method: 'GET',
        headers: {
          apikey: publishableKey,
          Accept: 'application/json',
        },
        cache: 'no-store',
        signal,
      });
      return response.ok;
    } catch {
      return false;
    }
  };
}

export function createAccessRuntime(env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = fetch): AccessRuntime {
  const config = loadAccessConfig(env);
  const e2eSeed = env.ACCESS_E2E_SEED === '1' && config.providerKind === 'fake' && config.storeKind === 'memory';

  if (config.providerKind === 'oidc') {
    const oidcConfig = loadOidcConfig(env, config.origin);
    const local = createLocalPostgresStore(loadLocalPostgresConfig(env));
    const rpc = local.client;
    let verifier:ReturnType<typeof createOidcLogoutVerifier>|undefined;
    const verifyLogout=async(token:string)=>{
      verifier??=createOidcLogoutVerifier(oidcConfig,fetchImpl).catch(error=>{verifier=undefined;throw error;});
      return (await verifier)(token);
    };
    const revokeProviderSession=async(logout:VerifiedOidcLogout)=>{
      if(logout.issuer!==oidcConfig.issuer)throw new Error('OIDC_LOGOUT_INVALID');
      await runAccessRpc<null>(rpc,'access_oidc_session_revoke',{p_issuer:logout.issuer,p_provider_session_digest:logout.sessionDigest});
    };
    return {config,identityRepository:new SupabaseIdentityRepository(rpc),sessionStore:new SupabaseSessionStore(rpc),rateLimiter:new SupabaseRateLimiter(rpc),authProvider:new DisabledProvider(),applicationRegistry:APPLICATION_REGISTRY,now:()=>new Date(),close:local.close,oidc:{getClient:()=>createOidcClient(oidcConfig,fetchImpl),transactions:new OidcTransactionStore(rpc),verifyLogout,revokeProviderSession}};
  }

  if (config.providerKind === 'supabase' && (config.storeKind === 'supabase' || config.storeKind === 'postgres')) {
    const live = requiredSupabaseProviderConfig(env);
    const secretKey = env.ACCESS_SUPABASE_SECRET_KEY?.trim();
    if (config.storeKind === 'supabase' && !secretKey) throw new Error('SUPABASE_CONFIG_MISSING');
    const local = config.storeKind === 'postgres' ? createLocalPostgresStore(loadLocalPostgresConfig(env)) : undefined;
    const rpcClient = local?.client ?? createSupabaseServerClient({ url: live.url, secretKey: secretKey!, fetchImpl });
    const identityRepository = new SupabaseIdentityRepository(rpcClient);
    const sessionStore = new SupabaseSessionStore(rpcClient);
    const rateLimiter = new SupabaseRateLimiter(rpcClient);
    const authProvider = new SupabaseAuthProvider({
      issuer: live.issuer,
      projectUrl: live.url,
      publishableKey: live.publishableKey,
      fetchImpl,
      availabilityProbe: createAvailabilityProbe(live.url, live.publishableKey, fetchImpl),
    });
    return { config, identityRepository, sessionStore, rateLimiter, authProvider, applicationRegistry: APPLICATION_REGISTRY, now: () => new Date(), ...(local ? { close: local.close } : {}) };
  }

  const identityRepository = e2eSeed ? new InMemoryIdentityRepository({
    principals: [
      { principalId: 'p-teacher', status: 'ACTIVE' },
      { principalId: 'p-empty', status: 'ACTIVE' },
    ],
    aliases: [
      { aliasId: 'a-teacher', principalId: 'p-teacher', kind: 'EMAIL', normalizedValue: 'teacher@example.test', status: 'ACTIVE', providerIssuer: 'test-issuer', providerSubject: 'subject-teacher', pilotAllowed: true },
      { aliasId: 'a-empty', principalId: 'p-empty', kind: 'EMAIL', normalizedValue: 'empty@example.test', status: 'ACTIVE', providerIssuer: 'test-issuer', providerSubject: 'subject-empty', pilotAllowed: true },
    ],
    contexts: [
      { contextId: 'ctx-teacher', principalId: 'p-teacher', contextType: 'INSTITUTION', institutionRef: 'inst:test', status: 'ACTIVE' },
      { contextId: 'ctx-empty', principalId: 'p-empty', contextType: 'INSTITUTION', institutionRef: 'inst:test', status: 'ACTIVE' },
    ],
    entitlements: [
      { entitlementId: 'e-teacher-docente', principalId: 'p-teacher', contextId: 'ctx-teacher', applicationKey: 'DOCENTE_OS', entitlementKey: 'USE', status: 'ACTIVE', validFrom: new Date('2026-01-01T00:00:00Z') },
    ],
  }) : new InMemoryIdentityRepository();
  const sessionStore = new InMemorySessionStore();
  const rateLimiter = new InMemoryRateLimiter();
  const authProvider: AuthProviderAdapter = config.providerKind === 'fake'
    ? new FakeAuthProvider({
        issuer: 'test-issuer', subject: 'test-subject', email: 'pilot@example.test', otp: env.ACCESS_TEST_OTP ?? '123456',
        identities: e2eSeed ? {
          'teacher@example.test': { subject: 'subject-teacher', email: 'teacher@example.test' },
          'empty@example.test': { subject: 'subject-empty', email: 'empty@example.test' },
        } : undefined,
      })
    : new DisabledProvider();
  return { config, identityRepository, sessionStore, rateLimiter, authProvider, applicationRegistry: APPLICATION_REGISTRY, now: () => new Date() };
}

export function getRuntime(): AccessRuntime {
  if (globalThis.__tramaAccessPhase2Runtime) return globalThis.__tramaAccessPhase2Runtime;
  const runtime = createAccessRuntime(process.env);
  if (runtime.config.nodeEnv !== 'production' || runtime.config.storeKind === 'postgres') globalThis.__tramaAccessPhase2Runtime = runtime;
  return runtime;
}
