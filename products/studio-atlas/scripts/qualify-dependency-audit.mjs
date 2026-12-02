import {spawnSync} from 'node:child_process';
import {resolve,join} from 'node:path';
import {mkdirSync,writeFileSync} from 'node:fs';
import {assessAudit} from './audit-summary.mjs';
const out=resolve(process.argv[2]);
mkdirSync(out,{recursive:true});
const entries=[];
for(const [name,path] of [['studio-atlas','products/studio-atlas'],['gateway','apps/gateway']]){
  for(const scope of ['all','production']){
    const label=name+'-'+scope;
    const r=spawnSync('npm',['audit','--json','--audit-level=high',...(scope==='production'?['--omit=dev']:[])],{cwd:resolve(path),encoding:'utf8',timeout:45000,maxBuffer:16*1024*1024});
    writeFileSync(join(out,'audit-'+label+'.json'),r.stdout||'');
    writeFileSync(join(out,'audit-'+label+'.stderr.log'),r.stderr||'');
    try{
      if(r.error||r.signal)throw Error('npm audit process unavailable or interrupted');
      entries.push({name,scope,exitCode:r.status,...assessAudit(r.stdout,r.status)});
    }catch(error){entries.push({name,scope,exitCode:r.status,blocked:true,error:error.message});}
  }
}
const blocked=entries.some(e=>e.blocked);
writeFileSync(join(out,'audit-summary.json'),JSON.stringify({status:blocked?'HOLD':'PASS_HIGH_CRITICAL_GATE',entries},null,2));
console.log(JSON.stringify({blocked,entries},null,2));
if(blocked)process.exitCode=1;
