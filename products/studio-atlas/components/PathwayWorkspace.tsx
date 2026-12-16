"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { STAGES, type PathwayProject, type SceneIllustration } from "../lib/model";
import { getProject, updateProject, commitDecodedSceneImage } from "../lib/store";
import { getProductionBlockers } from "../lib/production";
import {
  buildStudioAtlasPreviewSnapshot,
  buildStudioAtlasReviewPreviewSnapshot,
} from "../lib/preview";
import {
  atlasPreviewOrigin,
  openAtlasLearnerPreview,
  openAtlasReviewPreview,
} from "../lib/preview-bridge";
import {
  ExperienceEditor,
  SceneEditor,
  StoryEditor,
  WorldEditor,
} from "./AuthoringEditors";
import { DidacticProductionPanel } from "./DidacticProductionPanel";
import { DidacticDraftPanel } from "./DidacticDraftPanel";
import { VisualFactoryStage } from "./VisualFactoryStage";
import { AuthoringProfileField } from "./AuthoringProfileField";
import { AuthoringCatalog } from "./AuthoringCatalog";
import { AtelierWorkflow } from "./AtelierWorkflow";
import { deriveAuthoringPlan } from "../lib/authoring-plan";
import { AGRICULTURE_PROJECT_ID, AGRICULTURE_GUIDE } from "../lib/canonical/agriculture";

import { clearWorkMode, findWorkMode, loadWorkMode, saveWorkMode, type WorkModeId } from "../lib/authoring-catalog";
import { WorkModePicker } from "./WorkModePicker";
import {DocumentSourcePanel} from "./DocumentSourcePanel";
import { blockerAction, derivePreviewReadiness, initialStage, loadTeacherStage, parseStage,
  previewOpenMessage, saveTeacherStage, type PreviewAttempt, type TeacherStage } from "../lib/teacher-navigation";

