-- LF3-B local candidate. OIDC transactions are private, bounded, and consumed once.
-- No provider tokens, authorization codes or raw browser binding are stored.
create table trama_access_private.oidc_transactions (
  state_digest text primary key check (state_digest ~ '^[0-9a-f]{64}$'),
  binding_digest text not null check (binding_digest ~ '^[0-9a-f]{64}$'),
  nonce text not null check (nonce ~ '^[A-Za-z0-9_-]{43}$'),
  verifier text not null check (verifier ~ '^[A-Za-z0-9_-]{43}$'),
  expires_at timestamptz not null
);
alter table trama_access_private.oidc_transactions enable row level security;
revoke all on trama_access_private.oidc_transactions from public, anon, authenticated, service_role;

create function public.access_oidc_transaction_create(p_state_digest text, p_binding_digest text, p_nonce text, p_verifier text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_now timestamptz;
begin
  if p_state_digest is null or p_state_digest !~ '^[0-9a-f]{64}$'
     or p_binding_digest is null or p_binding_digest !~ '^[0-9a-f]{64}$'
     or p_nonce is null or p_nonce !~ '^[A-Za-z0-9_-]{43}$'
     or p_verifier is null or p_verifier !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'invalid oidc transaction';
  end if;
  -- Serialize admissions across runtimes; the store cannot exceed 20 rows.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('trama-access:oidc-transactions',0));
  v_now := pg_catalog.clock_timestamp();
  delete from trama_access_private.oidc_transactions where expires_at <= v_now;
  if (select count(*) from trama_access_private.oidc_transactions) >= 20 then return false; end if;
  insert into trama_access_private.oidc_transactions(state_digest,binding_digest,nonce,verifier,expires_at)
  values(p_state_digest,p_binding_digest,p_nonce,p_verifier,v_now+interval '5 minutes')
  on conflict (state_digest) do nothing;
  return found;
end $$;

create function public.access_oidc_transaction_consume(p_state_digest text, p_binding_digest text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if p_state_digest is null or p_state_digest !~ '^[0-9a-f]{64}$'
     or p_binding_digest is null or p_binding_digest !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid oidc transaction';
  end if;
  delete from trama_access_private.oidc_transactions
    where state_digest=p_state_digest and binding_digest=p_binding_digest
      and expires_at > pg_catalog.clock_timestamp()
    returning pg_catalog.jsonb_build_object('nonce',nonce,'verifier',verifier) into result;
  return result;
end $$;
revoke all on function public.access_oidc_transaction_create(text,text,text,text) from public, anon, authenticated;
revoke all on function public.access_oidc_transaction_consume(text,text) from public, anon, authenticated;
grant execute on function public.access_oidc_transaction_create(text,text,text,text) to service_role;
grant execute on function public.access_oidc_transaction_consume(text,text) to service_role;

-- Preserve existing sessions and immutable historical migrations. Distinct method, no relabeling.
alter table trama_access_private.access_sessions drop constraint access_sessions_auth_method_check;
alter table trama_access_private.access_sessions add constraint access_sessions_auth_method_check
  check (auth_method in ('EMAIL_MAGIC_LINK','OIDC_AUTH_CODE'));
create or replace function public.access_session_create(
  p_session_digest text, p_principal_id text, p_context_id text, p_alias_id text,
  p_provider_issuer text, p_provider_subject text, p_created_at timestamptz,
  p_absolute_expires_at timestamptz, p_revoked_at timestamptz,
  p_auth_method text, p_last_entitlement_check_at timestamptz
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_auth_method is null or p_auth_method not in ('EMAIL_MAGIC_LINK','OIDC_AUTH_CODE') then raise exception 'invalid auth method'; end if;
  insert into trama_access_private.access_sessions (
    session_digest, principal_id, context_id, alias_id, provider_issuer, provider_subject,
    created_at, absolute_expires_at, revoked_at, auth_method, last_entitlement_check_at
  ) values (
    p_session_digest, p_principal_id, p_context_id, p_alias_id, p_provider_issuer, p_provider_subject,
    p_created_at, p_absolute_expires_at, p_revoked_at, p_auth_method, p_last_entitlement_check_at
  );
end $$;
revoke all on function public.access_session_create(text,text,text,text,text,text,timestamptz,timestamptz,timestamptz,text,timestamptz) from public, anon, authenticated;
grant execute on function public.access_session_create(text,text,text,text,text,text,timestamptz,timestamptz,timestamptz,text,timestamptz) to service_role;
