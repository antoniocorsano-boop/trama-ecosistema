-- Synthetic data only; executed in disposable CI database.
begin;
do $$
declare
  invalid_email text;
  before_provision timestamptz;
begin
  foreach invalid_email in array array['a@@example.invalid','a@localhost','a b@example.invalid',repeat('a',255)||'@example.invalid'] loop
  begin
    perform public.access_claim_pilot(invalid_email);
    raise exception 'invalid email accepted';
  exception when others then
    if sqlerrm <> 'invalid pilot claim contract' then raise; end if;
  end;
  if exists(select 1 from trama_access_private.pilot_provision_claim) then raise exception 'invalid claim persisted'; end if;
  end loop;
  if public.access_claim_pilot('pilot@example.invalid') is distinct from 'CLAIMED' then raise exception 'first claim'; end if;
  if public.access_claim_pilot('pilot@example.invalid') is distinct from 'ALREADY_CLAIMED' then raise exception 'claim retry'; end if;
  before_provision := clock_timestamp();
  perform public.access_provision_pilot('p','a','c','e','pilot@example.invalid','issuer','subject','institution',now()-interval '2 days');
  if not exists(select 1 from trama_access_private.application_entitlements where entitlement_id='e' and valid_from between before_provision and clock_timestamp()) then raise exception 'entitlement clock'; end if;
  delete from trama_access_private.pilot_provision_claim;
  if public.access_claim_pilot('other@example.invalid') is distinct from 'CONFLICT' then raise exception 'governed pilot bypass'; end if;
  if exists(select 1 from trama_access_private.pilot_provision_claim) then raise exception 'conflicting claim persisted'; end if;
  if public.access_claim_pilot('pilot@example.invalid') is distinct from 'CLAIMED' then raise exception 'existing pilot recovery'; end if;
  perform public.access_provision_pilot('p','a','c','e','pilot@example.invalid','issuer','subject','institution',now()-interval '2 days');
  update trama_access_private.application_entitlements set valid_from=now()-interval '2 days', valid_until=now()-interval '1 day' where entitlement_id='e';
  begin
    perform public.access_provision_pilot('p','a','c','e','pilot@example.invalid','issuer','subject','institution',now()-interval '2 days');
    raise exception 'expired entitlement accepted';
  exception when others then
    if sqlerrm <> 'entitlement state mismatch' then raise; end if;
  end;
  if has_function_privilege('anon','public.access_claim_pilot(text)','EXECUTE') or has_function_privilege('authenticated','public.access_claim_pilot(text)','EXECUTE') or not has_function_privilege('service_role','public.access_claim_pilot(text)','EXECUTE') then raise exception 'claim grants'; end if;
end $$;
rollback;
