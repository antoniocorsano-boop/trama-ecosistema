import {createRequire} from "node:module";
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";
const studio=resolve(import.meta.dirname,"..");
const {chromium}=createRequire(resolve(studio,"../../apps/gateway/package.json"))("@playwright/test");
const dir=resolve(process.argv[2]),archive=resolve(process.argv[3]),exe=process.argv[4];
const hash=b=>createHash("sha256").update(b).digest("hex");
const browser=await chromium.launch({executablePath:exe,headless:true,args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const report={deviceReal:false,results:[],studentAuthorized:false};
try{
  for(const profile of [{width:320,dpr:2,embedded:false},{width:390,dpr:2,embedded:false},{width:844,dpr:2,embedded:false},{width:390,dpr:1,embedded:true},{width:390,dpr:2,embedded:true}]){
    const {width,dpr,embedded}=profile;
    const label=(embedded?"touch":"world")+"-"+width+"-"+dpr;
    const context=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:dpr,isMobile:true,hasTouch:true,offline:true});
    const page=await context.newPage(),errors=[],network=[];
    page.on("pageerror",e=>errors.push(e.message));page.on("request",r=>{if(/^https?:/i.test(r.url()))network.push(r.url())});
    await page.goto(pathToFileURL(join(dir,embedded?"atlas-blender-mobile.html":"atlas-integration-test.html")).href);
    assert.equal(await page.locator("canvas").count(),0);
    if(embedded)await page.getByRole("button",{name:"Apri modello dimostrativo"}).tap();
    else{
      await page.getByRole("button",{name:/Ambiente 3-D/}).click();
      const input=page.getByLabel("Archivio Blender R2");
      const wrong=Buffer.from(readFileSync(archive));wrong[20]^=1;
      await input.setInputFiles({name:"alterato.zip",mimeType:"application/zip",buffer:wrong});
      await page.locator('[data-pilot-state="error"]').waitFor();assert.equal(await page.locator("canvas").count(),0);
      await input.setInputFiles(archive);
    }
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
    if(embedded){
      const box=await canvas.boundingBox();assert.ok(box);
      const cdp=await context.newCDPSession(page),x=box.x+box.width/2,y=box.y+box.height/2;
      await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
      await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:x+60,y}]});
      await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    }else await page.getByRole("button",{name:"Ruota a destra"}).click();
    await waitNew(original.frame.sequence);
    const rotated=await capture("rotated");
    assert.notEqual(rotated.frame.orbit,0);
    assert.notDeepEqual(rotated.frame.view,original.frame.view);
    assert.notEqual(rotated.pixel.sha,original.pixel.sha,"RED: rotated framebuffer must differ");
    assert.notEqual(rotated.shot,original.shot,"RED: rotated screenshot must differ");
    await page.getByRole("button",{name:"Ripristina inquadratura"}).tap();
    await waitNew(rotated.frame.sequence,true);
    const restored=await capture("restored");
    const result={profile,original,rotated,restored,metrics:m,errors,network};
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
    if(!embedded){await page.getByRole("button",{name:/Illustrata 2-D/}).click();assert.equal(await page.getByLabel("Archivio Blender R2").count(),0);}
    assert.deepEqual(network,[]);assert.deepEqual(errors,[]);
    result.passed=true;
    console.log(JSON.stringify({profile,metrics:m,timing,exactFramebuffer:true,exactScreenshot:true,exactCamera:true}));
    await context.close();
  }
  report.status="PASS_RENDER_RESTORATION";
}finally{
  writeFileSync(join(dir,"render-qualification.json"),JSON.stringify(report,null,2));
  await browser.close();
}
