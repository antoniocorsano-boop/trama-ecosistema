import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

// Exercise the real qualification script, replacing only its server entrypoint
// in a disposable working directory. No production server or credential needed.
const runner=fileURLToPath(new URL('../node_modules/tsx/dist/cli.mjs',import.meta.url));
const harness=fileURLToPath(new URL('./qualify-beta-http.mjs',import.meta.url));
for(const [name,source] of [['early exit','process.exit(42);'],['early signal',"process.kill(process.pid,'SIGTERM');"]]){
 test(`qualification reports ${name} without unsettled await`,()=>{
  const root=mkdtempSync(join(tmpdir(),'atlas-beta-lifecycle-'));
  try{
   mkdirSync(join(root,'scripts'));
   writeFileSync(join(root,'scripts','start-beta.mjs'),source);
   const result=spawnSync(process.execPath,[runner,harness],{cwd:root,encoding:'utf8',timeout:8000,env:{PATH:process.env.PATH,HOME:process.env.HOME}});
   assert.ifError(result.error);
   assert.equal(result.signal,null);
   assert.equal(result.status,1,`${result.stdout}\n${result.stderr}`);
   assert.match(result.stderr,/beta process exited/);
   assert.doesNotMatch(result.stderr,/unsettled top-level await/i);
  }finally{rmSync(root,{recursive:true,force:true});}
 });
}
