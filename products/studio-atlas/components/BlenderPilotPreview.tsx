"use client";
import { useEffect, useRef, useState } from "react";
import type { PilotDriver } from "../lib/blender-pilot";

export function BlenderPilotPreview({ initialArchive }: { initialArchive?: string } = {}) {
  const [request,setRequest]=useState<{file?:File;embedded?:string}|null>(null);
  const [state,setState]=useState<"idle"|"loading"|"ready"|"error">("idle");
  const [error,setError]=useState("");
  const [metrics,setMetrics]=useState<ReturnType<PilotDriver["metrics"]>|null>(null);
  const [report,setReport]=useState<{frames:number;medianMs:number;p95Ms:number}|null>(null);
  const [measuring,setMeasuring]=useState(false);
  const host=useRef<HTMLDivElement>(null);
  const driver=useRef<PilotDriver|null>(null);
  useEffect(()=>{
    if(!request)return;
    const controller=new AbortController(),target=host.current;
    if(!target)return;
    setState("loading");setError("");setMetrics(null);setReport(null);setMeasuring(false);
    const lost=()=>{setError("Contesto grafico interrotto. Chiudi e riapri la prova.");setState("error");};
    target.addEventListener("pilot-context-lost",lost);
    void (async()=>{
      try{
        const runtime=await import("../lib/blender-pilot");
        if(controller.signal.aborted)return;
        if(request.file&&request.file.size>2_000_000)throw Error("Archivio troppo grande");
        const archive=request.file?new Uint8Array(await request.file.arrayBuffer()):Uint8Array.from(atob(request.embedded??""),c=>c.charCodeAt(0));
        const glb=await runtime.readBlenderPilot(archive);
        if(controller.signal.aborted)return;
        const result=await runtime.mountBlenderPilot(target,glb,controller.signal);
        if(controller.signal.aborted){result.dispose();return;}
        driver.current=result;setMetrics(result.metrics());setState("ready");
      }catch(e){if(!controller.signal.aborted){setError(e instanceof Error?e.message:String(e));setState("error");}}
    })();
    return()=>{controller.abort();driver.current=null;target.removeEventListener("pilot-context-lost",lost);};
  },[request]);
  const close=()=>{setRequest(null);setState("idle");setMetrics(null);setReport(null);setError("");setMeasuring(false);};
  function turn(delta:number){driver.current?.rotate(delta);setMetrics(driver.current?.metrics()??null);}
  function reset(){driver.current?.reset();setMetrics(driver.current?.metrics()??null);}
  async function measure(){
    const current=driver.current;if(!current)return;
    setReport(null);setMeasuring(true);
    try{const r=await current.benchmark();if(driver.current===current){setReport(r);setMetrics(current.metrics());}}
    catch(e){if(driver.current===current)setError(e instanceof Error?e.message:String(e));}
    finally{if(driver.current===current)setMeasuring(false);}
  }
  return <section className="awc-evidence-panel" aria-label="Prova Blender isolata">
    <h3>Dal campo alla tavola · prova GLB</h3>
    <p>Dimostrazione tecnica per il docente. Non crea scene, non salva dati e non autorizza la pubblicazione.</p>
    <label>Apri il fascicolo R2 originale
      <input type="file" accept=".zip,application/zip" aria-label="Archivio Blender R2"
        onChange={e=>{const file=e.target.files?.[0];if(file)setRequest({file});e.currentTarget.value="";}}/>
    </label>
    {initialArchive&&<button type="button" className="secondary-action" onClick={()=>setRequest({embedded:initialArchive})}>Apri modello dimostrativo</button>}
    {request&&<button type="button" className="quiet-action" onClick={close}>Chiudi prova Blender</button>}
    <div role="status" aria-live="polite" data-pilot-state={state}>
      {state==="idle"?"Nessun modello aperto.":state==="loading"?"Verifica locale e preparazione del modello…":state==="ready"?"Modello GLB verificato e aperto.":"Prova non disponibile."}
    </div>
    {error&&<p role="alert">{error}</p>}
    <div ref={host} hidden={!request} style={{width:"100%",maxWidth:"100%",aspectRatio:"4 / 3",overflow:"hidden"}}/>
    {state==="ready"&&<>
      <div role="group" aria-label="Controlli modello rurale" style={{display:"flex",flexWrap:"wrap",gap:8}}>
        <button type="button" disabled={measuring} onClick={()=>turn(-.15)}>Ruota a sinistra</button>
        <button type="button" disabled={measuring} onClick={()=>turn(.15)}>Ruota a destra</button>
        <button type="button" disabled={measuring} onClick={reset}>Ripristina inquadratura</button>
        <button type="button" disabled={measuring} onClick={()=>void measure()}>Misura 120 fotogrammi</button>
      </div>
      {metrics&&<p data-pilot-metrics={JSON.stringify(metrics)}>{metrics.meshes} mesh · {metrics.triangles} triangoli · {metrics.drawCalls} chiamate di disegno</p>}
      {report&&<output data-pilot-benchmark={JSON.stringify(report)}>{report.frames} fotogrammi · mediana {report.medianMs.toFixed(1)} ms · 95° percentile {report.p95Ms.toFixed(1)} ms</output>}
      <p>Misura del ritmo dei fotogrammi sul dispositivo corrente; non è una certificazione automatica delle prestazioni mobili.</p>
    </>}
  </section>;
}
