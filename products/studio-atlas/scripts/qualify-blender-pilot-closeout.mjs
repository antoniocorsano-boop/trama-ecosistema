import {createRequire} from "node:module";
import {createHash,randomBytes} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
import {spawn} from "node:child_process";
import net from "node:net";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";
import sharp from "sharp";
import {viewportCrop} from "./canvas-viewport-capture.mjs";
const studio=resolve(import.meta.dirname,"..");
const {chromium}=createRequire(resolve(studio,"../../apps/gateway/package.json"))("@playwright/test");
const dir=resolve(process.argv[2]),archive=resolve(process.argv[3]),exe=process.argv[4];
const hash=b=>createHash("sha256").update(b).digest("hex");
const prior=JSON.parse(readFileSync(join(dir,"r5-diagnosis.json"),"utf8"));
assert.equal(prior.status,"DIAGNOSTIC_COMPLETE");
assert.equal(prior.results.length,8);
assert.ok(prior.results.every(r=>r.passed===true));
const reserve=net.createServer();await new Promise(r=>reserve.listen(0,"127.0.0.1",r));
const port=reserve.address().port;await new Promise(r=>reserve.close(r));
const origin="http://127.0.0.1:"+port,token=randomBytes(32);
const password=token.toString("base64url"),digest=hash(token);
const auth="Basic "+Buffer.from("beta:"+password).toString("base64");
const child=spawn(process.execPath,["scripts/start-beta.mjs"],{cwd:studio,env:{PATH:process.env.PATH,HOME:process.env.HOME,NEXT_TELEMETRY_DISABLED:"1",PORT:String(port),STUDIO_ATLAS_BETA_ACCESS_SHA256:digest},stdio:["ignore","pipe","pipe"]});
let logs="",startupError;
child.once("error",e=>{startupError=e;});
const closed=new Promise(r=>child.once("close",r));
child.stdout.on("data",v=>logs+=v);child.stderr.on("data",v=>logs+=v);
let browser;
const report={schema:"atlas.blender.closeout/v1",studentAuthorized:false,publishable:false,realDeviceQualified:false,independentReview:false,profiles:[],offline:[],failures:[]};
const save=()=>writeFileSync(join(dir,"closeout-results.json"),JSON.stringify(report,null,2));
try{
  let started=false;
  for(let i=0;i<100;i++){
    if(startupError)throw startupError;
    if(child.exitCode!==null)throw Error("Beta process exited");
    try{const res=await fetch(origin);if(res.status===401){started=true;break;}}catch{}
    await new Promise(r=>setTimeout(r,200));
  }
  assert.ok(started,"Protected beta startup failed");
  for(const path of ["/","/studio-sw.js","/pwa/manifest.webmanifest","/percorso/pw-strategy-selection-01-museo-zero"]){
    const res=await fetch(origin+path);assert.equal(res.status,401);assert.match(res.headers.get("cache-control"),/no-store/);
    const ok=await fetch(origin+path,{headers:{Authorization:auth}});assert.equal(ok.status,200);assert.match(ok.headers.get("cache-control"),/no-store/);
  }
  const denied=await fetch(origin+"/api/visual-factory/execute",{method:"POST",headers:{Authorization:auth,Origin:origin,"Content-Type":"application/json"},body:"{}"});
  assert.equal(denied.status,403);
  report.protectedBeta=true;
  browser=await chromium.launch({executablePath:exe,headless:true,args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  async function exercise({width,dpr,offline}){
    const context=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:dpr,isMobile:true,hasTouch:true,offline,httpCredentials:offline?undefined:{username:"beta",password,origin}});
    const page=await context.newPage(),errors=[],external=[],writes=[];
    const cdp=await context.newCDPSession(page);
    const eventTrace=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.on("request",r=>{if(/^https?:/.test(r.url())&&(offline||!r.url().startsWith(origin+"/")))external.push(r.url().split("?")[0]);if(!["GET","HEAD"].includes(r.method()))writes.push(r.method());});
    await context.route("**/*",route=>{const url=route.request().url();if(/^https?:/.test(url)&&(offline||!url.startsWith(origin+"/")))return route.abort();return route.continue();});
    try{
      if(offline){
        await page.goto(pathToFileURL(join(dir,"atlas-blender-mobile.html")).href);
        await page.getByRole("button",{name:"Apri modello dimostrativo"}).tap();
      }else{
        await page.goto(origin+"/");
        await page.getByRole("button",{name:"Apri MUSEO ZERO"}).click();
        await page.waitForURL(/\/percorso\/pw-strategy-selection-01-museo-zero$/);
        await page.getByRole("navigation",{name:"Fasi del Percorso"}).getByRole("button",{name:"Mondo"}).click();
        await page.getByRole("heading",{name:"Il mondo, a partire dalle scene"}).waitFor();
        await page.getByRole("button",{name:/Ambiente 3-D/}).click();
        const input=page.getByLabel("Archivio Blender R2");
        const wrong=Buffer.from(readFileSync(archive));wrong[20]^=1;
        await input.setInputFiles({name:"alterato.zip",mimeType:"application/zip",buffer:wrong});
        await page.locator('[data-pilot-state="error"]').waitFor();assert.equal(await page.locator("canvas").count(),0);
      }
      const baseline=offline?null:await page.evaluate(()=>localStorage.getItem("studio-atlas.projects.v0.1"));
      if(!offline)assert.ok(baseline,"Project fixture not persisted");
      if(!offline)await page.getByLabel("Archivio Blender R2").setInputFiles(archive);
      await page.locator('[data-pilot-state="ready"]').waitFor({timeout:30000});
      const canvas=page.getByRole("img",{name:"Modello rurale tridimensionale"});
      await page.waitForFunction(()=>!!document.querySelector("canvas[data-pilot-frame]"));
      const frames=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      const current=()=>canvas.evaluate(c=>JSON.parse(c.getAttribute("data-pilot-frame")));
      async function center(el){
        await el.evaluate(e=>e.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"}));await frames();
        const p=await el.evaluate(e=>{const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,hit:e.contains(document.elementFromPoint(x,y))};});
        assert.ok(p.hit);return p;
      }
      async function touch(el){
        const p=await center(el);
        await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:p.x,y:p.y,id:0}]});
        await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});await frames();
      }
      async function capture(label){
        await canvas.evaluate(e=>e.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"}));await frames();
        const f=await current();
        const sha=await canvas.evaluate(async c=>{
          const gl=c.getContext("webgl");if(!gl?.getContextAttributes()?.preserveDrawingBuffer)throw Error("Frame retention missing");
          const a=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,a);
          if(gl.getError()!==gl.NO_ERROR)throw Error("ReadPixels error");
          let varied=false;for(let i=4;i<a.length;i+=4)if(a[i]!==a[0]||a[i+1]!==a[1]||a[i+2]!==a[2]){varied=true;break;}
          if(!varied)throw Error("Blank frame");
          return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",a)),x=>x.toString(16).padStart(2,"0")).join("");
        });
        const readGeometry=()=>canvas.evaluate(e=>{
          const r=e.getBoundingClientRect(),v=window.visualViewport;
          if(!v)throw Error("Visual viewport unavailable");
          const hit=[[.5,.5],[.1,.1],[.9,.1],[.1,.9],[.9,.9]].every(([x,y])=>document.elementFromPoint(r.left+r.width*x,r.top+r.height*y)===e);
          return {x:r.x-v.offsetLeft,y:r.y-v.offsetTop,width:r.width,height:r.height,vw:v.width,vh:v.height,scale:v.scale,dpr:window.devicePixelRatio,hit};
        });
        const prefix=(offline?"offline":"beta")+"-"+width+"-"+dpr+"-"+label;
        const before=await readGeometry();
        const viewport=await page.screenshot({fullPage:false,scale:"device",path:join(dir,prefix+"-viewport.png")});
        const after=await readGeometry(),afterFrame=await current();
        const meta=await sharp(viewport).metadata();
        writeFileSync(join(dir,prefix+"-geometry.json"),JSON.stringify({before,after,viewportWidth:meta.width,viewportHeight:meta.height,frame:f,afterFrame,framebufferSha256:sha},null,2));
        assert.deepEqual(after,before,"Canvas geometry changed during viewport capture");
        assert.equal(afterFrame.orbit,f.orbit,"Orbit changed during capture");
        assert.deepEqual(afterFrame.view,f.view);
        assert.deepEqual(afterFrame.projection,f.projection);
        const crop=viewportCrop(before,meta.width,meta.height);
        const png=await sharp(viewport).extract(crop).png().toBuffer();
        const stats=await sharp(png).stats();
        assert.ok(stats.channels.slice(0,3).some(c=>c.min<c.max),"Uniform canvas screenshot");
        writeFileSync(join(dir,prefix+".png"),png);
        const shot=hash(png);
        writeFileSync(join(dir,prefix+"-geometry.json"),JSON.stringify({before,after,crop,viewportWidth:meta.width,viewportHeight:meta.height,frame:f,afterFrame,framebufferSha256:sha,shotSha256:shot},null,2));
        return {f,sha,shot,crop};
      }
      await page.evaluate(()=>{
        document.addEventListener("click",e=>{const b=e.target instanceof Element?e.target.closest("button"):null;if(b?.textContent?.trim()==="Ripristina inquadratura")window.__pilotResetClick={trusted:e.isTrusted,pointerType:e.pointerType};},true);
      });
      const first=await capture("original");assert.equal(first.f.orbit,0);
      const p=await center(canvas);
      await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:p.x,y:p.y,id:0}]});
      for(const delta of [15,30,45,60]){
        await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:p.x+delta,y:p.y,id:0}]});await frames();
      }
      await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});await frames();
      const rotated=await capture("rotated");assert.notEqual(rotated.f.orbit,0);assert.notEqual(rotated.sha,first.sha);assert.equal(rotated.crop.width,first.crop.width);assert.equal(rotated.crop.height,first.crop.height);assert.notEqual(rotated.shot,first.shot);
      await touch(page.getByRole("button",{name:"Ripristina inquadratura"}));
      await page.waitForFunction(seq=>{const f=JSON.parse(document.querySelector("canvas[data-pilot-frame]").getAttribute("data-pilot-frame"));return f.sequence>seq&&f.orbit===0;},rotated.f.sequence,{timeout:10000});
      const resetEvent=await page.evaluate(()=>window.__pilotResetClick);assert.equal(resetEvent?.trusted,true);assert.equal(resetEvent?.pointerType,"touch");
      const restored=await capture("restored");
      assert.deepEqual(restored.f.view,first.f.view);assert.deepEqual(restored.f.projection,first.f.projection);assert.equal(restored.sha,first.sha);assert.equal(restored.crop.width,first.crop.width);assert.equal(restored.crop.height,first.crop.height);assert.equal(restored.shot,first.shot);
      await touch(page.getByRole("button",{name:"Misura 120 fotogrammi"}));
      await page.locator("[data-pilot-benchmark]").waitFor({timeout:120000});
      const timing=JSON.parse(await page.locator("[data-pilot-benchmark]").getAttribute("data-pilot-benchmark"));
      assert.equal(timing.frames,120);assert.ok(timing.medianMs>0&&timing.p95Ms>=timing.medianMs);
      await touch(page.getByRole("button",{name:"Chiudi prova Blender"}));
      await page.locator('[data-pilot-state="idle"]').waitFor();assert.equal(await page.locator("canvas").count(),0);
      if(!offline){
        await page.getByRole("button",{name:/Illustrata 2-D/}).click();
        assert.equal(await page.getByLabel("Archivio Blender R2").count(),0);
        assert.equal(await page.evaluate(()=>localStorage.getItem("studio-atlas.projects.v0.1")),baseline,"Project changed during preview");
        await page.reload();await page.getByRole("navigation",{name:"Fasi del Percorso"}).getByRole("button",{name:"Mondo"}).click();
        assert.equal(await page.locator("canvas").count(),0);
        assert.equal(await page.evaluate(()=>localStorage.getItem("studio-atlas.projects.v0.1")),baseline,"Project changed after reload");
      }
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
      assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.deepEqual(writes,[]);
      const result={width,dpr,offline,passed:true,timing,exactRestoration:true,realDevice:false,projectUnchanged:offline?null:true};
      (offline?report.offline:report.profiles).push(result);save();console.log(JSON.stringify(result));
    }finally{await context.close();}
  }
  const profiles=[...([320,390,844].map(width=>({width,dpr:2,offline:false}))),...([1,2].map(dpr=>({width:390,dpr,offline:true})))];
  for(const profile of profiles){
    try{await exercise(profile);}
    catch(error){
      const message=String(error?.message||error).split(password).join("[redacted]").split(digest).join("[redacted]").split(auth).join("[redacted]");
      report.failures.push({...profile,message});save();
      console.error(JSON.stringify({...profile,passed:false,message}));
    }
  }
  if(report.failures.length){report.status="FAIL_PROTECTED_BETA_GLTF_OR_OFFLINE_BROWSER";throw Error("Failed profiles: "+report.failures.length+"/"+profiles.length);}
  assert.equal(report.profiles.length,3);assert.equal(report.offline.length,2);
  report.status="PASS_PROTECTED_BETA_GLTF_AND_OFFLINE_BROWSER";
}finally{
  save();if(browser)await browser.close();
  if(child.exitCode===null&&child.signalCode===null)child.kill("SIGTERM");
  await closed;
  if(logs.includes(password)||logs.includes(digest)||logs.includes(auth))throw Error("Credential disclosed in process logs");
  writeFileSync(join(dir,"beta-process.log"),logs);
}
