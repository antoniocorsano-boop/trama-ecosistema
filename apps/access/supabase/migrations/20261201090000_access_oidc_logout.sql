-- Local candidate only; require a quiescent preflight, never silently relabel or delete sessions.
begin;
lock table trama_access_private.access_sessions in access exclusive mode;
do $$ begin
 if exists(select 1 from trama_access_private.access_sessions where auth_method='OIDC_AUTH_CODE') then raise exception 'uncorrelated OIDC sessions require explicit migration decision'; end if;
end $$;
alter table trama_access_private.access_sessions add column provider_session_digest text;
alter table trama_access_private.access_sessions add constraint access_provider_session_digest_check check (
 (auth_method='EMAIL_MAGIC_LINK' and provider_session_digest is null) or
 (auth_method='OIDC_AUTH_CODE' and provider_session_digest is not null and provider_session_digest ~ '^[0-9a-f]{64}$')
);
create index access_oidc_session_lookup on trama_access_private.access_sessions(provider_issuer,provider_session_digest) where auth_method='OIDC_AUTH_CODE';
create table trama_access_private.oidc_revocations (
 provider_issuer text not null,
 provider_session_digest text not null check (provider_session_digest ~ '^[0-9a-f]{64}$'),
 expires_at timestamptz not null,
 primary key(provider_issuer,provider_session_digest)
);
alter table trama_access_private.oidc_revocations enable row level security;
revoke all on trama_access_private.oidc_revocations from public,anon,authenticated,service_role;
create index access_oidc_revocations_expiry on trama_access_private.oidc_revocations(expires_at);

-- Preserve the original Magic Link RPC; forbid uncorrelated OIDC issuance via the old entry point.
create or replace function public.access_session_create(
 p_session_digest text,p_principal_id text,p_context_id text,p_alias_id text,
 p_provider_issuer text,p_provider_subject text,p_created_at timestamptz,
 p_absolute_expires_at timestamptz,p_revoked_at timestamptz,p_auth_method text,p_last_entitlement_check_at timestamptz
) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_auth_method is distinct from 'EMAIL_MAGIC_LINK' then raise exception 'invalid auth method'; end if;
 insert into trama_access_private.access_sessions(session_digest,principal_id,context_id,alias_id,provider_issuer,provider_subject,created_at,absolute_expires_at,revoked_at,auth_method,last_entitlement_check_at)
 values(p_session_digest,p_principal_id,p_context_id,p_alias_id,p_provider_issuer,p_provider_subject,p_created_at,p_absolute_expires_at,p_revoked_at,p_auth_method,p_last_entitlement_check_at);
end $$;

create function public.access_oidc_session_create(
 p_session_digest text,p_principal_id text,p_context_id text,p_alias_id text,
 p_provider_issuer text,p_provider_subject text,p_created_at timestamptz,
 p_absolute_expires_at timestamptz,p_revoked_at timestamptz,p_auth_method text,p_last_entitlement_check_at timestamptz,p_provider_session_digest text
) returns void language plpgsql security definer set search_path='' as $$
declare v_now timestamptz;
begin
 if p_auth_method is distinct from 'OIDC_AUTH_CODE' or p_provider_session_digest is null or p_provider_session_digest !~ '^[0-9a-f]{64}$' or p_provider_issuer is null or char_length(p_provider_issuer) not between 1 and 2048 or p_revoked_at is not null then raise exception 'invalid oidc session'; end if;
 -- Same lock namespace and key as revocation: deny late creation after provider logout.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('trama:oidc-session:'||p_provider_issuer||':'||p_provider_session_digest,0));
 v_now:=pg_catalog.clock_timestamp();
 if p_created_at is null or p_created_at<v_now-interval '60 seconds' or p_created_at>v_now+interval '5 seconds' or p_absolute_expires_at is null or p_absolute_expires_at<=v_now or p_absolute_expires_at>p_created_at+interval '8 hours' then raise exception 'invalid oidc session time'; end if;
 if exists(select 1 from trama_access_private.oidc_revocations where provider_issuer=p_provider_issuer and provider_session_digest=p_provider_session_digest and expires_at>v_now) then raise exception 'oidc session revoked'; end if;
 insert into trama_access_private.access_sessions(session_digest,principal_id,context_id,alias_id,provider_issuer,provider_subject,created_at,absolute_expires_at,revoked_at,auth_method,last_entitlement_check_at,provider_session_digest)
 values(p_session_digest,p_principal_id,p_context_id,p_alias_id,p_provider_issuer,p_provider_subject,p_created_at,p_absolute_expires_at,p_revoked_at,p_auth_method,p_last_entitlement_check_at,p_provider_session_digest);
end $$;

create function public.access_oidc_session_revoke(p_issuer text,p_provider_session_digest text)
returns void language plpgsql security definer set search_path='' as $$
declare v_now timestamptz;
begin
 if p_issuer is null or char_length(p_issuer) not between 1 and 2048 or p_provider_session_digest is null or p_provider_session_digest !~ '^[0-9a-f]{64}$' then raise exception 'invalid oidc revocation'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('trama:oidc-session:'||p_issuer||':'||p_provider_session_digest,0));
 v_now:=pg_catalog.clock_timestamp();
 -- Expired correlation markers are removed in bounded batches; never refresh a live marker on replay.
 with expired as (select provider_issuer,provider_session_digest from trama_access_private.oidc_revocations where expires_at<=v_now order by expires_at limit 256 for update skip locked)
 delete from trama_access_private.oidc_revocations r using expired e where r.provider_issuer=e.provider_issuer and r.provider_session_digest=e.provider_session_digest;
 insert into trama_access_private.oidc_revocations values(p_issuer,p_provider_session_digest,v_now+interval '8 hours 10 minutes')
 on conflict(provider_issuer,provider_session_digest) do update set expires_at=excluded.expires_at where oidc_revocations.expires_at<=v_now;
 update trama_access_private.access_sessions set revoked_at=coalesce(revoked_at,v_now)
 where auth_method='OIDC_AUTH_CODE' and provider_issuer=p_issuer and provider_session_digest=p_provider_session_digest;
end $$;
revoke all on function public.access_oidc_session_create(text,text,text,text,text,text,timestamptz,timestamptz,timestamptz,text,timestamptz,text) from public,anon,authenticated;
revoke all on function public.access_oidc_session_revoke(text,text) from public,anon,authenticated;
grant execute on function public.access_oidc_session_create(text,text,text,text,text,text,timestamptz,timestamptz,timestamptz,text,timestamptz,text) to service_role;
grant execute on function public.access_oidc_session_revoke(text,text) to service_role;
commit;
