import test from 'node:test';
import assert from 'node:assert/strict';
import {assessAudit} from './audit-summary.mjs';
const report=(high=0,critical=0,moderate=0)=>JSON.stringify({vulnerabilities:{},metadata:{vulnerabilities:{info:0,low:0,moderate,high,critical,total:high+critical+moderate}}});
test('valid report with no high/critical findings',()=>assert.equal(assessAudit(report(0,0,2),0).blocked,false));
test('high or critical findings block admission',()=>{assert.equal(assessAudit(report(2,0),1).blocked,true);assert.equal(assessAudit(report(0,1),1).blocked,true);});
test('missing or registry error reports fail closed',()=>{for(const r of ['', '{}','{"error":{"code":"ENOTFOUND"}}'])assert.throws(()=>assessAudit(r,0));});
test('contradictory status or totals fail closed',()=>{assert.throws(()=>assessAudit(report(1),0));assert.throws(()=>assessAudit(report(),1));const r=JSON.parse(report());r.metadata.vulnerabilities.total=2;assert.throws(()=>assessAudit(JSON.stringify(r),0));});
