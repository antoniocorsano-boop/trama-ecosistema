import {createRequire} from "node:module";
import {createHash} from "node:crypto";
import {writeFileSync} from "node:fs";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";
const studio=resolve(import.meta.dirname,"..");
const {chromium}=createRequire(resolve(studio,"../../apps/gateway/package.json"))("@playwright/test");
const input=resolve(process.argv[2]),out=resolve(process.argv[3]),exe=process.argv[4];
const hash=b=>createHash("sha256").update(b).digest("hex");
const browser=await chromium.launch({executablePath:exe,headless:true,args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const report={baselineArtifact:15572483075,applicationChanged:false,deviceReal:false,results:[]};
try{
  for(const dpr of [1,2]){
    const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:dpr,isMobile:true,hasTouch:true,offline:true});
    const page=await context.newPage(),errors=[],network=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.on("request",r=>{if(/^https?:/i.test(r.url()))network.push(r.url())});
    await page.goto(pathToFileURL(join(input,"atlas-blender-mobile.html")).href);
    assert.equal(await page.locator("canvas").count(),0);
    await page.getByRole("button",{name:"Apri modello dimostrativo"}).tap();
    await page.locator('[data-pilot-state="ready"]').waitFor({timeout:30000});
    const canvas=page.getByRole("img",{name:"Modello rurale tridimensionale"});
    const getMetrics=async()=>JSON.parse(await page.locator("[data-pilot-metrics]").getAttribute("data-pilot-metrics"));
    const geometry=()=>canvas.evaluate(c=>{const r=c.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,scrollX,scrollY,dpr:devicePixelRatio,pixelW:c.width,pixelH:c.height,viewport:visualViewport?.height,scale:visualViewport?.scale};});
    const waitFrame=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    async function stable(label){
      await canvas.evaluate(c=>c.scrollIntoView({block:"start",inline:"nearest",behavior:"instant"}));
      await waitFrame();
      const before=await geometry();
      const bytes=await canvas.screenshot({path:join(out,label+"-"+dpr+".png")});
      const after=await geometry();
      assert.deepEqual(after,before,"Capture altered geometry");
      return {sha:hash(bytes),geometry:after};
    }
    const originalRaw=await canvas.screenshot({path:join(out,"r1-original-"+dpr+".png")});
    const originalRawGeometry=await geometry();
    const original=await stable("canonical-original");
    const box=await canvas.boundingBox();assert.ok(box);
    const cdp=await context.newCDPSession(page);
    const x=box.x+box.width/2,y=box.y+box.height/2;
    await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
    await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:x+60,y}]});
    await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    const rotated=await stable("canonical-rotated");
    assert.deepEqual(rotated.geometry,original.geometry,"Rotation changed capture geometry");
    assert.notEqual(rotated.sha,original.sha,"Negative control: gesture must alter rendered pixels");
    await page.getByRole("button",{name:"Ripristina inquadratura"}).tap();
    const restoredRaw=await canvas.screenshot({path:join(out,"r1-restored-"+dpr+".png")});
    const restoredRawGeometry=await geometry();
    const metrics=await getMetrics();
    const restored=await stable("canonical-restored");
    const result={dpr,originalRaw:{sha:hash(originalRaw),geometry:originalRawGeometry},restoredRaw:{sha:hash(restoredRaw),geometry:restoredRawGeometry},original,rotated,restored,metrics,errors,network,rawMismatch:hash(originalRaw)!==hash(restoredRaw),exactRestoration:original.sha===restored.sha};
    report.results.push(result);
    writeFileSync(join(out,"touch-diagnosis.json"),JSON.stringify(report,null,2));
    console.log(JSON.stringify(result));
    assert.equal(metrics.orbit,0,"Camera orbit did not reset");
    assert.deepEqual(restored.geometry,original.geometry,"Restored capture geometry differs");
    assert.equal(restored.sha,original.sha,"Pixel-exact restoration not proven at fixed geometry");
    assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
    await page.getByRole("button",{name:"Misura 120 fotogrammi"}).tap();
    await page.locator("[data-pilot-benchmark]").waitFor({timeout:120000});
    const timing=JSON.parse(await page.locator("[data-pilot-benchmark]").getAttribute("data-pilot-benchmark"));
    assert.equal(timing.frames,120);assert.ok(timing.medianMs>0&&timing.p95Ms>=timing.medianMs);
    result.timing=timing;
    await page.getByRole("button",{name:"Chiudi prova Blender"}).tap();
    await page.locator('[data-pilot-state="idle"]').waitFor();assert.equal(await page.locator("canvas").count(),0);
    await context.close();
  }
  report.status="PASS_FIXED_CAPTURE_TOUCH";
  console.log(JSON.stringify(report));
}finally{
  writeFileSync(join(out,"touch-diagnosis.json"),JSON.stringify(report,null,2));
  await browser.close();
}
