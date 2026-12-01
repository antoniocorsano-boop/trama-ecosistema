import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkSessionMigrationPreflight as check} from '../scripts/check-session-migration-preflight.mjs';
test('zero incompatible sessions permits progression',()=>assert.equal(check({incompatibleSessions:0}),'PASS'));
for (const [name,value] of [['populated',1],['negative',-1],['unknown',undefined],['string','0'],['fraction',0.5],['null',null]]) {
 test(`${name} fails closed`,()=>assert.throws(()=>check({incompatibleSessions:value}),/SESSION_MIGRATION_PREFLIGHT_BLOCKED/));
}
test('missing receipt fails closed',()=>assert.throws(()=>check(null),/SESSION_MIGRATION_PREFLIGHT_BLOCKED/));

import {spawnSync} from 'node:child_process';
import {mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const cli = fileURLToPath(new URL('../scripts/check-session-migration-preflight.mjs', import.meta.url));
for (const [name,body,expected] of [['zero','{"incompatibleSessions":0}',0],['nonzero','{"incompatibleSessions":1}',1],['malformed','{',1],['missing','{}',1]]) {
 test(`CLI ${name}`,()=>{const dir=mkdtempSync(join(tmpdir(),'access-preflight-'));try {const path=join(dir,'receipt.json');writeFileSync(path,body);const result=spawnSync(process.execPath,[cli,path],{encoding:'utf8'});assert.equal(result.status,expected);assert.equal(result.stdout.trim(),expected===0?'PASS':'');}finally{rmSync(dir,{recursive:true,force:true});}});
}
test('CLI missing argument blocks',()=>assert.equal(spawnSync(process.execPath,[cli]).status,1));
