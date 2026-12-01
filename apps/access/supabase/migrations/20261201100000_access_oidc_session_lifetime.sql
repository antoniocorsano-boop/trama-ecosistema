-- Forward-only policy for the local OIDC profile. Apply only at an authorized
-- quiescent migration gate. No session is extended, deleted or unrevoked.
begin;
lock table trama_access_private.access_sessions in access exclusive mode;
update trama_access_private.access_sessions
set absolute_expires_at = created_at + interval '10 minutes'
where auth_method = 'OIDC_AUTH_CODE'
  and absolute_expires_at > created_at + interval '10 minutes';
alter table trama_access_private.access_sessions
  add constraint access_oidc_session_lifetime_check check (
    auth_method <> 'OIDC_AUTH_CODE' or (
      pg_catalog.isfinite(created_at) and pg_catalog.isfinite(absolute_expires_at)
      and absolute_expires_at <= created_at + interval '10 minutes'
    )
  );
commit;
