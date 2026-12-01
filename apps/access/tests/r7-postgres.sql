-- Synthetic data only. Rollback preserves the isolated certification database.
begin;
do $$
declare
  decision jsonb;
begin
  insert into trama_access_private.rate_limit_events(scope,key_digest,attempted_at) values
    ('OTP_REQUEST','r7-unrelated-expired',clock_timestamp()-interval '16 minutes'),
    ('OTP_VERIFY','r7-other-scope-expired',clock_timestamp()-interval '1 day'),
    ('OTP_VERIFY','r7-active',clock_timestamp()-interval '1 minute');
  decision := public.access_rate_limit_consume('OTP_REQUEST_GLOBAL','r7-global',20,900);
  if decision->>'allowed' is distinct from 'true' then raise exception 'R7: initial global request denied'; end if;
  if exists(select 1 from trama_access_private.rate_limit_events where key_digest in ('r7-unrelated-expired','r7-other-scope-expired')) then
    raise exception 'R7: expired unrelated keys retained';
  end if;
  if not exists(select 1 from trama_access_private.rate_limit_events where key_digest='r7-active') then raise exception 'R7: active event deleted'; end if;
end $$;
rollback;

begin;
do $$
declare
  decision jsonb;
  stale_count integer;
begin
  insert into trama_access_private.rate_limit_events(scope,key_digest,attempted_at)
    select 'OTP_REQUEST','r7-backlog-'||i,clock_timestamp()-interval '1 day' from generate_series(1,600) i;
  insert into trama_access_private.rate_limit_events(scope,key_digest,attempted_at)
    select 'OTP_REQUEST','r7-current',clock_timestamp()-interval '16 minutes' from generate_series(1,6);
  insert into trama_access_private.rate_limit_events(scope,key_digest,attempted_at)
    select 'OTP_REQUEST','r7-current',clock_timestamp()-interval '1 minute' from generate_series(1,4);
  decision := public.access_rate_limit_consume('OTP_REQUEST','r7-current',5,900);
  if decision->>'allowed' is distinct from 'true' or decision->>'remaining' is distinct from '0' then raise exception 'R7: stale backlog changes active window'; end if;
  select count(*) into stale_count from trama_access_private.rate_limit_events where attempted_at <= clock_timestamp()-interval '15 minutes';
  if stale_count <> 350 then raise exception 'R7: expected bounded cleanup of 256 rows, remaining %',stale_count; end if;
  decision := public.access_rate_limit_consume('OTP_REQUEST','r7-current',5,900);
  if decision->>'allowed' is distinct from 'false' then raise exception 'R7: active limit bypass'; end if;
  select count(*) into stale_count from trama_access_private.rate_limit_events where attempted_at <= clock_timestamp()-interval '15 minutes';
  if stale_count <> 94 then raise exception 'R7: denied request did not continue bounded cleanup'; end if;
  perform public.access_rate_limit_consume('OTP_VERIFY_GLOBAL','r7-verify',20,900);
  if exists(select 1 from trama_access_private.rate_limit_events where attempted_at <= clock_timestamp()-interval '15 minutes') then raise exception 'R7: backlog did not drain'; end if;
  if (select count(*) from trama_access_private.rate_limit_events where key_digest='r7-current') <> 5 then raise exception 'R7: active events changed'; end if;
  begin
    perform public.access_rate_limit_consume('OTP_REQUEST','r7-null',null,900);
    raise exception 'R7: null limit accepted';
  exception when others then if sqlerrm <> 'invalid rate limit contract' then raise; end if; end;
  begin
    perform public.access_rate_limit_consume('OTP_REQUEST','r7-null',5,null);
    raise exception 'R7: null window accepted';
  exception when others then if sqlerrm <> 'invalid rate limit contract' then raise; end if; end;
  begin
    perform public.access_rate_limit_consume('OTP_REQUEST',null,5,900);
    raise exception 'R7: null key accepted';
  exception when others then if sqlerrm <> 'invalid rate limit contract' then raise; end if; end;
  if has_function_privilege('anon','public.access_rate_limit_consume(text,text,integer,integer)','EXECUTE')
    or has_function_privilege('authenticated','public.access_rate_limit_consume(text,text,integer,integer)','EXECUTE')
    or not has_function_privilege('service_role','public.access_rate_limit_consume(text,text,integer,integer)','EXECUTE') then raise exception 'R7: RPC grants changed'; end if;
  if not (select relrowsecurity from pg_catalog.pg_class where oid='trama_access_private.rate_limit_events'::regclass) then raise exception 'R7: RLS disabled'; end if;
end $$;
rollback;
