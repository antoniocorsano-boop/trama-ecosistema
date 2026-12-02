import assert from 'node:assert/strict';
export function assessAudit(raw,exitCode){
  const data=JSON.parse(raw);
  assert.ok(!data.error && data.vulnerabilities && typeof data.vulnerabilities==='object','Incomplete npm audit report');
  const v=data.metadata?.vulnerabilities;
  const levels=['info','low','moderate','high','critical'];
  assert.ok(v && [...levels,'total'].every(k=>Number.isSafeInteger(v[k])&&v[k]>=0),'Invalid vulnerability counts');
  assert.equal(v.total,levels.reduce((n,k)=>n+v[k],0),'Inconsistent vulnerability total');
  const blocked=v.high>0||v.critical>0;
  assert.equal(exitCode,blocked?1:0,'Unexpected npm audit exit status');
  return {counts:v,blocked};
}
