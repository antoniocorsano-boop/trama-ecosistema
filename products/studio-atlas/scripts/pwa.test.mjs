import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import sharp from 'sharp';
const manifest = JSON.parse(await readFile(new URL('../public/pwa/manifest.webmanifest',import.meta.url),'utf8'));
const source = await readFile(new URL('../public/studio-sw.js',import.meta.url),'utf8');
const layout = await readFile(new URL('../app/layout.tsx',import.meta.url),'utf8');
function harness(network) {
  const listeners = new Map();
  const self = {location:{origin:'https://studio.example'},addEventListener:(name,fn)=>listeners.set(name,fn)};
  vm.runInNewContext(source,{self,URL,Response,fetch:network});
  return {listeners,send(request) {let response;listeners.get('fetch')({request,respondWith:p=>{response=p;}});return response;}};
}
const nav = (path,extra={})=>({url:`https://studio.example${path}`,mode:'navigate',method:'GET',...extra});
test('manifest stable identity, scope, standalone and credentialed link',()=>{
  assert.equal(manifest.id,'/');assert.equal(manifest.start_url,'/');assert.equal(manifest.scope,'/');assert.equal(manifest.display,'standalone');
  assert.match(layout,/rel="manifest"[^>]+crossOrigin="use-credentials"/);
});
test('all manifest icons are real PNG of required sizes',async()=>{
  for(const entry of manifest.icons){const size=Number(entry.sizes.split('x')[0]);const data=await readFile(new URL(`../public${entry.src}`,import.meta.url));const m=await sharp(data).metadata();assert.equal(m.format,'png');assert.equal(m.width,size);assert.equal(m.height,size);}
  assert.ok(manifest.icons.some(i=>i.purpose==='maskable'&&i.sizes==='512x512'));
});
test('navigation preserves successful and denied responses without cache',async()=>{
  for(const status of [200,401,403,429,503]){const original=new Response('sentinel',{status});const h=harness((req,opts)=>{assert.equal(opts.cache,'no-store');return Promise.resolve(original)});assert.equal(await h.send(nav('/percorso/abc?x=1')),original);}
});
test('offline fallback never echoes URL or data, is noncacheable and explicit',async()=>{
  const h=harness(()=>Promise.reject(new Error('offline')));const r=await h.send(nav('/percorso/private-project?secret=private'));assert.equal(r.status,503);assert.equal(r.headers.get('cache-control'),'no-store');const html=await r.text();assert.match(html,/Connessione non disponibile/);assert.doesNotMatch(html,/private-project|secret=/);
});
test('POST, API, asset, RSC, cross origin and unknown path bypass the worker',()=>{
 const h=harness(()=>{throw Error('must not fetch')});for(const req of [nav('/',{method:'POST'}),nav('/api/education-diagram'),nav('/pwa/icon-192.png'),nav('/',{mode:'cors'}),nav('/',{url:'https://other.example/'}),nav('/unknown')]) assert.equal(h.send(req),undefined);
});
test('no background sync, no cache manipulation, no forced update',()=>{
 const h=harness(()=>Promise.reject());assert.deepEqual([...h.listeners.keys()],['fetch']);assert.doesNotMatch(source,/caches\.|skipWaiting\(|clients\.claim\(|indexedDB|localStorage/);
});
