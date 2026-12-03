"use client";

import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {useRouter} from "next/navigation";
import {getProject} from "../lib/store";
import {sourceForIdea,defaultDidacticConfig} from "../lib/didactic-content-candidates";
import {readDidacticDraft} from "../lib/didactic-draft-local";
import {lessonAvailability,projectLessonForLim,projectionView,projectionSearch,type LessonView} from "../lib/lesson-flow";
import type {Draft} from "../lib/didactic-draft";
import type {PathwayProject} from "../lib/model";
import {LessonOutcomeCard} from "./LessonOutcomeCard";
import {readLessonOutcome,type LessonOutcome} from "../lib/lesson-outcome";
import {OLIVE_DOP_SOURCE} from "../lib/olive-lesson";
import {hasOliveMaterialSource,readLessonMaterial} from "../lib/lesson-material";
import {LessonMaterialImage,LessonMaterialPicker} from "./LessonMaterialPicker";
import {DidacticDraftPanel} from "./DidacticDraftPanel";
import "./LessonWorkspace.css";

const titles=["Osserva","Lavora in coppia","Confronta"];

export function LessonWorkspace({id}:{id:string}) {
  const router=useRouter();
  const [project,setProject]=useState<PathwayProject|null>(null);
  const [draft,setDraft]=useState<Draft|null>(null);
  const [material,setMaterial]=useState<ReturnType<typeof readLessonMaterial>>(null);
  const [outcome,setOutcome]=useState<LessonOutcome|null>(null);
  const [ready,setReady]=useState(false);
  const [readError,setReadError]=useState(false);
  const [view,setView]=useState<LessonView>("prepare");
  const [navigationError,setNavigationError]=useState(false);
  const [step,setStep]=useState(0);
  const [reveal,setReveal]=useState(false);
  const heading=useRef<HTMLHeadingElement>(null);

  function refresh(){
    const latest=getProject(id);
    setProject(latest);
    try {
      const saved=readDidacticDraft(localStorage,id);
      setDraft(saved);setReadError(false);
      setMaterial(latest&&saved?readLessonMaterial(localStorage,latest,saved):null);
    } catch { setDraft(null);setReadError(true);setMaterial(null); }
    setOutcome(readLessonOutcome(localStorage,id));
    setReady(true);
  }
  useEffect(()=>{
    refresh();
    setView(projectionView(window.location.search));
    window.addEventListener("storage",refresh);
    return ()=>window.removeEventListener("storage",refresh);
  // This route is keyed by the project id.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[id]);
  useEffect(()=>{ if(view!=="prepare")heading.current?.focus(); },[view,step]);

  function openView(next:LessonView) {
    try {
      const url=new URL(window.location.href);
      url.search=projectionSearch(url.search,next).toString();
      if(url.href!==window.location.href) window.history.replaceState(window.history.state,"",url);
      setNavigationError(false);
    } catch { setNavigationError(true); return; }
    refresh();
    setStep(0);setReveal(false);setView(next);
  }
  const workshop=`/percorso/${id}`;
  if(!ready)return <main className="studio-shell narrow"><p role="status">Apro la lezione…</p></main>;
  if(!project || project.archived)return <main className="studio-shell narrow"><p>Lezione non disponibile su questo dispositivo.</p><Link href="/">Torna alle lezioni</Link></main>;
  const state=readError?"invalid":lessonAvailability(draft,project);
  const hasLesson=state==="ready";
  const config=defaultDidacticConfig(project.idea);
  const source=sourceForIdea(project.idea,config.durationMinutes,config.differentiationMode);
  const lim=draft && view==="lim" ? projectLessonForLim(draft,project,step,reveal,material) : null;

  if(view==="lim" && lim)return <main className="lesson-lim">
    <div className="lesson-lim-status"><span>Prova locale sulla LIM</span><button type="button" onClick={()=>openView("lim-end")}>Termina la prova</button></div>
    {navigationError&&<p role="alert">Non è stato possibile cambiare schermata. La prova resta aperta.</p>}
    <section className="lesson-lim-slide" aria-labelledby="slide-heading">
      <p className="eyebrow">{lim.illustration?titles[0]:lim.total===3?titles[lim.index]:"Attività"} · {lim.index+1} di {lim.total}</p>
      <div className={lim.material?"lesson-slide-with-material":undefined}>
        <h1 id="slide-heading" ref={heading} tabIndex={-1}>{lim.instruction}</h1>
        {lim.material&&<LessonMaterialImage key={lim.material.src+lim.material.sha256} material={lim.material}/>}
      </div>
      {lim.illustration==="pencil"&&<PencilIllustration/>}
      {lim.feedback.length>0&&<div className="lesson-lim-answer" role="status"><h2>Una risposta possibile</h2>{lim.feedback.map((text,index)=><p key={index}>{text}</p>)}</div>}
      <nav className="lesson-buttons" aria-label="Comandi della prova">
        {lim.index>0&&<button type="button" onClick={()=>{setStep(i=>i-1);setReveal(false);}}>Indietro</button>}
        {lim.index<lim.total-1&&<button className="lesson-next" type="button" onClick={()=>{setStep(i=>i+1);setReveal(false);}}>{lim.illustration?"Vai alla consegna":"Prosegui"}</button>}
        {lim.index===lim.total-1&&<button className="lesson-next" type="button" aria-expanded={reveal} onClick={()=>setReveal(v=>!v)}>{reveal?"Nascondi spiegazione":"Mostra la spiegazione"}</button>}
      </nav>
    </section>
  </main>;

  if(view==="lim" || view==="lim-end")return <main className="lesson-lim">
    <section className="lesson-lim-slide">
      <p className="eyebrow">Studio Atlas · Prova locale</p>
      <h1 ref={heading} tabIndex={-1}>{view==="lim-end"?"Prova terminata":"La prova non è pronta"}</h1>
      <p>{view==="lim-end"?"Spegni la proiezione prima di riaprire la guida docente.":state==="stale"?"La lezione è cambiata. Ferma la proiezione e aggiorna la bozza.":"Serve una bozza valida con una fonte pertinente. Ferma la proiezione prima di tornare a Prepara."}</p>
      {navigationError&&<p role="alert">Non è stato possibile cambiare schermata.</p>}
      <nav className="lesson-buttons lesson-lim-exit" aria-label="Uscita dalla prova">
        {view==="lim-end"&&hasLesson&&<button type="button" onClick={()=>openView("lim")}>Riprendi la prova</button>}
        <button type="button" className="lesson-next" onClick={()=>openView(view==="lim-end"&&hasLesson?"guide":"prepare")}>{view==="lim-end"&&hasLesson?"Proiezione spenta: apri la guida":"Proiezione spenta: torna a Prepara"}</button>
      </nav>
    </section>
  </main>;

  return <main className="studio-shell lesson-shell">
    <nav className="lesson-top" aria-label="Navigazione della lezione"><Link href="/">← Le mie lezioni</Link><Link href={workshop}>Officina avanzata</Link></nav>
    <header className="lesson-header">
      <p className="eyebrow">Studio Atlas · Lezione sul dispositivo</p>
      <h1 ref={heading} tabIndex={-1}>{project.title}</h1>
      {hasLesson&&draft&&<p>Tecnologia · Classe {draft.config.grade} · {draft.config.durationMinutes} min</p>}
    </header>
    <nav className="lesson-tabs" aria-label="Vista della lezione">
      <button type="button" aria-pressed={view==="prepare"} onClick={()=>openView("prepare")}>Prepara</button>
      <button type="button" aria-pressed={view==="guide"} onClick={()=>openView("guide")}>Guida docente</button>
      <button type="button" className="primary-action" onClick={()=>openView("lim")}>Prova sulla LIM</button>
    </nav>
    {navigationError&&<p role="alert">Non è stato possibile cambiare schermata.</p>}
    {outcome?.status==="resume"&&<aside className="lesson-start" aria-label="Da riprendere"><strong>Da riprendere:</strong> {outcome.note}</aside>}
    {!hasLesson&&view==="guide"&&<section className="lesson-card" aria-label="Cosa manca">
      <h2>Cosa manca per aprire la guida</h2>
      <p role="status">{state==="stale"?"Il percorso è cambiato: ricomponi la bozza prima di usarla.":state==="invalid"?"La bozza locale non è leggibile. Nessuna sovrascrittura eseguita.":state==="missing-source"?"La bozza non contiene una fonte pertinente a questa classe e a questo argomento.":"Prepara e salva la sequenza didattica."}</p>
      <button className="secondary-action" type="button" onClick={()=>openView("prepare")}>Vai a Prepara</button>
    </section>}
    {view==="prepare"&&<>
      <section className="lesson-card" aria-labelledby="lesson-start">
        <p className="eyebrow">Prepara · Punto di partenza</p><h2 id="lesson-start">{source?source.topic:"Parti da ciò che vuoi far scoprire"}</h2>
        {source?<><p><strong>Obiettivo di lavoro:</strong> {source.outcomes[0]?.text}</p><p>Fonte candidata disponibile. Collegamento al curricolo da verificare.</p></>:<p>Nessun contenuto candidato per questo argomento. Puoi importare un’attività oppure sviluppare il percorso nell’officina.</p>}
        <div className="lesson-buttons">
          <Link className="secondary-action" href="/attivita">Importa un’attività</Link>
          <Link className="quiet-action" href={workshop+"?modalita=COMPOSITION"}>Lavora su scene e immagini</Link>
        </div>
      </section>
      {hasLesson&&draft&&<LessonMaterialPicker key={project.revision} project={project} draft={draft} material={material} onChange={setMaterial}/>}
      <DidacticDraftPanel key={project.revision} project={project} lessonFlow onSaved={()=>refresh()} onGoToProduction={()=>router.push(workshop+"?modalita=PRODUCTION")}/>
    </>}
    {view==="guide"&&hasLesson&&draft&&<section className="lesson-card lesson-guide" aria-labelledby="guide-title">
      <p className="eyebrow">Guida docente · Non va sulla LIM</p><h2 id="guide-title">Da dove parto?</h2>
      <article className="lesson-start"><p className="eyebrow">Primi {draft.steps[0].minutes} minuti</p><h3>{draft.steps[0].title}</h3><p>{draft.steps[0].content}</p></article>
      {draft.steps.slice(1).map(s=><details key={s.id}><summary>{s.title} · {s.minutes} min</summary><p>{s.content}</p><p><strong>Consegna:</strong> {s.instruction}</p></details>)}
      <details><summary>Obiettivo e curricolo</summary><ul>{draft.outcomes.map(o=><li key={o.id}>{o.text}</li>)}</ul><p>Il collegamento a curricolo e UDA non è attestato.</p></details>
      {hasOliveMaterialSource(draft)&&<details><summary>Ravece, DOP e fonti</summary><p>Studiare il frantoio permette di distinguere una tecnologia di separazione dalla trasformazione del pane. Ravece è la varietà; Irpinia – Colline dell’Ufita è il nome tutelato. Il 60% del disciplinare riguarda gli oliveti aziendali, non il contenuto della bottiglia.</p><a href={OLIVE_DOP_SOURCE}>Disciplinare pubblicato in Gazzetta Ufficiale</a></details>}
      <details><summary>Verifica</summary>{draft.assessmentItems.map(a=><p key={a.id}>{a.instruction} <strong>Criterio:</strong> {a.criterion}</p>)}</details>
    </section>}
    {hasLesson&&<LessonOutcomeCard key={id} id={id} outcome={outcome} onSaved={setOutcome}/>}
  </main>;
}

function PencilIllustration() {
  return <svg className="lesson-pencil" viewBox="0 0 480 193" role="img" aria-labelledby="pencil-title">
    <title id="pencil-title">La punta della matita lascia una traccia; il fianco non lascia traccia.</title>
    <rect width="480" height="193" rx="18" fill="#ecf1dc"/><path d="M240 22v150" stroke="#bcc9ad" strokeWidth="2"/>
    <path d="M21 142h198m44 0h196" stroke="#a9baa1" strokeWidth="3"/><path d="M75 141q29 1 74 0" fill="none" stroke="#263b35" strokeWidth="4" strokeLinecap="round"/>
    <g transform="translate(149 139) rotate(-52)"><path d="M0 0l32-12v24Z" fill="#d19663"/><path d="M0 0l13-5v10Z" fill="#263b35"/><rect x="31" y="-12" width="100" height="24" rx="3" fill="#d06632"/><path d="M36-1h89" stroke="#f59b59" strokeWidth="5"/></g>
    <g transform="translate(285 130)"><path d="M0 0l29-11v22Z" fill="#d19663"/><path d="M0 0l13-5v10Z" fill="#263b35"/><rect x="28" y="-11" width="128" height="22" rx="3" fill="#d06632"/><path d="M35-1h115" stroke="#f59b59" strokeWidth="5"/></g>
    <g fill="#183c32" fontFamily="system-ui,sans-serif" fontSize="21" fontWeight="700" textAnchor="middle"><text x="120" y="178">La punta</text><text x="360" y="178">Il fianco</text></g>
  </svg>;
}