export function PathwayWorkspace({ id }: { id: string }) {
  const [project, setProject] = useState<PathwayProject | null>(null);
  const [stage, setStage] = useState<(typeof STAGES)[number]>("Idea");
  const [mode, setMode] = useState<WorkModeId>();
  const [modeSaveError, setModeSaveError] = useState(false);
  const [draftIdea, setDraftIdea] = useState("");
  const [previewAttempt, setPreviewAttempt] = useState<PreviewAttempt>();
  const [stageSaveError, setStageSaveError] = useState(false);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");

  useEffect(() => {
    const loaded = getProject(id);
    setProject(loaded);
    setDraftIdea(loaded?.idea ?? "");
    setStage("Idea");
    setMode(undefined);
    setModeSaveError(false);
    setStageSaveError(false);
    setPreviewAttempt(undefined);
    setSaveState("saved");
    if (!loaded) return;

    const url = new URL(window.location.href);
    const requested = findWorkMode(url.searchParams.get("modalita"));
    try {
      const saved = findWorkMode(loadWorkMode(localStorage, id));
      const previous = loadTeacherStage(localStorage, id);
      const selected = requested ?? saved;
      const entry = initialStage(requested, previous, saved);
      setStage(entry);
      if (selected) setMode(selected.id);
      if (requested) {
        if (requested.availability === "EDITOR") setStageSaveError(!saveTeacherStage(localStorage, id, entry));
        saveWorkMode(localStorage, id, requested.id);
        url.searchParams.delete("modalita");
        window.history.replaceState(window.history.state, "", url);
      }
    } catch {
      setModeSaveError(true);
    }
  }, [id]);

  const stageIndex = useMemo(() => STAGES.indexOf(stage), [stage]);

  function goToStage(next: TeacherStage) {
    setStage(next);
    if (!project) return;
    try {
      if (mode === "DOCUMENT" || findWorkMode(mode)?.availability === "BLOCKED") {
        setMode(undefined);
        clearWorkMode(localStorage, project.projectId);
      }
      setStageSaveError(!saveTeacherStage(localStorage, project.projectId, next));
    } catch { setStageSaveError(true); }
  }

  function chooseMode(nextMode?: WorkModeId) {
    if (!project) return;
    const selected = findWorkMode(nextMode);
    setMode(nextMode);
    if (!selected || selected.availability === "EDITOR") {
      const chosenStage = selected?.stage ?? "Idea";
      setStage(chosenStage);
      try { setStageSaveError(!saveTeacherStage(localStorage, project.projectId, chosenStage)); }
      catch { setStageSaveError(true); }
    }
    try {
      if (nextMode) saveWorkMode(localStorage, project.projectId, nextMode);
      else clearWorkMode(localStorage, project.projectId);
      setModeSaveError(false);
    } catch {
      setModeSaveError(true);
    }
  }

  function saveIdea() {
    if (!project) return;
    if (draftIdea === project.idea) {
      setSaveState("saved");
      return;
    }
    setSaveState("saving");
    try {
      const updated = updateProject(project.projectId, { idea: draftIdea }, project.revision);
      setProject(updated);
      setSaveState("saved");
    } catch {
      setSaveState("error");
    }
  }

  function patchProject(patch: Partial<PathwayProject>) {
    if (!project) return;
    setSaveState("saving");
    try {
      const updated = updateProject(project.projectId, patch, project.revision);
      setProject(updated);
      setSaveState("saved");
    } catch {
      setSaveState("error");
    }
  }

  function importSceneImage(sceneId:string,image:SceneIllustration,expected:SceneIllustration|undefined){
    try{const updated=commitDecodedSceneImage(id,sceneId,expected,image);setProject(updated);setSaveState("saved");}
    catch(error){setSaveState("error");throw error;}
  }

  async function openPreview() {
    if (!project) return;
    const state = derivePreviewReadiness(project, !!atlasPreviewOrigin(), previewAttempt);
    if (!state.canOpen) return;
    const note = (outcome: PreviewAttempt["outcome"], revision = project.revision) =>
      setPreviewAttempt({ projectId: project.projectId, revision, outcome });
    note("opening");
    let result: Awaited<ReturnType<typeof openAtlasLearnerPreview>>;
    try {
      result = await (state.audience === "learner" ? openAtlasLearnerPreview(project) : openAtlasReviewPreview(project));
    } catch {
      note("failed");
      return;
    }
    if (result.status !== "OPENED") {
      note(result.status === "TIMEOUT" ? "timeout" : result.status === "POPUP_BLOCKED" ? "popup" : "not-configured");
      return;
    }
    try {
      const updated = updateProject(project.projectId, {
        ...(state.audience === "learner" ? { humanState: "PREVIEW" as const } : {}),
        lastPreviewSnapshot: result.snapshot,
      }, project.revision);
      setProject(current => current?.projectId === project.projectId ? updated : current);
      setSaveState("saved");
      note("opened", updated.revision);
    } catch {
      // The ACK and saving are different outcomes.
      note("opened");
      setSaveState("error");
    }
  }

  async function preparePreview() {
    if (!project) return;
    setSaveState("saving");
    try {
      const snapshot = project.productReview?.decision === "PASS"
        ? await buildStudioAtlasPreviewSnapshot(project)
        : await buildStudioAtlasReviewPreviewSnapshot(project);
      const updated = updateProject(project.projectId, {
        humanState: "PREVIEW",
        lastPreviewSnapshot: snapshot,
      }, project.revision);
      setProject(updated);
      setSaveState("saved");
    } catch {
      setSaveState("error");
    }
  }

  if (!project) {
    return (
      <main className="studio-shell narrow">
        <p>Percorso non trovato.</p>
        <Link href="/">Torna a Studio Atlas</Link>
      </main>
    );
  }

  const plan = deriveAuthoringPlan(project, mode);
  const nextStage = plan.focusStages[1] ?? "Esperienza";
  const preview = derivePreviewReadiness(project, !!atlasPreviewOrigin(), previewAttempt);
  const nextFocus = plan.focusStages.find(item => STAGES.indexOf(item) > stageIndex) ?? "Prova";
  const next = stage !== "Prova" ? nextFocus : preview.blockers.length
    ? blockerAction(preview.blockers[0]).stage
    : preview.state === "opened" ? "Revisione" : stage;

  return (
    <main className="workspace-shell">
      <header className="workspace-header">
        <div>
          <Link className="eyebrow link" href="/">Studio Atlas</Link>
          <Link className="quiet-action" href={`/lezione/${project.projectId}`}>← Prepara la lezione</Link>
          <textarea
            className="title-input"
            rows={2}
            value={project.title}
            aria-label="Titolo del Percorso"
            onChange={(e) => {
              setSaveState("saving");
              try {
                const updated = updateProject(project.projectId, { title: e.target.value.replace(/[\r\n]+/g, " ") }, project.revision);
                setProject(updated);
                setSaveState("saved");
              } catch {
                setSaveState("error");
              }
            }}
          />
        </div>
        <div className="workspace-actions">
          <span className={`save-state ${saveState}`} role="status" aria-live="polite">
            {saveState === "saving" ? "Salvataggio…" : saveState === "error" ? "Non salvato" : "Salvato su questo dispositivo"}
          </span>
          {saveState === "error" && (
            <button className="quiet-action" type="button" onClick={() => {
              if (!window.confirm("Ricaricare la copia locale? Le modifiche non salvate andranno perse.")) return;
              const latest = getProject(id);
              setProject(latest);
              setDraftIdea(latest?.idea ?? "");
              setSaveState("saved");
            }}>Ricarica copia salvata</button>
          )}
          <button type="button" className="secondary-action" disabled={!preview.canOpen}
            aria-describedby="teacher-preview-status" onClick={() => void openPreview()}>
            {preview.audience === "learner" ? "Vedi come studente" : "Anteprima di revisione"}
          </button>
        </div>
      </header>

      <p className="teacher-preview-status" id="teacher-preview-status" role="status">
        {preview.state === "blocked" ? "La prova richiede alcuni passaggi: apri la fase Prova per vedere quali."
          : !preview.bridgeConfigured || preview.state === "not-configured" ? previewOpenMessage("not-configured")
          : preview.state === "opening" ? "Attendo la conferma di Atlas…"
          : preview.state === "opened" ? "Atlas ha confermato l’apertura. Il percorso non è stato pubblicato."
          : preview.state === "open-error" ? previewOpenMessage(preview.outcome)
          : "Puoi aprire un’anteprima privata. Non pubblica il percorso."}
      </p>
      <section className="teacher-position" aria-label="Dove sei nel percorso">
        <div><p className="eyebrow">Dove sei</p><p><strong>{stage}</strong> · fase {stageIndex + 1} di {STAGES.length}</p>
          {stage !== next && <button className="quiet-action" type="button" onClick={() => goToStage(next)}>Prossimo passo: {next}</button>}
        </div>
        <div className="teacher-stage-picker"><label htmlFor="teacher-phase">Vai a una fase</label>
          <select id="teacher-phase" value={stage} onChange={event => {
            const selected = parseStage(event.target.value);
            if (selected) goToStage(selected);
          }}>{STAGES.map(item => <option key={item}>{item}</option>)}</select>
        </div>
      </section>
      {stageSaveError && <p role="status">La fase non è stata memorizzata. La bozza resta separata da questa preferenza.</p>}
      <section className="teacher-banks" aria-label="Banchi di lavoro">
        <WorkModePicker value={plan.workMode?.id} onChange={chooseMode} defaultLabel="Fasi del Percorso" />
      </section>
      {modeSaveError && <p role="status">Preferenza di lavoro non salvata su questo dispositivo.</p>}
      {mode === "DOCUMENT" && <DocumentSourcePanel key={JSON.stringify([project.projectId,project.revision])} project={project}/>}
      {mode === "COMPOSITION" && <button className="quiet-action" onClick={() => goToStage("Scene")}>Apri le scene</button>}
      {mode === "REVIEW" && <button className="quiet-action" onClick={() => goToStage("Prova")}>Apri il banco anteprime</button>}

      {mode !== "DOCUMENT" && plan.workMode?.availability !== "BLOCKED" && <div className="workspace-grid">
        <nav className="stage-rail" aria-label="Fasi del Percorso">
          {STAGES.map((item, index) => (
            <button
              key={item}
              className={item === stage ? "active" : ""}
              aria-current={item === stage ? "step" : undefined}
              onClick={() => goToStage(item)}
            >
              <span>{String(index + 1).padStart(2, "0")}</span>{item}
            </button>
          ))}
        </nav>

        <section className="work-surface">
          <p className="eyebrow">Fase {stageIndex + 1}</p>

          {stage === "Idea" && (
            <>
              <AtelierWorkflow onGoTo={goToStage} grammar={project.experience.grammar} />
              <h1>Che cosa vuoi far vivere?</h1>
              <p className="lead">Non serve compilare un modulo didattico. Parti da ciò che dovrebbe accadere allo studente.</p>
              <textarea
                className="idea-editor"
                value={draftIdea}
                onChange={(e) => { setDraftIdea(e.target.value); setSaveState("saving"); }}
                onBlur={saveIdea}
                aria-label="Idea del Percorso"
              />
              <AuthoringProfileField input={project} onChange={value => { if (value !== project.authoringComplexity) patchProject({ authoringComplexity: value }); }} />
              <AuthoringCatalog project={{...project,idea:draftIdea}} onChange={value=>patchProject({authoringSelection:value})} onGoTo={goToStage} />
              <div className="next-line">
                <span>Continua dalla fase consigliata, oppure scegli una delle fasi disponibili.</span>
                <button className="quiet-action" onClick={() => goToStage(nextStage)}>Vai a {nextStage} →</button>
              </div>
            </>
          )}

          {stage === "Storia" && (
            <StoryEditor project={project} onPatch={patchProject} />
          )}

          {stage === "Mondo" && (
            <WorldEditor project={project} onPatch={patchProject} />
          )}

          {stage === "Esperienza" && (
            <><ExperienceEditor project={project} onPatch={patchProject} /><DidacticDraftPanel key={project.projectId} project={project} onGoToProduction={()=>goToStage("Produzione")} /></>
          )}

          {stage === "Scene" && (
            <SceneEditor project={project} onPatch={patchProject} onImportImage={importSceneImage} />
          )}

          {stage === "Produzione" && (
            <><VisualFactoryStage project={project} /><DidacticProductionPanel key={project.projectId} project={project} openStandaloneBanks={mode === "PRODUCTION"}/></>
          )}

          {stage === "Prova" && (
            <PreviewStage
              readiness={preview}
              onPrepare={preparePreview}
              onOpen={openPreview}
              onGoTo={goToStage}
            />
          )}

          {stage === "Revisione" && (
            <ProductReviewStage project={project} onPatch={patchProject} onGoTo={goToStage} />
          )}
        </section>

        <aside className="context-panel">
          <p className="eyebrow">Percorso</p>
          <dl>
            <div><dt>Stato</dt><dd>{humanStateLabel(project)}</dd></div>
            <div><dt>Destinatari</dt><dd>{ageLabel(project.ageBand)}</dd></div>
            <div><dt>Revisione</dt><dd>{project.revision}</dd></div>
          </dl>
          {project.projectId===AGRICULTURE_PROJECT_ID&&<p><Link href={AGRICULTURE_GUIDE}>Fascicolo educativo-didattico (bozza v0.4; verificare la versione della copia locale)</Link><br/><small>Da riallineare se modifichi il percorso.</small></p>}
          <p className="context-note">
            Nessuna classe, studente o provider di calcolo è legato a questo draft. Il salvataggio resta locale a questo dispositivo: non costituisce una copia di sicurezza né sincronizza il Percorso.
          </p>
        </aside>
      </div>}
    </main>
  );
}

