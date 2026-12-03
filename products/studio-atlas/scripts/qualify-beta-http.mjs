import {spawn} from 'node:child_process';
import {randomBytes,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import net from 'node:net';
import examples from '../lib/education-diagram-examples.ts';
const {EDUCATION_DIAGRAM_EXAMPLES} = examples;

// Local qualification, a random throwaway credential is never logged or exported.
const reserve=net.createServer();await new Promise(r=>reserve.listen(0,'127.0.0.1',r));const port=reserve.address().port;await new Promise(r=>reserve.close(r));
const origin=`http://127.0.0.1:${port}`;
const token=randomBytes(32);const digest=createHash('sha256').update(token).digest('hex');
const authorization='Basic '+Buffer.from('beta:'+token.toString('base64url')).toString('base64');
const env={PATH:process.env.PATH,HOME:process.env.HOME,NEXT_TELEMETRY_DISABLED:'1',PORT:String(port),STUDIO_ATLAS_BETA_ACCESS_SHA256:digest};
const child=spawn(process.execPath,['scripts/start-beta.mjs'],{env,stdio:['ignore','pipe','pipe']});
// Observe completion before polling so an early exit cannot be missed.
let startupError;
child.once('error',error=>{startupError=error;});
const childClosed=new Promise(resolve=>child.once('close',resolve));
let logs='';child.stdout.on('data',v=>logs+=v);child.stderr.on('data',v=>logs+=v);
try {
 for(let i=0;i<80;i++){if(startupError)throw startupError;if(child.exitCode!==null||child.signalCode!==null)throw Error('beta process exited');try{const r=await fetch(origin);await r.text();break;}catch{if(i===79)throw Error('startup timeout');await new Promise(r=>setTimeout(r,200));}}
 const get=(path,authorized=true,opts={})=>fetch(origin+path,{...opts,headers:{...(authorized?{Authorization:authorization}:{}),...opts.headers}});
 await test('unauthenticated actual Next pages, assets, worker and processing are denied',async()=>{
  for(const path of ['/','/nuovo','/attivita','/edutwin','/pwa/manifest.webmanifest','/studio-sw.js','/pwa/icon-192.png','/api/education-diagram']){const r=await get(path,false,{method:path.startsWith('/api/')?'POST':'GET'});assert.equal(r.status,401,path);assert.match(r.headers.get('cache-control'),/no-store/);await r.text();}
 });
 await test('authenticated pages, manifest, icon and worker are served by production build',async()=>{
  let chunk;for(const path of ['/','/nuovo','/attivita','/edutwin','/pwa/manifest.webmanifest','/studio-sw.js','/pwa/icon-192.png','/pwa/icon-512.png','/pwa/icon-maskable-512.png','/pwa/icon-180.png']){const r=await get(path);assert.equal(r.status,200,path);assert.match(r.headers.get('cache-control'),/no-store/);if(path==='/'){const html=await r.text();assert.match(html,/rel="manifest" href="\/pwa\/manifest.webmanifest" crossorigin="use-credentials"/i);chunk=html.match(/(?:src|href)="(\/_next\/static\/[^" ]+\.(?:js|css))"/)?.[1];assert.ok(chunk);assert.match(html,/Studio Atlas/);}else if(path.endsWith('.webmanifest')){assert.match(r.headers.get('content-type'),/manifest\+json|application\/json/);assert.equal((await r.json()).display,'standalone');}else await r.arrayBuffer();}
  for(const [allowed,status] of [[false,401],[true,200]]){const r=await get(chunk,allowed);assert.equal(r.status,status);assert.match(r.headers.get('cache-control'),/no-store/);await r.arrayBuffer();}
 });
 await test('same-origin diagram executes real Python; external providers and cross-origin posts remain denied',async()=>{
  const body=JSON.stringify(EDUCATION_DIAGRAM_EXAMPLES[0]);const send=(path,o=origin)=>get(path,true,{method:'POST',headers:{Origin:o,'Content-Type':'application/json'},body});
  const ok=await send('/api/education-diagram');assert.equal(ok.status,200);const result=await ok.json();assert.ok(result.files&&Object.keys(result.files).length>0);assert.match(ok.headers.get('cache-control'),/no-store/);
  for(const [path,o] of [['/api/education-diagram','https://other.invalid'],['/api/attivita/importa',origin],['/api/visual-factory/execute',origin]]){const r=await send(path,o);assert.equal(r.status,403);await r.text();}
 });
} finally {if(child.pid&&child.exitCode===null&&child.signalCode===null)child.kill('SIGTERM');await childClosed;if(logs.includes(token.toString('base64url'))||logs.includes(digest)||logs.includes(authorization))throw Error('credential in process output');}
