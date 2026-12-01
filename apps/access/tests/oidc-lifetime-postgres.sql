-- Run only against the synthetic LF3-C4 laboratory. Roll back all fixtures.
begin;
do $$
declare t timestamptz := clock_timestamp();
begin
  if not exists (select 1 from pg_catalog.pg_constraint where conrelid='trama_access_private.access_sessions'::regclass and conname='access_oidc_session_lifetime_check' and convalidated) then
    raise exception 'missing validated OIDC lifetime constraint';
  end if;
  perform public.access_oidc_session_create('lf3c4-valid','lf3b-p','lf3b-c','lf3b-a','https://identity.example.test/realms/trama','synthetic-subject',t,t+interval '10 minutes',null,'OIDC_AUTH_CODE',t,repeat('a',64));
  begin
    perform public.access_oidc_session_create('lf3c4-oversize','lf3b-p','lf3b-c','lf3b-a','https://identity.example.test/realms/trama','synthetic-subject',t,t+interval '10 minutes 0.001 seconds',null,'OIDC_AUTH_CODE',t,repeat('b',64));
    raise exception 'oversized lifetime accepted';
  exception when check_violation then null;
  end;
  if exists(select 1 from trama_access_private.access_sessions where session_digest='lf3c4-oversize') then raise exception 'invalid record persisted';end if;
  perform public.access_session_create('lf3c4-magic','lf3b-p','lf3b-c','lf3b-a','https://identity.example.test/realms/trama','synthetic-subject',t,t+interval '8 hours',null,'EMAIL_MAGIC_LINK',t);
  if (select absolute_expires_at-created_at from trama_access_private.access_sessions where session_digest='lf3c4-magic') is distinct from interval '8 hours' then raise exception 'Magic Link lifetime changed';end if;
  begin
    update trama_access_private.access_sessions set absolute_expires_at=t+interval '8 hours' where session_digest='lf3c4-valid';
    raise exception 'direct extension accepted';
  exception when check_violation then null;
  end;
  if (select absolute_expires_at-created_at from trama_access_private.access_sessions where session_digest='lf3c4-valid') is distinct from interval '10 minutes' then raise exception 'valid lifetime changed';end if;
end $$;
rollback;