function ProductReviewStage({
  project,
  onPatch,
  onGoTo,
}: {
  project: PathwayProject;
  onPatch: (patch: Partial<PathwayProject>) => void;
  onGoTo: (stage: (typeof STAGES)[number]) => void;
}) {
  const review = project.productReview;

  if (!review) {
    return (
      <div className="future-stage">
        <h1>Revisione</h1>
        <p>
          La Human Use Review completa verrà attivata quando l’anteprima Atlas potrà
          restituire una decisione legata allo snapshot esatto.
        </p>
      </div>
    );
  }

  const structuralBlockers = getProductionBlockers(project).filter(
    (blocker) =>
      blocker !== "PRODUCT_REVIEW_NOT_PASS" &&
      blocker !== "WORLD_REVIEW_NOT_PASS" &&
      blocker !== "STORYBOARD_NOT_READY",
  );
  const evidenceRef = review.evidenceRef ?? "Product Review Pack";

  if (review.decision === "PASS") {
    return (
      <>
        <h1>Pacchetto approvato per la prova.</h1>
        <p className="lead">
          La decisione copre insieme Mondo, Agency, Choreography, Storyboard e Transfer.
          Non autorizza uso studente, pubblicazione o runtime pubblico.
        </p>
        <div className="production-wait">
          <span className="status-dot neutral" aria-hidden="true" />
          <div>
            <strong>Human Product Review · PASS</strong>
            <small className="technical-ref">{evidenceRef}</small>
          </div>
        </div>
        <button className="primary-action" onClick={() => onGoTo("Prova")}>
          Vai alla prova non pubblica
        </button>
      </>
    );
  }

  if (review.decision === "REJECT") {
    return (
      <>
        <h1>Pacchetto non accettato.</h1>
        <p className="lead">
          La decisione umana resta registrata e il Percorso rimane bloccato dalla preview.
        </p>
        <small className="technical-ref">{evidenceRef}</small>
      </>
    );
  }

  if (review.decision === "REVISE" || review.decision === "DRAFT") {
    return (
      <>
        <h1>Il pacchetto richiede una nuova revisione.</h1>
        <p className="lead">
          Una modifica o una decisione REVISE ha invalidato il PASS. Aggiorna il materiale
          e il relativo pacchetto di evidenze prima di ripresentarlo alla Human Product Review.
        </p>
        <small className="technical-ref">{evidenceRef}</small>
      </>
    );
  }

  const approve = () => {
    if (structuralBlockers.length > 0) return;
    const reviewedAt = new Date().toISOString();
    onPatch({
      humanState: "REVIEW",
      productReview: { decision: "PASS", reviewedAt, evidenceRef },
      worldReview: { decision: "PASS", reviewedAt, evidenceRef },
      storyboardReady: true,
    });
  };

  return (
    <>
      <h1>Human Product Review</h1>
      <p className="lead">
        Una sola decisione governa Mondo, Agency, Choreography, Storyboard e Transfer.
        La preview resta bloccata finché questo pacchetto non riceve PASS.
      </p>
      <div className="production-wait">
        <span className="status-dot neutral" aria-hidden="true" />
        <div>
          <strong>Pacchetto pronto per decisione umana</strong>
          <p>
            Il PASS abilita soltanto l’anteprima Atlas non pubblica. Non concede autorità
            di pubblicazione, uso studente o calcolo a pagamento.
          </p>
          <small className="technical-ref">{evidenceRef}</small>
        </div>
      </div>
      {structuralBlockers.length > 0 && (
        <ol className="blocker-list">
          {structuralBlockers.map((blocker) => (
            <li key={blocker}>{blockerLabel(blocker)}</li>
          ))}
        </ol>
      )}
      <div className="review-actions">
        <button
          className="secondary-action"
          onClick={() => onPatch({
            humanState: "REVIEW",
            productReview: {
              decision: "REVISE",
              reviewedAt: new Date().toISOString(),
              evidenceRef,
            },
            storyboardReady: false,
          })}
        >
          Richiedi modifiche
        </button>
        <button
          className="secondary-action"
          onClick={() => onPatch({
            humanState: "REVIEW",
            productReview: {
              decision: "REJECT",
              reviewedAt: new Date().toISOString(),
              evidenceRef,
            },
            storyboardReady: false,
          })}
        >
          Rifiuta pacchetto
        </button>
        <button
          className="primary-action"
          disabled={structuralBlockers.length > 0}
          onClick={approve}
        >
          Approva pacchetto
        </button>
      </div>
    </>
  );
}

