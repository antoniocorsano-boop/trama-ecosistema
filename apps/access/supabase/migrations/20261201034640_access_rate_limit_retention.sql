-- Forward-only candidate. Keep the original rate-limit RPC and privileges.
-- Indexed expiry cleanup is independent of reuse of an individual key.
create index if not exists access_rate_limit_events_expiry
  on trama_access_private.rate_limit_events(attempted_at, event_id);

create or replace function public.access_rate_limit_consume(
  p_scope text, p_key_digest text, p_limit integer, p_window_seconds integer
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_expected_limit integer;
  v_count integer;
  v_first timestamptz;
  v_reset_at timestamptz;
  v_now timestamptz;
  v_cutoff timestamptz;
begin
  v_expected_limit := case p_scope
    when 'OTP_REQUEST' then 5
    when 'OTP_REQUEST_GLOBAL' then 20
    when 'OTP_VERIFY' then 10
    when 'OTP_VERIFY_GLOBAL' then 20
    else null
  end;
  if v_expected_limit is null or p_key_digest is null
    or p_limit is distinct from v_expected_limit or p_window_seconds is distinct from 900 then
    raise exception 'invalid rate limit contract';
  end if;

  -- Serialize one scope/key across all application instances. Hash collisions only
  -- reduce concurrency; they cannot weaken enforcement.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_scope || ':' || p_key_digest, 0));

  -- Use the database clock after acquiring the per-key lock.
  v_now := pg_catalog.clock_timestamp();
  v_cutoff := v_now - (p_window_seconds * interval '1 second');

  -- Traffic-driven retention across all scopes and keys, including denied requests.
  -- A bounded batch avoids unbounded work on a pre-existing backlog. SKIP LOCKED
  -- lets concurrent consumers cooperate without waiting for each other's cleanup.
  with expired as (
    select event_id from trama_access_private.rate_limit_events
    where attempted_at <= v_cutoff
    order by attempted_at, event_id
    limit 256
    for update skip locked
  )
  delete from trama_access_private.rate_limit_events as e
  using expired
  where e.event_id = expired.event_id;

  -- Enforcement does not depend on physical cleanup catching up with the backlog.
  select count(*)::integer, min(attempted_at)
    into v_count, v_first
  from trama_access_private.rate_limit_events
  where scope = p_scope and key_digest = p_key_digest and attempted_at > v_cutoff;

  if v_count >= v_expected_limit then
    v_reset_at := v_first + (p_window_seconds * interval '1 second');
    return pg_catalog.jsonb_build_object('allowed', false, 'remaining', 0, 'reset_at', v_reset_at);
  end if;

  insert into trama_access_private.rate_limit_events(scope, key_digest, attempted_at)
  values (p_scope, p_key_digest, v_now);

  return pg_catalog.jsonb_build_object(
    'allowed', true,
    'remaining', v_expected_limit - v_count - 1,
    'reset_at', v_now + (p_window_seconds * interval '1 second')
  );
end
$$;

revoke all on function public.access_rate_limit_consume(text,text,integer,integer) from public, anon, authenticated;
grant execute on function public.access_rate_limit_consume(text,text,integer,integer) to service_role;
