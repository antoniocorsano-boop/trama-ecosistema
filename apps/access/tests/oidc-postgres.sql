-- Run in disposable database as migration owner. All synthetic fixtures, no provider tokens.
begin;
do $$
declare got jsonb;
begin
  if not (select relrowsecurity from pg_catalog.pg_class where oid='trama_access_private.oidc_transactions'::regclass) then raise exception 'RLS missing'; end if;
  if has_table_privilege('service_role','trama_access_private.oidc_transactions','SELECT') or has_function_privilege('anon','public.access_oidc_transaction_create(text,text,text,text)','EXECUTE') or has_function_privilege('authenticated','public.access_oidc_transaction_consume(text,text)','EXECUTE') then raise exception 'unsafe access'; end if;
  if not has_function_privilege('service_role','public.access_oidc_transaction_consume(text,text)','EXECUTE') then raise exception 'missing RPC grant'; end if;
  insert into trama_access_private.oidc_transactions values(repeat('a',64),repeat('b',64),repeat('c',43),repeat('d',43),clock_timestamp()-interval '1 second');
  if public.access_oidc_transaction_consume(repeat('a',64),repeat('b',64)) is not null then raise exception 'expired accepted'; end if;
  if public.access_oidc_transaction_create(repeat('e',64),repeat('f',64),repeat('g',43),repeat('h',43)) is distinct from true then raise exception 'create failed'; end if;
  if exists(select 1 from trama_access_private.oidc_transactions where state_digest=repeat('a',64)) then raise exception 'expired retained';end if;
  if public.access_oidc_transaction_create(repeat('e',64),repeat('f',64),repeat('g',43),repeat('h',43)) is distinct from false then raise exception 'duplicate accepted';end if;
  if public.access_oidc_transaction_consume(repeat('e',64),repeat('1',64)) is not null then raise exception 'binding mismatch accepted';end if;
  got:=public.access_oidc_transaction_consume(repeat('e',64),repeat('f',64));
  if got is distinct from jsonb_build_object('nonce',repeat('g',43),'verifier',repeat('h',43)) then raise exception 'consume failed';end if;
  if public.access_oidc_transaction_consume(repeat('e',64),repeat('f',64)) is not null then raise exception 'replay accepted';end if;
  begin perform public.access_oidc_transaction_create(null,repeat('f',64),repeat('g',43),repeat('h',43)); raise exception 'null accepted'; exception when others then if sqlerrm<>'invalid oidc transaction' then raise;end if;end;
end $$;
rollback;