function PreviewStage({ readiness, onPrepare, onOpen, onGoTo }: {
  readiness: ReturnType<typeof derivePreviewReadiness>;
  onPrepare: () => Promise<void>;
  onOpen: () => Promise<void>;
  onGoTo: (stage: TeacherStage) => void;
}) {
  const { audience, blockers, state, snapshot, outcome, bridgeConfigured } = readiness;
  const isReview = audience === "review";
  const openLabel = isReview ? "Apri anteprima di revisione" : "Apri in Atlas";
  const scope = "Questa prova non pubblica né assegna il percorso agli studenti.";
  if (state === "blocked") return (
    <>
      <h1>Completa i passaggi per provare il percorso.</h1>
      <p className="lead">Apri il punto da sistemare e poi torna qui. {scope}</p>
      <ol className="blocker-list">
        {blockers.map(blocker => {
          const action = blockerAction(blocker);
          return <li key={blocker}><p>{blockerLabel(blocker)}</p>
            {action.stage !== "Prova" && <button type="button" className="quiet-action" onClick={() => onGoTo(action.stage)}>{action.label} →</button>}
          </li>;
        })}
      </ol>
    </>
  );

  if (state === "prepare") return (
    <>
      <h1>Prepara una copia per la prova.</h1>
      <p className="lead">{scope}</p>
      {!bridgeConfigured && <p>Puoi conservare la copia qui, ma in questo ambiente non puoi ancora aprirla in Atlas.</p>}
      <button className="primary-action" type="button" onClick={() => void onPrepare()}>
        {isReview ? "Prepara anteprima di revisione" : "Prepara anteprima Atlas"}
      </button>
    </>
  );

  return (
    <>
      <h1>{state === "not-configured" ? "Copia pronta, ma non apribile qui." : "Copia di prova pronta."}</h1>
      <p className="lead">{scope}</p>
      {state === "not-configured" && <p role="status">{previewOpenMessage("not-configured")}</p>}
      {state === "opening" && <p role="status">Attendo che Atlas confermi l’apertura…</p>}
      {state === "opened" && <p role="status">Atlas ha confermato l’apertura dell’anteprima.</p>}
      {state === "open-error" && <p role="alert">{previewOpenMessage(outcome)}</p>}
      {state !== "not-configured" && <button className="primary-action preview-open-action" type="button"
        disabled={state === "opening"} onClick={() => void onOpen()}>
        {state === "open-error" ? "Riprova l’apertura" : openLabel}
      </button>}
      {snapshot && <details className="technical-ref"><summary>Dettagli della copia di prova</summary>
        <p>Versione {snapshot.version} · Impronta {snapshot.packageDigest.slice(0,12)}…</p>
      </details>}
    </>
  );
}

