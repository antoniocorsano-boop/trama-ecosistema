import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {createServer,request} from 'node:http';
import {readAccessDigest,isAdmitted,betaGate} from './beta-access.mjs';
const secret=randomBytes(32), digest=readAccessDigest(createHash('sha256').update(secret).digest('hex'));
const auth=`Basic ${Buffer.from(`beta:${secret.toString('base64url')}`).toString('base64')}`;
test('fails closed without valid configuration',()=>{for(const v of [undefined,'','a'.repeat(63),'0'.repeat(64),'z'.repeat(64)])assert.throws(()=>readAccessDigest(v));});
test('accepts only canonical strong invitation credential',()=>{assert.equal(isAdmitted(auth,digest),true);for(const v of [undefined,'Bearer '+auth,auth+' ',auth+'=',`Basic ${Buffer.from('beta:weak').toString('base64')}`,`Basic ${Buffer.from('beta:'+randomBytes(32).toString('base64url')).toString('base64')}`])assert.equal(isAdmitted(v,digest),false);});
test('gate protects every method and route, strips credential, prevents caching',async()=>{
 let hits=0; const server=createServer();
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base=`http://127.0.0.1:${server.address().port}`;
 server.on("request",betaGate(digest,async(req,res)=>{hits++;assert.equal(req.headers.authorization,undefined);assert.equal(req.rawHeaders.some((v,i)=>i%2===0&&v.toLowerCase()==='authorization'),false);res.writeHead(200,{'Cache-Control':'public,max-age=99999','Content-Type':'text/plain'});res.end('ok');},base));
 try{for(const [path,method] of [['/','GET'],['/pwa/manifest.webmanifest','GET'],['/studio-sw.js','GET'],['/_next/static/chunk.js','GET'],['/api/education-diagram','POST']]){const denied=await fetch(base+path,{method});assert.equal(denied.status,401);assert.match(denied.headers.get('www-authenticate'),/^Basic/);assert.match(denied.headers.get('cache-control'),/no-store/);await denied.text();const ok=await fetch(base+path,{method,headers:{Authorization:auth,Origin:base}});assert.equal(ok.status,200);assert.equal(ok.headers.get('cache-control'),'private, no-store, max-age=0');await ok.text();}assert.equal(hits,5);
 for (const [path,origin] of [['/api/education-diagram','https://other.example'],['/api/attivita/importa',base],['/api/visual-factory/execute',base],['/api/education-diagram?x=1',base]]) {const blocked=await fetch(base+path,{method:'POST',headers:{Authorization:auth,Origin:origin}});assert.equal(blocked.status,403);await blocked.text();}
 assert.equal(hits,5);
 const duplicate=await new Promise((resolve,reject)=>{const r=request(base,{headers:['Host',new URL(base).host,'Authorization',auth,'Authorization',auth]},res=>{res.resume();resolve(res.statusCode)});r.on('error',reject);r.end();});assert.equal(duplicate,401);assert.equal(hits,5);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
