import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(testsDir, '../supabase/migrations');

function migrations() {
  return readdirSync(migrationsDir).filter((name) => name.endsWith('.sql')).sort();
}

test('live Access schema migration sorts before pilot provisioning migration', () => {
  const files = migrations();
  const live = files.find((name) => name.includes('access_live.sql'));
  const provision = files.find((name) => name.includes('access_pilot_provision.sql'));
  assert.ok(live, 'live schema migration missing');
  assert.ok(provision, 'pilot provisioning migration missing');
  assert.ok(files.indexOf(live) < files.indexOf(provision), `${live} must sort before ${provision}`);
});

test('Magic Link auth-method migration is forward-only and sorts after existing Task 11 migrations', () => {
  const files = migrations();
  const live = files.find((name) => name.includes('access_live.sql'));
  const provision = files.find((name) => name.includes('access_pilot_provision.sql'));
  const magic = files.find((name) => name.includes('access_magic_link_auth_method.sql'));
  assert.ok(live, 'live schema migration missing');
  assert.ok(provision, 'pilot provisioning migration missing');
  assert.ok(magic, 'Magic Link auth-method migration missing');
  assert.ok(files.indexOf(provision) < files.indexOf(magic), `${magic} must sort after ${provision}`);

  const historical = readFileSync(path.join(migrationsDir, live), 'utf8');
  assert.match(historical, /EMAIL_OTP/, 'historical applied migration must remain intact');

  const sql = readFileSync(path.join(migrationsDir, magic), 'utf8');
  assert.match(sql, /EMAIL_MAGIC_LINK/);
  assert.match(sql, /drop constraint if exists access_sessions_auth_method_check/i);
  assert.match(sql, /p_auth_method\s*<>\s*'EMAIL_MAGIC_LINK'/i);
  assert.doesNotMatch(sql, /p_auth_method\s*<>\s*'EMAIL_OTP'/i);
});

test('pilot singleton claim is additive, global and sorts after already-applied Task 11 migrations', () => {
  const files = migrations();
  const provision = files.find((name) => name.includes('access_pilot_provision.sql'));
  const magic = files.find((name) => name.includes('access_magic_link_auth_method.sql'));
  const guard = files.find((name) => name.includes('access_pilot_claim_guard.sql'));
  assert.ok(provision, 'historical provisioning migration missing');
  assert.ok(magic, 'Magic Link migration missing');
  assert.ok(guard, 'additive pilot claim guard migration missing');
  assert.ok(files.indexOf(magic) < files.indexOf(guard), `${guard} must sort after already-applied Task 11 migrations`);

  const sql = readFileSync(path.join(migrationsDir, guard), 'utf8');
  assert.match(sql, /pilot_provision_claim/i, 'migration must materialize a durable singleton claim');
  assert.match(sql, /access_claim_pilot/i, 'migration must expose a service-role claim RPC');
  assert.match(sql, /TASK11:GLOBAL/i, 'claim and provisioning must serialize on one project-wide advisory-lock namespace');
  assert.match(sql, /pilot_allowed\s+is\s+true/i, 'final provisioning must enforce a project-wide governed-pilot count/boundary');
  assert.match(sql, /provider_subject/i, 'final provisioning must still bind the provider subject');
  assert.doesNotMatch(
    sql,
    /pg_catalog\.position\s*\(/i,
    'POSITION(... IN ...) is PostgreSQL special syntax and must not be schema-qualified',
  );
});

test('live shared limiter derives sliding-window time from the database clock', () => {
  const live = migrations().find((name) => name.includes('access_live.sql'));
  assert.ok(live);
  const sql = readFileSync(path.join(migrationsDir, live), 'utf8');
  const start = sql.indexOf('create or replace function public.access_rate_limit_consume');
  assert.ok(start >= 0, 'rate limiter function missing');
  const section = sql.slice(start);
  assert.match(section, /transaction_timestamp\s*\(\s*\)/i);
  assert.doesNotMatch(section, /\bp_now\b/i);
});

 test('R5 additive guard validates claims and rechecks entitlement after locking', () => {
  const name = migrations().find(n => n.endsWith('_access_r5_integrity.sql'));
  assert.ok(name);
  const sql = readFileSync(path.join(migrationsDir, name), 'utf8');
  assert.match(sql, /v_email !~ /);
  assert.ok(sql.indexOf('where pilot_allowed is true') < sql.indexOf('insert into trama_access_private.pilot_provision_claim'));
  assert.match(sql, /v_now := pg_catalog.clock_timestamp\(\)/);
  assert.match(sql, /e.valid_from <= v_now/);
  assert.match(sql, /e.valid_until > v_now/);
});

test('R6 claim shape, database time and null-safe certification', () => {
  const sql = readFileSync(path.join(migrationsDir, '20261128210000_access_r5_integrity.sql'), 'utf8');
  assert.match(sql, /char_length\(v_email\) > 254/);
  assert.match(sql, /\x27USE\x27, \x27ACTIVE\x27, pg_catalog.clock_timestamp\(\), null/);
  const cert = readFileSync(path.join(migrationsDir, '../../tests/r5-postgres.sql'), 'utf8');
  assert.equal((cert.match(/access_claim_pilot\([^\n]*?\) is distinct from/g) ?? []).length, 4);
});
