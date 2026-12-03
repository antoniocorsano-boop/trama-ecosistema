export const LESSON_OUTCOMES=[{id:"done",label:"Svolta"},{id:"resume",label:"Da riprendere"},{id:"deferred",label:"Rinviata"}] as const;
export type LessonOutcomeStatus=typeof LESSON_OUTCOMES[number]["id"];
export type LessonOutcome={status:LessonOutcomeStatus;note:string;savedAt:string};
type Store=Pick<Storage,"getItem"|"setItem">;
const key=(id:string)=>"studio-atlas:lesson-outcome:v1:"+id;
const status=(value:unknown):value is LessonOutcomeStatus=>LESSON_OUTCOMES.some(x=>x.id===value);
const noteOk=(state:LessonOutcomeStatus,note:string)=>note.length<=240&&(state!=="resume"||note.length>0);
export function readLessonOutcome(storage:Pick<Store,"getItem">,id:string):LessonOutcome|null {
  try{
    const v=JSON.parse(storage.getItem(key(id))??"null");
    return v && v.projectId===id && status(v.status) && typeof v.note==="string" && noteOk(v.status,v.note) &&
      typeof v.savedAt==="string" && new Date(v.savedAt).toISOString()===v.savedAt ?
      {status:v.status,note:v.note,savedAt:v.savedAt}:null;
  }catch{return null;}
}
export function saveLessonOutcome(storage:Store,id:string,input:{status:LessonOutcomeStatus;note:string},savedAt=new Date().toISOString()):LessonOutcome{
  const note=input.note.trim();
  if(!id||!status(input.status)||!noteOk(input.status,note)||new Date(savedAt).toISOString()!==savedAt)throw Error("INVALID_LESSON_OUTCOME");
  const next={status:input.status,note,savedAt};
  storage.setItem(key(id),JSON.stringify({projectId:id,...next}));
  return next;
}
export function lessonsToResume<T extends {projectId:string;archived?:boolean}>(storage:Pick<Store,"getItem">,projects:T[]) {
  return projects.flatMap(project=>{
    const outcome=project.archived?null:readLessonOutcome(storage,project.projectId);
    return outcome?.status==="resume"?[{project,outcome}]:[];
  }).sort((a,b)=>b.outcome.savedAt.localeCompare(a.outcome.savedAt));
}
