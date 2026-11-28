import { normalizeLoginEmail, isLoginEmailShape } from '../src/domain/email.ts';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createSupabaseServerClient } from '../src/infrastructure/supabase/supabase-client.ts';
import { SupabaseIdentityRepository } from '../src/infrastructure/supabase/supabase-identity-repository.ts';
import { runAccessRpc } from '../src/infrastructure/supabase/supabase-rpc.ts';

type ProviderUser = { id: string; email?: string | null };
type GovernedAlias = { providerIssuer: string; providerSubject: string };
type PilotClaimState = 'CLAIMED' | 'ALREADY_CLAIMED';

export interface Task11ProvisioningInput {
  pilotEmails: string[];
  providerIssuer: string;
  region: string;
  plan: 'free';
  institutionRef: string;
}

export interface Task11ProvisioningDeps {
  claimPilot(email: string): Promise<{ state: PilotClaimState }>;
  listProviderUsers(): Promise<ProviderUser[]>;
  createProviderUser(email: string): Promise<ProviderUser>;
  findGovernedAlias(email: string): Promise<GovernedAlias | null>;
  provisionGovernedPilot(input: {
    normalizedEmail: string;
    providerIssuer: string;
    providerSubject: string;
    institutionRef: string;
  }): Promise<void>;
}

export interface Task11ProvisioningReceipt {
  state: 'PROVISIONED' | 'ALREADY_PROVISIONED';
  providerKind: 'supabase';
  region: 'eu-central-1';
  plan: 'free';
  providerUserCount: 1;
  identityAuthority: 'issuer+subject';
}

function normalizedPilotEmail(input: Task11ProvisioningInput): string {
  if (input.pilotEmails.length !== 1) throw new Error('PILOT_SCOPE_INVALID');
  const email = normalizeLoginEmail(input.pilotEmails[0] ?? '');
  if (!isLoginEmailShape(email)) throw new Error('PILOT_SCOPE_INVALID');
  if (input.region !== 'eu-central-1' || input.plan !== 'free') throw new Error('TASK11_SCOPE_INVALID');
  if (!input.institutionRef.trim() || !input.providerIssuer.startsWith('https://')) throw new Error('TASK11_SCOPE_INVALID');
  return email;
}

function receipt(state: Task11ProvisioningReceipt['state']): Task11ProvisioningReceipt {
  return {
    state,
    providerKind: 'supabase',
    region: 'eu-central-1',
    plan: 'free',
    providerUserCount: 1,
    identityAuthority: 'issuer+subject',
  };
}

export async function provisionTask11Pilot(
  input: Task11ProvisioningInput,
  deps: Task11ProvisioningDeps,
): Promise<Task11ProvisioningReceipt> {
  const email = normalizedPilotEmail(input);

  // Durable project-wide reservation must precede any provider inspection or mutation.
  // A failed external creation can be safely retried for the same email, but another
  // email cannot race into the one-pilot boundary.
  await deps.claimPilot(email);

  const providerUsers = await deps.listProviderUsers();
  if (providerUsers.length > 1) throw new Error('PROVIDER_SCOPE_VIOLATION');

  const existingProviderUser = providerUsers[0] ?? null;
  if (existingProviderUser) {
    const providerEmail = existingProviderUser.email?.trim().toLowerCase();
    if (!existingProviderUser.id || providerEmail !== email) throw new Error('PROVIDER_SCOPE_VIOLATION');
  }

  const governedAlias = await deps.findGovernedAlias(email);
  if (governedAlias) {
    if (!existingProviderUser) throw new Error('SUBJECT_BINDING_MISMATCH');
    if (
      governedAlias.providerIssuer !== input.providerIssuer ||
      governedAlias.providerSubject !== existingProviderUser.id
    ) {
      throw new Error('SUBJECT_BINDING_MISMATCH');
    }

    // Idempotent success is not a shortcut: the governed RPC revalidates the
    // principal, institutional context and entitlement before we report success.
    await deps.provisionGovernedPilot({
      normalizedEmail: email,
      providerIssuer: input.providerIssuer,
      providerSubject: existingProviderUser.id,
      institutionRef: input.institutionRef.trim(),
    });
    return receipt('ALREADY_PROVISIONED');
  }

  const providerUser = existingProviderUser ?? await deps.createProviderUser(email);
  if (!providerUser.id || providerUser.email?.trim().toLowerCase() !== email) {
    throw new Error('PROVIDER_SCOPE_VIOLATION');
  }

  await deps.provisionGovernedPilot({
    normalizedEmail: email,
    providerIssuer: input.providerIssuer,
    providerSubject: providerUser.id,
    institutionRef: input.institutionRef.trim(),
  });
  return receipt('PROVISIONED');
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`TASK11_ENV_MISSING:${name}`);
  return value;
}