function blockerLabel(blocker: string) {
  const labels: Record<string, string> = {
    STORY_REVIEW_NOT_PASS: "La storia non è ancora stata approvata.",
    PRODUCT_REVIEW_NOT_PASS: "La revisione del percorso non è ancora conclusa.",
    WORLD_REVIEW_NOT_PASS: "L’ambiente non è ancora stato approvato.",
    EXPERIENCE_NOT_SELECTED: "Non hai ancora scelto la forma dell’esperienza.",
    STORYBOARD_NOT_READY: "Lo storyboard non è ancora segnato come pronto.",
    NO_SCENES: "Non esiste ancora nessuna scena.",
    INCOMPLETE_SCENES: "Una o più scene non hanno situazione, azione e conseguenza.",
    INCOMPLETE_STAGE_PLACES: "Completa i luoghi e gli indizi nelle scene: nomi, descrizioni e riferimenti devono essere validi.",
    INCOMPLETE_SCENE_MEDIA: "Completa l’immagine interattiva: file valido, descrizione alternativa, almeno un punto e limiti di spazio.",
    INCOMPLETE_CHOICES: "Una scena di scelta non ha ancora almeno due possibilità complete.",
    INCOMPLETE_WORLD_STATE: "Una scena contiene uno stato del mondo incompleto: servono luogo, stato e almeno un segnale osservabile.",
    TERMINAL_CHOICE_NEEDS_CLOSURE: "L’ultima scena è una scelta: aggiungi una breve scena di chiusura dopo la conseguenza.",
    TRANSFER_SCENE_REQUIRED: "Manca una scena di trasferimento in una situazione nuova.",
  };
  return labels[blocker] ?? blocker;
}

