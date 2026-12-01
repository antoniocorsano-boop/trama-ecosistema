import test from 'node:test';
import assert from 'node:assert/strict';
import { loadAccessConfig } from '../src/config/access-config.ts';
import { createAccessRuntime } from '../src/server/runtime.ts';
import { loadLocalPostgresConfig } from '../src/infrastructure/postgres/local-postgres.ts';
import { SupabaseIdentityRepository } from '../src/infrastructure/supabase/supabase-identity-repository.ts';
import { SupabaseAuthProvider } from '../src/infrastructure/supabase/supabase-auth-provider.ts';
const env: NodeJS.ProcessEnv = { NODE_ENV:'production', ACCESS_ORIGIN:'https://access.example.test', ACCESS_PROVIDER_KIND:'supabase', ACCESS_STORE_KIND:'postgres', ACCESS_SUPABASE_URL:'https://project.example.test', ACCESS_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_synthetic', ACCESS_LOCAL_POSTGRES_SOCKET:'/tmp/access-synthetic', ACCESS_LOCAL_POSTGRES_PORT:'55441', ACCESS_LOCAL_POSTGRES_DATABASE:'access_lf2', ACCESS_LOCAL_POSTGRES_ROLE:'lf2_runtime' };
test('explicit postgres store requires no Supabase storage secret', async () => {
 assert.equal(loadAccessConfig(env).storeKind,'postgres');
 const rt=createAccessRuntime(env,async()=>new Response('{}',{status:200}));
 assert.ok(rt.identityRepository instanceof SupabaseIdentityRepository);
 assert.ok(rt.authProvider instanceof SupabaseAuthProvider);
 assert.equal(await rt.authProvider.checkAvailability({signal:new AbortController().signal}),true);
 await assert.rejects(rt.identityRepository.getPrincipal('synthetic'),/ACCESS_STORE_UNAVAILABLE/);
 await rt.close?.();
});
test('postgres config refuses nonlocal host, missing inputs and unsafe role',()=>{
 for(const x of [{ACCESS_LOCAL_POSTGRES_SOCKET:'https://not-local.test'},{ACCESS_LOCAL_POSTGRES_DATABASE:undefined},{ACCESS_LOCAL_POSTGRES_PORT:'99999'},{ACCESS_LOCAL_POSTGRES_ROLE:'postgres'}]) assert.throws(()=>loadLocalPostgresConfig({...env,...x}));
 assert.throws(()=>createAccessRuntime({...env,ACCESS_LOCAL_POSTGRES_SOCKET:undefined}));
});
test('fake/disabled provider cannot pair with postgres; TLS origin required',()=>{
 for(const kind of ['fake','disabled'])assert.throws(()=>loadAccessConfig({...env,ACCESS_PROVIDER_KIND:kind}));
 assert.throws(()=>loadAccessConfig({...env,ACCESS_ORIGIN:'http://access.example.test'}));
});
test('existing Supabase storage still requires secret; postgres must be selected explicitly',()=>{
 assert.throws(()=>createAccessRuntime({...env,ACCESS_STORE_KIND:'supabase'}),/SUPABASE_CONFIG_MISSING/);
 assert.throws(()=>createAccessRuntime({...env,ACCESS_STORE_KIND:undefined}),/SUPABASE_CONFIG_MISSING/);
});