function normalizeSupabaseProjectUrl(rawUrl: string): string {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('SUPABASE_URL_INVALID');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('SUPABASE_URL_INVALID');
  }
  return url.origin;
}

async function adminRequest<T>(input: {
  url: string;
  secretKey: string;
  fetchImpl: typeof fetch;
  path: string;
  method: 'GET' | 'POST';
  body?: unknown;
}): Promise<T> {
  const response = await input.fetchImpl(`${input.url.replace(/\/$/, '')}${input.path}`, {
    method: input.method,
    headers: {
      apikey: input.secretKey,
      Accept: 'application/json',
      ...(input.body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(input.body === undefined ? {} : { body: JSON.stringify(input.body) }),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('PROVIDER_ADMIN_UNAVAILABLE');
  return await response.json() as T;
}

export function createLiveTask11ProvisioningDeps(input: {
  url: string;
  secretKey: string;
  fetchImpl?: typeof fetch;
}): Task11ProvisioningDeps {
  const normalizedUrl = normalizeSupabaseProjectUrl(input.url);
  const fetchImpl = input.fetchImpl ?? fetch;
  const client = createSupabaseServerClient({ url: normalizedUrl, secretKey: input.secretKey, fetchImpl });
  const repository = new SupabaseIdentityRepository(client);
  return {
    async claimPilot(email: string) {
      const state = await runAccessRpc<string>(client, 'access_claim_pilot', { p_normalized_email: email });
      if (state === 'CONFLICT') throw new Error('PILOT_SCOPE_VIOLATION');
      if (state !== 'CLAIMED' && state !== 'ALREADY_CLAIMED') throw new Error('PILOT_SCOPE_INVALID');
      return { state };
    },
    async listProviderUsers() {
      const data = await adminRequest<{ users?: ProviderUser[] }>({
        url: normalizedUrl,
        secretKey: input.secretKey,
        fetchImpl,
        path: '/auth/v1/admin/users?page=1&per_page=2',
        method: 'GET',
      });
      if (!Array.isArray(data.users)) throw new Error('PROVIDER_ADMIN_UNAVAILABLE');
      return data.users.map((user) => ({ id: user.id, email: user.email }));
    },
    async createProviderUser(email: string) {
      const data = await adminRequest<{ id?: string; email?: string | null; user?: ProviderUser }>({
        url: normalizedUrl,
        secretKey: input.secretKey,
        fetchImpl,
        path: '/auth/v1/admin/users',
        method: 'POST',
        body: { email, email_confirm: true },
      });
      const user = data.user ?? (data.id ? { id: data.id, email: data.email } : undefined);
      if (!user?.id) throw new Error('PROVIDER_USER_CREATE_FAILED');
      return { id: user.id, email: user.email };
    },
    async findGovernedAlias(email: string) {
      const alias = await repository.findAliasByEmail(email);
      return alias ? { providerIssuer: alias.providerIssuer, providerSubject: alias.providerSubject } : null;
    },
    async provisionGovernedPilot(governed) {
      await runAccessRpc<null>(client, 'access_provision_pilot', {
        p_principal_id: randomUUID(),
        p_alias_id: randomUUID(),
        p_context_id: randomUUID(),
        p_entitlement_id: randomUUID(),
        p_normalized_email: governed.normalizedEmail,
        p_provider_issuer: governed.providerIssuer,
        p_provider_subject: governed.providerSubject,
        p_institution_ref: governed.institutionRef,
        p_valid_from: new Date().toISOString(),
      });
    },
  };
}

async function main() {
  const url = normalizeSupabaseProjectUrl(requiredEnv('ACCESS_SUPABASE_URL'));
  const secretKey = requiredEnv('ACCESS_SUPABASE_SECRET_KEY');
  const pilotEmail = requiredEnv('TASK11_PILOT_EMAIL');
  const institutionRef = requiredEnv('TASK11_INSTITUTION_REF');
  const region = requiredEnv('TASK11_REGION');
  const plan = requiredEnv('TASK11_PLAN');
  if (plan !== 'free') throw new Error('TASK11_SCOPE_INVALID');
  const providerIssuer = `${url}/auth/v1`;
  const result = await provisionTask11Pilot({
    pilotEmails: [pilotEmail],
    providerIssuer,
    region,
    plan: 'free',
    institutionRef,
  }, createLiveTask11ProvisioningDeps({ url, secretKey }));
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

const invokedPath = process.argv[1];
if (invokedPath && import.meta.url === pathToFileURL(invokedPath).href) {
  main().catch((error) => {
    const message = error instanceof Error ? error.message : 'TASK11_PROVISION_FAILED';
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  });
}