function firstStageFor(blockers: string[]): (typeof STAGES)[number] {
  if (blockers.includes("STORY_REVIEW_NOT_PASS")) return "Storia";
  if (blockers.includes("PRODUCT_REVIEW_NOT_PASS")) return "Revisione";
  if (blockers.includes("WORLD_REVIEW_NOT_PASS")) return "Mondo";
  if (blockers.includes("EXPERIENCE_NOT_SELECTED")) return "Esperienza";
  return "Scene";
}

function humanStateLabel(project: PathwayProject) {
  if (project.productionState === "WAITING_FOR_COMPUTE") return "Produzione in attesa";
  const labels: Record<PathwayProject["humanState"], string> = {
    IDEA: "Idea", STORY_DRAFT: "Bozza della storia", STORY_REVIEW: "Revisione della storia",
    WORLD_DESIGN: "Progettazione dell’ambiente", SCENES: "Scene in lavorazione",
    PRODUCTION: "Materiali in lavorazione", PREVIEW: "Copia di prova preparata",
    REVIEW: "Revisione del percorso", PUBLISH_CANDIDATE: "Candidato alla pubblicazione",
    PUBLISHED: "Pubblicato", WITHDRAWN: "Ritirato",
  };
  return labels[project.humanState] ?? "Stato non riconosciuto";
}

function ageLabel(ageBand: PathwayProject["ageBand"]) {
  if (ageBand === "lower-secondary") return "Secondaria I grado";
  if (ageBand === "later-primary") return "Primaria · ultimi anni";
  return "Primo ciclo";
}
