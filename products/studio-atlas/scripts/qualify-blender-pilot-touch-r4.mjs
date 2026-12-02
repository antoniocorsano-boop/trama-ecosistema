import {createRequire} from "node:module";
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";
const studio=resolve(import.meta.dirname,"..");
const {chromium}=createRequire(resolve(studio,"../../apps/gateway/package.json"))("@playwright/test");
const inputDir=resolve(process.argv[2]),dir=resolve(process.argv[3]),exe=process.argv[4];
const hash=b=>createHash("sha256").update(b).digest("hex");
const browser=await chromium.launch({executablePath:exe,headless:true,args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const report={deviceReal:false,applicationChanged:false,baselineArtifact:15574158759,results:[],studentAuthorized:false};
try{
  for(const profile of [{width:390,dpr:1,embedded:true},{width:390,dpr:2,embedded:true}]){
    const {width,dpr,embedded}=profile;
    const label=(embedded?"touch":"world")+"-"+width+"-"+dpr;
    const context=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:dpr,isMobile:true,hasTouch:true,offline:true});
    const page=await context.newPage(),errors=[],network=[];
    page.on("pageerror",e=>errors.push(e.message));page.on("request",r=>{if(/^https?:/i.test(r.url()))network.push(r.url())});
    await page.goto(pathToFileURL(join(inputDir,"atlas-blender-mobile.html")).href);
    assert.equal(await page.locator("canvas").count(),0);
    const trace=[];
    page.on("console",msg=>{
      if(msg.text().startsWith("PILOT_EVENT ")) {
        const e=JSON.parse(msg.text().slice(12));
        trace.push(e);
        writeFileSync(join(dir,label+"-events.json"),JSON.stringify(trace,null,2));
      }
    });
    await page.evaluate(()=>{
      for(const type of ["pointerdown","pointermove","pointerup","pointercancel","gotpointercapture","lostpointercapture","touchstart","touchmove","touchend","touchcancel","click"]){
        document.addEventListener(type,e=>{
          const t=e.target, button=t instanceof Element?t.closest("button"):null;
          const c=document.querySelector("canvas[data-pilot-frame]");
          console.log("PILOT_EVENT "+JSON.stringify({type:e.type,target:button?.textContent?.trim()??t?.nodeName,trusted:e.isTrusted,pointerType:e.pointerType??null,pointerId:e.pointerId??null,x:e.clientX??null,y:e.clientY??null,sequence:c?JSON.parse(c.getAttribute("data-pilot-frame")).sequence:null,scrollY}));
        },{capture:true,passive:true});
      }
    });
    await page.getByRole("button",{name:"Apri modello dimostrativo"}).tap();
    await page.locator('[data-pilot-state="ready"]').waitFor({timeout:30000});
    const canvas=page.getByRole("img",{name:"Modello rurale tridimensionale"});
    const frame=async()=>JSON.parse(await canvas.getAttribute("data-pilot-frame"));
    await page.waitForFunction(()=>!!document.querySelector("canvas[data-pilot-frame]"));
    const waitNew=async(before,reset=false)=>page.waitForFunction(({before,reset})=>{
      const c=document.querySelector("canvas[data-pilot-frame]");
      if(!c)return false;
      const f=JSON.parse(c.getAttribute("data-pilot-frame"));
      return f.sequence>before && (!reset||f.orbit===0);
    },{before,reset});
    const getMetrics=async()=>JSON.parse(await page.locator("[data-pilot-metrics]").getAttribute("data-pilot-metrics"));
    const geometry=()=>canvas.evaluate(c=>{const r=c.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,scrollX,scrollY,dpr:devicePixelRatio,pixelW:c.width,pixelH:c.height};});
    const waitFrame=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    async function capture(name){
      await canvas.evaluate(c=>c.scrollIntoView({block:"start",inline:"nearest",behavior:"instant"}));
      await waitFrame();
      const g=await geometry(),f=await frame();
      const pixel=await canvas.evaluate(async c=>{
        const gl=c.getContext("webgl");
        if(!gl||!gl.getContextAttributes()?.preserveDrawingBuffer)throw Error("Framebuffer not preserved");
        const a=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
        gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,a);
        if(gl.getError()!==gl.NO_ERROR)throw Error("Framebuffer read failed");
        const sha=await crypto.subtle.digest("SHA-256",a);
        const first=a.slice(0,4);let varied=false;
        for(let i=4;i<a.length;i+=4)if(a[i]!==first[0]||a[i+1]!==first[1]||a[i+2]!==first[2]){varied=true;break;}
        return {sha:Array.from(new Uint8Array(sha),x=>x.toString(16).padStart(2,"0")).join(""),varied};
      });
      assert.ok(pixel.varied,"Blank framebuffer");
      const shot=hash(await canvas.screenshot({path:join(dir,label+"-"+name+".png")}));
      assert.deepEqual(await geometry(),g,"Screenshot changed geometry");
      return {geometry:g,frame:f,pixel,shot};
    }
    const original=await capture("original");
    assert.equal(original.frame.orbit,0);
    const m=await getMetrics();assert.equal(m.meshes,9);assert.equal(m.triangles,108);assert.ok(m.pixelRatio<=1.5);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
    {
      const box=await canvas.boundingBox();assert.ok(box);
      const cdp=await context.newCDPSession(page),x=box.x+box.width/2,y=box.y+box.height/2;
      await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
      await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:x+60,y}]});
      await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    }
    await waitNew(original.frame.sequence);
    const rotated=await capture("rotated");
    assert.notEqual(rotated.frame.orbit,0);
    assert.notDeepEqual(rotated.frame.view,original.frame.view);
    assert.notEqual(rotated.pixel.sha,original.pixel.sha,"RED: rotated framebuffer must differ");
    assert.notEqual(rotated.shot,original.shot,"RED: rotated screenshot must differ");
    const resetButton=page.getByRole("button",{name:"Ripristina inquadratura"});
    // A real tap after explicitly centering the control; no synthetic click fallback.
    await resetButton.evaluate(el=>el.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"}));
    await waitFrame();
    const hit=await resetButton.evaluate(el=>{
      const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
      return {x,y,width:r.width,height:r.height,hit:el.contains(document.elementFromPoint(x,y)),scrollY,viewport:visualViewport?.height};
    });
    writeFileSync(join(dir,label+"-reset-target.json"),JSON.stringify(hit,null,2));
    assert.ok(hit.hit,"Reset control not hittable");
    const resetStart=trace.length;
    const resetCDP=await context.newCDPSession(page);
    await resetCDP.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:hit.x,y:hit.y,id:1}]});
    await resetCDP.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    await page.waitForFunction(()=>JSON.parse(document.querySelector("canvas[data-pilot-frame]").getAttribute("data-pilot-frame")).orbit===0,null,{timeout:10000});
    await waitNew(rotated.frame.sequence,true);
    const resetEvents=trace.slice(resetStart);
    assert.ok(resetEvents.some(e=>e.type==="pointerdown"&&e.pointerType==="touch"&&e.target==="Ripristina inquadratura"&&e.trusted),"Missing trusted touch press");
    assert.ok(resetEvents.some(e=>e.type==="click"&&e.target==="Ripristina inquadratura"&&e.trusted),"Missing trusted reset activation");

    const restored=await capture("restored");
    const result={profile,original,rotated,restored,metrics:m,errors,network,hit,resetEvents};
    report.results.push(result);
    writeFileSync(join(dir,"render-qualification.json"),JSON.stringify(report,null,2));
    assert.deepEqual(restored.geometry,original.geometry);
    assert.deepEqual(restored.frame.view,original.frame.view,"Camera matrix did not restore");
    assert.deepEqual(restored.frame.projection,original.frame.projection);
    assert.equal(restored.pixel.sha,original.pixel.sha,"Framebuffer did not restore");
    assert.equal(restored.shot,original.shot,"Presented screenshot did not restore");
    assert.equal((await getMetrics()).orbit,0);
    await page.getByRole("button",{name:"Misura 120 fotogrammi"}).tap();
    await page.locator("[data-pilot-benchmark]").waitFor({timeout:120000});
    const timing=JSON.parse(await page.locator("[data-pilot-benchmark]").getAttribute("data-pilot-benchmark"));
    assert.equal(timing.frames,120);assert.ok(timing.medianMs>0&&timing.p95Ms>=timing.medianMs);
    result.timing=timing;
    await page.getByRole("button",{name:"Chiudi prova Blender"}).tap();
    await page.locator('[data-pilot-state="idle"]').waitFor();assert.equal(await page.locator("canvas").count(),0);
    assert.deepEqual(network,[]);assert.deepEqual(errors,[]);
    result.passed=true;
    console.log(JSON.stringify({profile,metrics:m,timing,exactFramebuffer:true,exactScreenshot:true,exactCamera:true}));
    await context.close();
  }
  report.status="PASS_RESIDUAL_TOUCH_RESTORATION";
}finally{
  writeFileSync(join(dir,"render-qualification.json"),JSON.stringify(report,null,2));
  await browser.close();
}
