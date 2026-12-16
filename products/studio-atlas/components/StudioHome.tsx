"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ensureMuseoZeroPilotProject,
  ensureAgriculturePilotProject,
  listProjects,
  updateProject,
} from "../lib/store";
import {lessonsToResume} from "../lib/lesson-outcome";
import type { PathwayProject } from "../lib/model";
import { StudioPwa } from "./StudioPwa";
import { AtelierWorkflow } from "./AtelierWorkflow";
import { AGRICULTURE_GUIDE } from "../lib/canonical/agriculture";

import { WorkModePicker } from "./WorkModePicker";
import { EducationDiagramBank } from "./EducationDiagramBank";
import { SimulationLabBank } from "./SimulationLabBank";
import type { WorkModeId } from "../lib/authoring-catalog";

export function StudioHome() {
  const router = useRouter();
  const [mode, setMode] = useState<WorkModeId>();
  const [projects, setProjects] = useState<PathwayProject[]>([]);

  const [agricultureState,setAgricultureState] = useState<"idle"|"loading"|"error">("idle");
  const [resumptions,setResumptions]=useState<ReturnType<typeof lessonsToResume<PathwayProject>>>([]);
  const refresh = () => {const all=listProjects();setProjects(all);setResumptions(lessonsToResume(localStorage,all));};

  useEffect(() => {
    refresh();
    window.addEventListener("studio-atlas:projects", refresh);
    window.addEventListener("storage",refresh);
    return () => {window.removeEventListener("studio-atlas:projects", refresh);window.removeEventListener("storage",refresh);};
  }, []);

  const active = projects.filter((p) => !p.archived);
  const archived = projects.filter((p) => p.archived);

  return (
    <main className="studio-shell">
      <header className="studio-header">
        <div>
          <p className="eyebrow">Studio Atlas</p>
          <h1>Progetta materiali ed esperienze didattiche.</h1>
        </div>
        <div className="studio-home-actions">
          <Link className="primary-action" href="/nuovo?lezione=1">Nuova lezione</Link>
          <Link className="secondary-action" href="/nuovo">Nuovo percorso</Link>
        </div>
      </header>

      {resumptions.length>0&&<section className="project-list" aria-labelledby="next-step-title">
        <div className="section-heading"><h2 id="next-step-title">Da riprendere</h2></div>
        <article className="project-row">
          <div className="project-main"><strong>{resumptions[0].project.title}</strong><span>{resumptions[0].outcome.note}</span></div>
          <Link className="primary-action" href={`/lezione/${resumptions[0].project.projectId}`}>Riprendi da qui</Link>
        </article>
        {resumptions.length>1&&<details><summary>Altre lezioni da riprendere</summary>{resumptions.slice(1).map(({project,outcome})=><article className="project-row" key={project.projectId}>
          <div className="project-main"><strong>{project.title}</strong><span>{outcome.note}</span></div><Link className="secondary-action" href={`/lezione/${project.projectId}`}>Riprendi {project.title}</Link>
        </article>)}</details>}
      </section>}
      <section className="project-list" aria-labelledby="continue-title">
        <div className="section-heading">
          <h2 id="continue-title">Riprendi una lezione</h2>
          <span>{active.length}</span>
        </div>

        {active.length === 0 ? (
          <div className="empty-state">
            <p>Non hai ancora Percorsi in lavorazione.</p>
          </div>
        ) : (
          active.map((project) => (
            <article className="project-row" key={project.projectId}>
              <Link aria-label={`Officina avanzata: ${project.title}`} href={`/percorso/${project.projectId}${mode ? `?modalita=${mode}` : ""}`} className="project-main">
                <strong id={`project-title-${project.projectId}`}>{project.title}</strong>
                <span>{labelState(project)} · Officina avanzata</span>
              </Link>
              <Link className="secondary-action" href={`/lezione/${project.projectId}`} aria-describedby={`project-title-${project.projectId}`}>Riprendi lezione</Link>
              <button
                className="quiet-action"
                onClick={() => updateProject(project.projectId, { archived: true })}
              >
                Archivia
              </button>
            </article>
          ))
        )}
      </section>

      <nav className="studio-home-actions" aria-label="Altri modi per iniziare">
        <Link className="secondary-action" href="/edutwin">Continua da ChatGPT</Link>
        <Link className="secondary-action" href="/attivita">Importa attività</Link>
      </nav>
      <StudioPwa />
      <AtelierWorkflow />

      <WorkModePicker value={mode} onChange={setMode} />
      {mode === "DOCUMENT" && <div className="studio-home-actions"><Link className="secondary-action" href="/nuovo?modalita=DOCUMENT">Crea un progetto da documento</Link><p>Oppure seleziona un progetto esistente nell’Officina avanzata. L’analisi automatica non è disponibile.</p></div>}
      {mode === "IDEA" && <Link className="secondary-action" href="/nuovo">Parti da una nuova idea</Link>}
      {mode === "PRODUCTION" && <><EducationDiagramBank /><SimulationLabBank /></>}
      {mode === "COMPOSITION" && <div className="studio-home-actions"><Link className="secondary-action" href="/nuovo?modalita=COMPOSITION">Componi una nuova bozza</Link><Link className="secondary-action" href="/attivita/consegna">Componi un percorso disciplinare per Atlas Studenti</Link></div>}
      {(mode === "COMPOSITION" || mode === "REVIEW") && active.length > 0 && <p>Seleziona un progetto nella sezione Riprendi una lezione.</p>}
      {mode === "REVIEW" && active.length === 0 && <p>Serve un progetto salvato per aprire la revisione.</p>}

      <section className="pilot-pathway" aria-labelledby="pilot-title">
        <div>
          <p className="eyebrow">Percorso pilota</p>
          <h2 id="pilot-title">MUSEO ZERO · La sala che non torna</h2>
          <p>
            Storia approvata. Mondo e storyboard sono materializzati nello Studio
            e attendono la decisione umana prima della preview learner.
          </p>
        </div>
        <button
          className="secondary-action"
          onClick={() => {
            const project = ensureMuseoZeroPilotProject();
            refresh();
            router.push(`/percorso/${project.projectId}`);
          }}
        >
          Apri MUSEO ZERO
        </button>
      </section>

      <section className="pilot-pathway" aria-labelledby="agriculture-pilot-title">
        <div>
          <p className="eyebrow">Prodotto educativo · Bozza da rivedere</p>
          <h2 id="agriculture-pilot-title">Dal campo al raccolto · Il mistero dei filari asciutti</h2>
          <p>Indagine in cinque scene: osservazioni, misure, scelte e trasferimento. Tecnologia, seconda annualità.</p>
          <Link href={AGRICULTURE_GUIDE}>Fascicolo educativo-didattico · v0.4</Link>
          {agricultureState==="error"&&<p role="alert">Non è stato possibile preparare la bozza locale. Riprova senza cancellare i tuoi percorsi.</p>}
        </div>
        <button className="secondary-action" disabled={agricultureState==="loading"} onClick={async()=>{
          setAgricultureState("loading");
          try{const project=await ensureAgriculturePilotProject();refresh();setAgricultureState("idle");router.push(`/percorso/${project.projectId}`);}
          catch{setAgricultureState("error");}
        }}>{agricultureState==="loading"?"Preparazione della bozza…":"Apri Dal campo al raccolto"}</button>
      </section>

      {archived.length > 0 && (
        <section className="project-list muted" aria-labelledby="archive-title">
          <div className="section-heading">
            <h2 id="archive-title">Idee archiviate</h2>
            <span>{archived.length}</span>
          </div>
          {archived.map((project) => (
            <article className="project-row" key={project.projectId}>
              <div className="project-main">
                <strong>{project.title}</strong>
                <span>Archiviato</span>
              </div>
              <button
                className="quiet-action"
                onClick={() => updateProject(project.projectId, { archived: false })}
              >
                Ripristina
              </button>
            </article>
          ))}
        </section>
      )}
    </main>
  );
}

function labelState(project: PathwayProject) {
  if (project.productionState === "WAITING_FOR_COMPUTE") return "Produzione in attesa";
  if (project.humanState === "IDEA") return "Idea";
  return project.humanState.replaceAll("_", " ").toLowerCase();
}
