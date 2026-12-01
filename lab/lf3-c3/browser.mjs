import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync,readFileSync,existsSync,unlinkSync } from 'node:fs';
const origin=process.env.ACCESS_ORIGIN,issuer=process.env.ACCESS_OIDC_ISSUER;
const idp=new URL(issuer).origin;
const receipt=process.env.LF3C3_RECEIPT,fault=process.env.LF3C3_FAULT;
const pass=s=>console.log('PASS '+s);
// Admin-only fixture of the disposable database, not a product endpoint.
const sql=q=>execFileSync('sudo',['-u','postgres','env','PGHOST='+process.env.PGHOST,'PGPORT='+process.env.PGPORT,process.env.LF3C5_PGROOT+'/psql','-X','-At','-v','ON_ERROR_STOP=1','-d','access_lf3c3','-c',q],{encoding:'utf8'}).trim();
const lifetime=()=>sql("SELECT extract(epoch from absolute_expires_at-created_at)::int FROM trama_access_private.access_sessions WHERE auth_method='OIDC_AUTH_CODE' AND revoked_at IS NULL AND absolute_expires_at>clock_timestamp()");let stage='browser launch';let browser;
const statuses=()=>existsSync(receipt)?readFileSync(receipt,'utf8').trim().split('\n').filter(Boolean):[];
async function waitFor(fn,timeout=20000){const deadline=Date.now()+timeout;while(Date.now()<deadline){if(await fn())return;await new Promise(r=>setTimeout(r,200));}throw new Error('timeout');}
async function login(page,context){
  await page.goto(origin+'/');
  await page.getByRole('button',{name:'Accedi con l’identità professionale'}).click();
  await page.locator('#username').fill('lab-pilot');await page.locator('#password').fill(process.env.LAB_PASS);
  await page.locator('#kc-login').click();
  await page.getByRole('heading',{name:'Le tue applicazioni'}).waitFor({timeout:20000});
  assert.equal(new URL(page.url()).origin,origin);
  const cookies=await context.cookies(origin);const cookie=cookies.find(c=>c.name==='__Host-trama_access_session');
  assert.ok(cookie?.secure&&cookie?.httpOnly&&cookie.sameSite==='Lax');
  const remaining=cookie.expires-Date.now()/1000;assert.ok(remaining>0&&remaining<=602);
  assert.equal(lifetime(),'600');pass('actual OIDC session and browser cookie limited to 600 seconds');
  return cookie;
}
async function launch(page){return page.evaluate(async()=>{const r=await fetch('/api/launch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({applicationKey:'DOCENTE_OS'})});return {status:r.status,body:await r.json()};});}
async function revokeAtIdp(){
  // Disposable fixture administration; token never logged or written to disk.
  const r=await fetch(idp+'/realms/master/protocol/openid-connect/token',{method:'POST',body:new URLSearchParams({client_id:'admin-cli',grant_type:'password',username:'lab-admin',password:process.env.LAB_ADMIN_PASS})});assert.equal(r.status,200);const j=await r.json();assert.equal(typeof j.access_token,'string');
  const out=await fetch(idp+'/admin/realms/trama-lab/users/'+process.env.LAB_USER_ID+'/logout',{method:'POST',headers:{Authorization:'Bearer '+j.access_token}});assert.equal(out.status,204);
}
try{
  browser=await chromium.launch({headless:true});const context=await browser.newContext({ignoreHTTPSErrors:false});const page=await context.newPage();
  stage='positive login';await login(page,context);pass('browser real Keycloak authorization-code PKCE, verified TLS, Access session and protected launcher');
  const l=await launch(page);assert.equal(l.status,409);assert.equal(l.body.status,'NOT_FEDERATED');pass('authorized identity reaches existing governed non-federated launch boundary');
  stage='IdP backchannel logout';let before=statuses().length;await revokeAtIdp();await waitFor(()=>statuses().length>before);const got=statuses().slice(before);console.log('Keycloak delivery '+got.join(', '));assert.ok(got.includes('HTTP 200'));
  await waitFor(async()=>{const l=await launch(page);return l.status===401;});pass('real Keycloak notification revokes corresponding Access session');
  await page.reload();await page.getByRole('button',{name:'Accedi con l’identità professionale'}).waitFor();pass('revoked browser no longer reaches launcher');
  stage='RP logout';await login(page,context);before=statuses().length;await page.getByRole('button',{name:'Esci',exact:true}).click();
  // Keycloak may require confirmation without id_token_hint. Use the actual provider UI.
  await page.waitForLoadState('domcontentloaded');if(new URL(page.url()).origin===idp){const confirm=page.locator('#kc-logout, #kc-logout-confirm, button[name="logout"], input[name="logout"]').first();if(await confirm.count())await confirm.click();}
  await page.waitForURL(origin+'/',{timeout:20000});await page.getByRole('button',{name:'Accedi con l’identità professionale'}).waitFor();assert.equal((await launch(page)).status,401);pass('RP-initiated logout returns to registered origin and local session revoked');
  stage='missing notification';await login(page,context);writeFileSync(fault,'503');before=statuses().length;await revokeAtIdp();await waitFor(()=>statuses().length>before);assert.ok(statuses().slice(before).includes('HTTP 503'));
  const after=await launch(page);console.log('Missing-delivery launch status '+after.status);
  assert.equal(after.status,409);assert.equal(lifetime(),'600');pass('lost notification leaves only the bounded local session, not immediate revocation');
  // Preserve the real cookie while shifting the only active synthetic row back
  // in time; this tests server expiry, not a ten-minute real-time soak.
  stage='expiry with original browser cookie';const cookie=(await context.cookies(origin)).find(c=>c.name==='__Host-trama_access_session');assert.ok(cookie);
  const update=sql("UPDATE trama_access_private.access_sessions SET created_at=created_at-interval '601 seconds',absolute_expires_at=absolute_expires_at-interval '601 seconds' WHERE auth_method='OIDC_AUTH_CODE' AND revoked_at IS NULL AND absolute_expires_at>clock_timestamp() RETURNING extract(epoch FROM absolute_expires_at-created_at)::int");assert.equal(update.split('\n')[0],'600');assert.equal(update.split('\n').at(-1),'UPDATE 1');
  assert.equal((await launch(page)).status,401);pass('expired original cookie denied by server after controlled database timestamp shift');
  unlinkSync(fault);await page.reload();await page.getByRole('button',{name:'Accedi con l’identità professionale'}).waitFor();
  stage='interactive reauthentication';await page.getByRole('button',{name:'Accedi con l’identità professionale'}).click();await page.locator('#username').waitFor();assert.equal(new URL(page.url()).searchParams.get('prompt'),'login');pass('expiry requires interactive authorization; no silent renewal');
  await context.close();console.log('Browser qualification completed; expiry accelerated via isolated DB fixture, not wall-clock soak.');
}catch(e){console.error('FAIL stage: '+stage+' ('+e.name+')');process.exitCode=1;}
finally{if(existsSync(fault))unlinkSync(fault);await browser?.close();}
