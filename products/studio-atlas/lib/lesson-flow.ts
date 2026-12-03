import { validateDidacticDraft, type Draft } from "./didactic-draft";
import { projectLessonMaterial } from "./lesson-material";
import { PENCIL_SOURCE_ID } from "./pencil-lesson";

type ProjectRef = {projectId:string;revision:number};
export function lessonAvailability(draft:Draft|null, project:ProjectRef) {
  if (!draft) return "missing";
  if (validateDidacticDraft(draft).length || draft.projectId!==project.projectId) return "invalid";
  if (draft.sourceProjectRevision!==project.revision) return "stale";
  return draft.steps.length ? "ready" : "missing-source";
}

// Allowlisted presentation model. No project.idea, teacher content, titles,
// notes, source metadata or criteria cross this rendering boundary.
export function projectLessonForLim(draft:Draft,project:ProjectRef,index:number,reveal=false,material?:unknown) {
  if (lessonAvailability(draft,project)!=="ready" || !Number.isSafeInteger(index) || index<0) return null;
  const step = draft.steps[index];
  if (!step) return null;
  const isLast = index===draft.steps.length-1;
  return {
    index, total:draft.steps.length, instruction:step.instruction,
    illustration:index===0 && draft.sources.some(s=>s.id===PENCIL_SOURCE_ID && s.ref==="internal:1a-materiali-matita") ? "pencil" as const : null,
    material:projectLessonMaterial(material,project,draft,step.id),
    feedback:reveal && isLast ? draft.assessmentItems.map(a=>a.feedback) : [],
  };
}

export type LessonView = "prepare" | "guide" | "lim" | "lim-end";
export function projectionView(search:string):LessonView {
  const view=new URLSearchParams(search).get("vista");
  return view==="lim"?"lim":view==="fine-lim"?"lim-end":"prepare";
}
export function projectionSearch(search:string, view:LessonView) {
  const params=new URLSearchParams(search);
  if (view==="lim") params.set("vista","lim");
  else if (view==="lim-end") params.set("vista","fine-lim");
  else params.delete("vista");
  return params;
}
