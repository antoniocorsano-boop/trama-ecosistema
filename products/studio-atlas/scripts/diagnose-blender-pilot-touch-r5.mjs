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
const report={schema:"atlas.touch.diagnosis/v1",baselineArtifact:15574158759,applicationChanged:false,deviceReal:false,studentAuthorized:false,results:[]};
const save=()=>writeFileSync(join(out,"diagnosis.json"),JSON.stringify(report,null,2));
async function run(dpr,mode){
  const result={dpr,mode,trace:[],phases:[],errors:[],network:[]};
  report.results.push(result);
  const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:dpr,isMobile:true,hasTouch:true,offline:true});
  const page=await context.newPage();
  const cdp=await context.newCDPSession(page);
  page.on("pageerror",e=>result.errors.push(e.message));
  page.on("request",r=>{if(/^https?:/i.test(r.url()))result.network.push(r.url())});
  page.on("console",msg=>{
    if(msg.text().startsWith("PILOT_TRACE ")){
      result.trace.push(JSON.parse(msg.text().slice(12)));save();
    }
  });
  const control=mode==="native-control";
  const waitFrames=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const getFrame=()=>page.evaluate(()=>{const c=document.querySelector("canvas[data-pilot-frame]");return c?JSON.parse(c.getAttribute("data-pilot-frame")):null});
  async function phase(name,fn){
    const row={name,traceStart:result.trace.length};
    result.phases.push(row);
    try{row.value=await fn();row.ok=true;}
    catch(e){row.ok=false;row.error=String(e);}
    row.traceEnd=result.trace.length;
    row.events=result.trace.slice(row.traceStart,row.traceEnd);
    save();return row;
  }
  async function center(locator){
    await locator.evaluate(el=>el.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"}));
    await waitFrames();
    const p=await locator.evaluate(el=>{
      const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
      return {x,y,hit:el.contains(document.elementFromPoint(x,y)),scrollY,viewport:visualViewport?.height,scale:visualViewport?.scale};
    });
    assert.ok(p.hit,"Target not hit-testable");
    return p;
  }
  async function tap(locator,method){
    const p=await center(locator);
    if(method==="cdp"){
      await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:p.x,y:p.y,id:0}]});
      await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    }else{
      await page.touchscreen.tap(p.x,p.y);
    }
    await waitFrames();return p;
  }
  async function drag(locator){
    const p=await center(locator);
    await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:p.x,y:p.y,id:0}]});
    for(const delta of [15,30,45,60]){
      await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:p.x+delta,y:p.y,id:0}]});
      await waitFrames();
    }
    await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    await waitFrames();
    return p;
  }
  try{
    if(control){
      await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="surface" style="width:300px;height:220px;touch-action:none;background:#ccc">Superficie di controllo</div><button id="native" style="min-height:48px">Ripristina controllo</button><output id="count">0</output>');
      await page.evaluate(()=>{
        const surface=document.getElementById("surface");
        surface.addEventListener("pointerdown",e=>surface.setPointerCapture(e.pointerId));
        document.getElementById("native").addEventListener("click",()=>{const out=document.getElementById("count");out.textContent=String(Number(out.textContent)+1);});
      });
    }else await page.goto(pathToFileURL(join(input,"atlas-blender-mobile.html")).href);
    await page.evaluate(()=>{
      for(const type of ["pointerdown","pointermove","pointerup","pointercancel","gotpointercapture","lostpointercapture","touchstart","touchmove","touchend","touchcancel","click"]){
        document.addEventListener(type,e=>{
          const target=e.target;
          const button=target instanceof Element?target.closest("button"):null;
          const canvas=document.querySelector("canvas[data-pilot-frame]");
          const frame=canvas?JSON.parse(canvas.getAttribute("data-pilot-frame")):null;
          console.log("PILOT_TRACE "+JSON.stringify({type:e.type,target:button?.textContent?.trim()??target?.id??target?.nodeName,trusted:e.isTrusted,pointerType:e.pointerType??null,pointerId:e.pointerId??null,x:e.clientX??null,y:e.clientY??null,defaultPrevented:e.defaultPrevented,sequence:frame?.sequence??null,orbit:frame?.orbit??null,scrollY}));
        },{capture:true,passive:true});
      }
    });
    if(control){
      await phase("native-before-drag",async()=>{
        await tap(page.locator("#native"),"cdp");
        assert.equal(await page.locator("#count").textContent(),"1");
        return {clickCount:1};
      });
      await phase("native-drag",()=>drag(page.locator("#surface")));
      await phase("native-after-drag",async()=>{
        await tap(page.locator("#native"),"cdp");
        assert.equal(await page.locator("#count").textContent(),"2");
        return {clickCount:2};
      });
      return;
    }
    const open=await phase("open",async()=>{
      await page.getByRole("button",{name:"Apri modello dimostrativo"}).tap();
      await page.locator('[data-pilot-state="ready"]').waitFor({timeout:15000});
      await page.waitForFunction(()=>!!document.querySelector("canvas[data-pilot-frame]"));
      return await getFrame();
    });
    if(!open.ok)return;
    const canvas=page.getByRole("img",{name:"Modello rurale tridimensionale"});
    const reset=page.getByRole("button",{name:"Ripristina inquadratura"});
    async function capture(name){
      await canvas.evaluate(el=>el.scrollIntoView({block:"start",inline:"nearest",behavior:"instant"}));
      await waitFrames();
      const f=await getFrame();
      const pixel=await canvas.evaluate(async c=>{
        const gl=c.getContext("webgl");
        if(!gl?.getContextAttributes()?.preserveDrawingBuffer)throw Error("Framebuffer not preserved");
        const a=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
        gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,a);
        if(gl.getError()!==gl.NO_ERROR)throw Error("Framebuffer read error");
        let varied=false;for(let i=4;i<a.length;i+=4)if(a[i]!==a[0]||a[i+1]!==a[1]||a[i+2]!==a[2]){varied=true;break;}
        const digest=await crypto.subtle.digest("SHA-256",a);
        return {varied,sha:Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("")};
      });
      assert.ok(pixel.varied,"Blank framebuffer");
      const screenshot=hash(await canvas.screenshot({path:join(out,mode+"-"+dpr+"-"+name+".png")}));
      const geometry=await canvas.evaluate(c=>{const r=c.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,scrollY,pixelW:c.width,pixelH:c.height};});
      return {frame:f,pixel,screenshot,geometry};
    }
    const first=await phase("original",()=>capture("original"));
    if(!first.ok)return;
    const origin=first.value;
    const moved=await phase(mode==="app-control"?"rotate-button":"drag",async()=>{
      if(mode==="app-control")await page.getByRole("button",{name:"Ruota a destra"}).tap();
      else await drag(canvas);
      await page.waitForFunction(seq=>{const f=JSON.parse(document.querySelector("canvas[data-pilot-frame]").getAttribute("data-pilot-frame"));return f.sequence>seq&&f.orbit!==0;},origin.frame.sequence,{timeout:5000});
      const c=await capture("rotated");
      assert.notDeepEqual(c.frame.view,origin.frame.view);
      assert.notEqual(c.pixel.sha,origin.pixel.sha);
      assert.notEqual(c.screenshot,origin.screenshot);
      return c;
    });
    if(!moved.ok)return;
    const rotated=moved.value;
    const tapped=await phase("reset-touch-delivery",async()=>{
      const start=result.trace.length;
      const hit=await tap(reset,mode==="app-drag-touchscreen"?"touchscreen":"cdp");
      await page.waitForTimeout(300);
      const events=result.trace.slice(start);
      const down=events.some(e=>e.type==="pointerdown"&&e.pointerType==="touch"&&e.target==="Ripristina inquadratura"&&e.trusted);
      const click=events.some(e=>e.type==="click"&&e.target==="Ripristina inquadratura"&&e.trusted);
      return {hit,down,click,frame:await getFrame(),events};
    });
    await phase("application-reset-state",async()=>{
      assert.ok(tapped.ok&&tapped.value.down&&tapped.value.click,"Trusted touch activation absent");
      await page.waitForFunction(seq=>{const f=JSON.parse(document.querySelector("canvas[data-pilot-frame]").getAttribute("data-pilot-frame"));return f.sequence>seq&&f.orbit===0;},rotated.frame.sequence,{timeout:5000});
      return await getFrame();
    });
    await phase("exact-render-restoration",async()=>{
      const c=await capture("restored");
      assert.equal(c.frame.orbit,0);
      assert.deepEqual(c.frame.view,origin.frame.view);
      assert.deepEqual(c.frame.projection,origin.frame.projection);
      assert.deepEqual(c.geometry,origin.geometry);
      assert.equal(c.pixel.sha,origin.pixel.sha);
      assert.equal(c.screenshot,origin.screenshot);
      return c;
    });
    // Diagnostic fallback distinguishes app callback from touch delivery; never qualifies touch.
    if(!result.phases.find(p=>p.name==="application-reset-state")?.ok){
      await phase("diagnostic-mouse-reset-not-qualification",async()=>{
        await reset.click();
        await page.waitForFunction(()=>JSON.parse(document.querySelector("canvas[data-pilot-frame]").getAttribute("data-pilot-frame")).orbit===0,null,{timeout:5000});
        return await getFrame();
      });
    }
  }catch(e){result.error=String(e);}
  finally{
    result.passed=!result.error&&result.errors.length===0&&result.network.length===0&&result.phases.length>0&&result.phases.every(p=>p.ok);
    console.log("R5_CASE "+JSON.stringify({dpr,mode,passed:result.passed,phases:result.phases.map(p=>({name:p.name,ok:p.ok,error:p.error,value:p.name==="reset-touch-delivery"?p.value:undefined})),error:result.error}));
    save();await context.close();
  }
}
try{
  for(const dpr of [1,2])for(const mode of ["native-control","app-control","app-drag-cdp","app-drag-touchscreen"])await run(dpr,mode);
  report.status="DIAGNOSTIC_COMPLETE";
  save();
  console.log("R5_SUMMARY "+JSON.stringify(report.results.map(r=>({dpr:r.dpr,mode:r.mode,passed:r.passed,phases:r.phases.map(p=>({name:p.name,ok:p.ok}))}))));
}finally{save();await browser.close();}
