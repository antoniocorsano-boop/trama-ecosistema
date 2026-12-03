"use client";
import {useEffect,useRef,useState} from "react";
import {EducationDiagramBank} from "./EducationDiagramBank";
import {verifyEducationFile} from "../lib/education-diagram";
import {
  clearLessonMaterial,readLessonMaterial,saveLessonMaterial,hasOliveMaterialSource,lessonMaterialTitle,
  type DiagramSelection,type ProjectedLessonMaterial,
} from "../lib/lesson-material";
import {OLIVE_DIAGRAM,OLIVE_DIAGRAM_VIEW} from "../lib/olive-lesson";
import type {Draft} from "../lib/didactic-draft";

type ProjectRef={projectId:string;revision:number};
type Saved=ReturnType<typeof readLessonMaterial>;

export function LessonMaterialPicker({project,draft,material,onChange}:{project:ProjectRef;draft:Draft;material:Saved;onChange:(material:Saved)=>void}) {
  const [open,setOpen]=useState(false);
  const [stepId,setStepId]=useState(material?.stepId??draft.steps[1]?.id??draft.steps[0].id);
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const entry=useRef<HTMLButtonElement>(null);
  const currentStep=draft.steps.find(s=>s.id===stepId)??draft.steps[0];
  const savedStep=draft.steps.find(s=>s.id===material?.stepId);

  function pick(selection:DiagramSelection){
    try{
      onChange(saveLessonMaterial(localStorage,project,draft,currentStep.id,selection));
      setError("");setNotice("Materiale aggiunto alla consegna. Nessuna pubblicazione.");setOpen(false);entry.current?.focus();
    }catch{setError("Non ho potuto salvare il materiale. La lezione non è stata modificata.");}
  }
  function remove(){
    try{
      clearLessonMaterial(localStorage,project.projectId);onChange(null);
      setError("");setNotice("Materiale rimosso dalla consegna.");entry.current?.focus();
    }catch{setError("Non ho potuto rimuovere il materiale.");}
  }

  return <section className="lesson-card lesson-material" aria-labelledby="lesson-material-title">
    <h2 id="lesson-material-title">Materiale per la consegna</h2>
    {savedStep&&material?<p><strong>{lessonMaterialTitle(material)}</strong> · {savedStep.title} · Visibile nella prova LIM.</p>:<p>Scegli uno schema senza uscire dalla lezione.</p>}
    <div className="lesson-buttons">
      <button ref={entry} className="secondary-action" type="button" aria-expanded={open} aria-controls="lesson-material-picker" onClick={()=>{setOpen(v=>!v);setNotice("");setError("");}}>{open?"Chiudi il banco":savedStep?"Sostituisci materiale":"Aggiungi un materiale"}</button>
      {savedStep&&!open&&<button className="quiet-action" type="button" onClick={remove}>Rimuovi materiale</button>}
    </div>
    {notice&&<p role="status">{notice}</p>}
    {error&&<p role="alert">{error}</p>}
    <div id="lesson-material-picker" hidden={!open}>{open&&<>
      <label>In quale momento lo mostri? <select value={currentStep.id} onChange={e=>setStepId(e.target.value)}>
        {draft.steps.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}
      </select></label>
      <p><strong>Consegna:</strong> {currentStep.instruction}</p>
      {hasOliveMaterialSource(draft)?<section aria-label="Anteprima dello schema del frantoio">
        <LessonMaterialImage material={OLIVE_DIAGRAM_VIEW}/>
        <button className="primary-action" type="button" onClick={()=>pick(OLIVE_DIAGRAM)}>Aggiungi alla consegna</button>
      </section>:<EducationDiagramBank onUse={pick}/>}
    </>}</div>
  </section>;
}

export function LessonMaterialImage({material}: {material:ProjectedLessonMaterial}) {
  const {src,sha256}=material;
  const [image,setImage]=useState<string|null>(null);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const abort=new AbortController();
    let local:string|undefined;
    void (async()=>{
      try{
        const res=await fetch(src,{signal:abort.signal,cache:"no-store"});
        if(!res.ok)throw Error("MATERIAL_MISSING");
        const bytes=await res.arrayBuffer();
        await verifyEducationFile(bytes,sha256);
        if(abort.signal.aborted)return;
        local=URL.createObjectURL(new Blob([bytes],{type:"image/svg+xml"}));
        setImage(local);
      }catch{if(!abort.signal.aborted)setFailed(true);}
    })();
    return ()=>{abort.abort();if(local)URL.revokeObjectURL(local);};
  },[src,sha256]);
  if(failed)return <p role="status">Materiale non disponibile. La consegna resta visibile.</p>;
  return image?<figure className="lesson-projected-material"><img src={image} alt={material.alt}/><figcaption>{material.title}</figcaption></figure>:<p role="status">Carico il materiale…</p>;
}
