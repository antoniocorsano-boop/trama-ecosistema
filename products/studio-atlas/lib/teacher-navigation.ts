import { STAGES, type PathwayProject } from "./model";
import type { findWorkMode } from "./authoring-catalog";
import { getPreviewBlockers, getReviewPreviewBlockers } from "./preview";

export type TeacherStage = (typeof STAGES)[number];
type WorkMode = ReturnType<typeof findWorkMode>;
type Reader = Pick<Storage, "getItem">;
type Writer = Pick<Storage, "setItem">;
const stageKey = (id: string) => "studio-atlas.teacher-stage.v1:" + id;

export function parseStage(value: unknown): TeacherStage | undefined {
  return STAGES.find(item => item === value);
}
export function loadTeacherStage(storage: Reader, id: string) {
  try { return parseStage(storage.getItem(stageKey(id))); } catch { return undefined; }
}
export function saveTeacherStage(storage: Writer, id: string, stage: TeacherStage) {
  try { storage.setItem(stageKey(id), stage); return true; } catch { return false; }
}
export function initialStage(explicit: WorkMode, previous: TeacherStage | undefined, saved: WorkMode): TeacherStage {
  if (explicit?.availability === "EDITOR") return explicit.stage;
  return previous ?? (saved?.availability === "EDITOR" ? saved.stage : "Idea");
}

type Outcome = "opening" | "opened" | "not-configured" | "popup" | "timeout" | "failed";
export type PreviewAttempt = { projectId: string; revision: number; outcome: Outcome };
type PreviewState = "blocked" | "prepare" | "not-configured" | "open" | "opening" | "opened" | "open-error";
export function derivePreviewReadiness(project: PathwayProject, bridgeConfigured: boolean, attempt?: PreviewAttempt) {
  const audience = project.productReview?.decision === "PASS" ? "learner" : "review";
  const blockers = audience === "learner" ? getPreviewBlockers(project) : getReviewPreviewBlockers(project);
  const outcome = attempt?.projectId === project.projectId && attempt.revision === project.revision ? attempt.outcome : undefined;
  // Preparing stores a snapshot of revision N and writes the project as revision N+1.
  // Ignore older snapshots in the UI; the existing bridge always rebuilds from the current revision.
  const snapshot = project.lastPreviewSnapshot?.version === `0.1.0-preview.${project.revision - 1}`
    ? project.lastPreviewSnapshot
    : undefined;
  const state: PreviewState = blockers.length ? "blocked"
    : outcome === "not-configured" ? "not-configured"
    : outcome === "opening" ? "opening"
    : outcome === "opened" ? "opened"
    : outcome ? "open-error"
    : !snapshot ? "prepare"
    : !bridgeConfigured ? "not-configured" : "open";
  const canOpen = !blockers.length && bridgeConfigured && outcome !== "opening" && outcome !== "not-configured";
  return { audience, blockers, state, snapshot, outcome, bridgeConfigured, canOpen };
}

const actions: Record<string, { stage: TeacherStage; label: string }> = {
  STORY_REVIEW_NOT_PASS: { stage:"Storia", label:"Rivedi e approva la storia" },
  PRODUCT_REVIEW_NOT_PASS: { stage:"Revisione", label:"Completa la revisione del percorso" },
  WORLD_REVIEW_NOT_PASS: { stage:"Mondo", label:"Completa la revisione dell’ambiente" },
  EXPERIENCE_NOT_SELECTED: { stage:"Esperienza", label:"Scegli il tipo di esperienza" },
  STORYBOARD_NOT_READY: { stage:"Scene", label:"Controlla e conferma la sequenza" },
  NO_SCENES: { stage:"Scene", label:"Aggiungi una scena" },
  INCOMPLETE_SCENES: { stage:"Scene", label:"Completa situazione, azione e conseguenza" },
  INCOMPLETE_STAGE_PLACES: { stage:"Scene", label:"Completa luoghi e indizi" },
  INCOMPLETE_SCENE_MEDIA: { stage:"Scene", label:"Controlla l’immagine interattiva" },
  INCOMPLETE_CHOICES: { stage:"Scene", label:"Completa le alternative" },
  INCOMPLETE_WORLD_STATE: { stage:"Scene", label:"Completa lo stato osservabile" },
  TERMINAL_CHOICE_NEEDS_CLOSURE: { stage:"Scene", label:"Aggiungi una scena di chiusura" },
  TRANSFER_SCENE_REQUIRED: { stage:"Scene", label:"Aggiungi un’applicazione in una situazione nuova" },
};
export function blockerAction(blocker: string) {
  return Object.hasOwn(actions, blocker) ? actions[blocker] : { stage:"Prova" as const, label:"Consulta i dettagli della prova" };
}

export function previewOpenMessage(outcome: Outcome | undefined) {
  switch (outcome) {
    case "not-configured": return "Il collegamento con Atlas non è configurato in questo ambiente.";
    case "popup": return "Il browser ha bloccato la nuova finestra. Consenti l’apertura per questo sito e riprova.";
    case "timeout": return "Atlas non ha confermato l’apertura. La bozza resta qui: puoi riprovare.";
    case "failed": return "Non è stato possibile aprire l’anteprima. La bozza resta qui.";
    default: return "";
  }
}
