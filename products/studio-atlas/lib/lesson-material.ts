import {DIAGRAM_ROOT, DIAGRAM_STEM, DIAGRAM_VARIANTS, type DiagramVariant} from "./education-diagram";
import {OLIVE_DIAGRAM,OLIVE_DIAGRAM_VIEW,OLIVE_SOURCE_ID,OLIVE_SOURCE_REF} from "./olive-lesson";
import type {Draft} from "./didactic-draft";

type ProjectRef = {projectId:string;revision:number};
type Store = Pick<Storage,"getItem"|"setItem"|"removeItem">;
export type DiagramSelection = {asset?:"olive-ufita";variant:DiagramVariant;sha256:string};
type LessonMaterial = DiagramSelection & {projectId:string;revision:number;stepId:string};
const key=(id:string)=>"studio-atlas:lesson-material:v1:"+id;
export const LESSON_DIAGRAM_TITLE="Dal campo alla tavola";
export const LESSON_DIAGRAM_ALT="Dal campo alla tavola: coltivazione, raccolta, distribuzione e consumo.";

function isSelection(x:unknown):x is DiagramSelection {
  if(!x || typeof x!=="object")return false;
  const r=x as Record<string,unknown>;
  return (r.asset===undefined || (r.asset===OLIVE_DIAGRAM.asset && r.variant===OLIVE_DIAGRAM.variant && r.sha256===OLIVE_DIAGRAM.sha256)) && DIAGRAM_VARIANTS.some(v=>v===r.variant) && typeof r.sha256==="string" && /^[0-9a-f]{64}$/.test(r.sha256);
}
function matches(x:unknown,project:ProjectRef,draft:Draft):x is LessonMaterial {
  if(!isSelection(x))return false;
  const r=x as Partial<LessonMaterial>;
  return (!r.asset || hasOliveMaterialSource(draft)) && r.projectId===project.projectId && r.revision===project.revision &&
    draft.projectId===project.projectId && draft.sourceProjectRevision===project.revision &&
    typeof r.stepId==="string" && draft.steps.some(s=>s.id===r.stepId);
}
export function hasOliveMaterialSource(draft:Draft){return draft.sources.some(s=>s.id===OLIVE_SOURCE_ID&&s.ref===OLIVE_SOURCE_REF);}
export function lessonMaterialTitle(selection:DiagramSelection){return selection.asset===OLIVE_DIAGRAM.asset?OLIVE_DIAGRAM_VIEW.title:LESSON_DIAGRAM_TITLE;}
export function readLessonMaterial(storage:Store,project:ProjectRef,draft:Draft) {
  const raw=storage.getItem(key(project.projectId));
  if(!raw)return null;
  try {const record:unknown=JSON.parse(raw);return matches(record,project,draft)?record:null;}
  catch{return null;}
}
export function saveLessonMaterial(storage:Store,project:ProjectRef,draft:Draft,stepId:string,selection:DiagramSelection) {
  const value:LessonMaterial={projectId:project.projectId,revision:project.revision,stepId,...(selection.asset===undefined?{}:{asset:selection.asset}),variant:selection.variant,sha256:selection.sha256};
  if(!matches(value,project,draft))throw Error("LESSON_MATERIAL_INVALID");
  storage.setItem(key(project.projectId),JSON.stringify(value));
  return value;
}
export function clearLessonMaterial(storage:Store,id:string) {
  storage.removeItem(key(id));
}
export function projectLessonMaterial(value:unknown,project:ProjectRef,draft:Draft,stepId:string) {
  if(!matches(value,project,draft) || value.stepId!==stepId)return null;
  if(value.asset===OLIVE_DIAGRAM.asset)return OLIVE_DIAGRAM_VIEW;
  return {title:LESSON_DIAGRAM_TITLE,alt:LESSON_DIAGRAM_ALT,src:DIAGRAM_ROOT+DIAGRAM_STEM+"-"+value.variant+".svg",sha256:value.sha256};
}
export type ProjectedLessonMaterial=NonNullable<ReturnType<typeof projectLessonMaterial>>;
