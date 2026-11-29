import assert from 'node:assert/strict';
import {test} from 'node:test';
import {POST} from '../app/api/attivita/importa/route';
const repository='antoniocorsano-boop/'+['Curri','culum-Atlas'].join('');
test('optional server token reaches only GitHub API; redirects are refused; absent token preserves anonymous mode', async()=>{
 const original=globalThis.fetch; const old=process.env.STUDIO_ATLAS_GITHUB_TOKEN;
 try {
 for(const token of ['test-only-token',undefined]){
  if(token) process.env.STUDIO_ATLAS_GITHUB_TOKEN=token; else delete process.env.STUDIO_ATLAS_GITHUB_TOKEN;
  const calls:{url:string,auth:string|null,redirect:RequestRedirect|undefined}[]=[];
  globalThis.fetch=async(input,init)=>{
   const url=String(input);calls.push({url,auth:new Headers(init?.headers).get('authorization'),redirect:init?.redirect});
   if(url.includes('/files?')) return Response.json([{filename:'content/staging/test/intake.json'}]);
   if(url.startsWith('https://api.github.com/')) return Response.json({head:{sha:'a'.repeat(40),repo:{full_name:repository}}});
   return new Response('{}');
  };
  await POST(new Request('http://localhost/api/attivita/importa',{method:'POST',body:JSON.stringify({url:'https://github.com/'+repository+'/pull/84'})}));
  assert.equal(calls.length,3); for(const c of calls.slice(0,2)){assert.equal(c.auth,token?'Bearer '+token:null); if(token)assert.equal(c.redirect,'error');}
  assert.equal(calls[2].auth,null);
 }
 } finally {globalThis.fetch=original;if(old===undefined)delete process.env.STUDIO_ATLAS_GITHUB_TOKEN;else process.env.STUDIO_ATLAS_GITHUB_TOKEN=old;}
});
