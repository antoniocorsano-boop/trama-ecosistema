import { test } from "node:test";
import assert from "node:assert/strict";
import { findWorkMode } from "./authoring-catalog";
import { getPreviewBlockers, getReviewPreviewBlockers } from "./preview";
import { EMPTY_EXPERIENCE, EMPTY_STORY, EMPTY_WORLD, type PathwayProject } from "./model";
import {
  derivePreviewReadiness, initialStage, loadTeacherStage, saveTeacherStage,
  previewOpenMessage, blockerAction, type PreviewAttempt,
} from "./teacher-navigation";

test("ultima fase per progetto senza modificare la bozza; esplicito > ultima fase > preferenza precedente", () => {
  const values = new Map([["studio-atlas.projects.v0.1", '{"revision":4,"digest":"original"}']]);
  const storage = { getItem:(k:string)=>values.get(k)??null, setItem:(k:string,v:string)=>{values.set(k,v)} };
  assert.equal(loadTeacherStage(storage,"p1"),undefined);
  assert.equal(saveTeacherStage(storage,"p1","Scene"),true);
  assert.equal(saveTeacherStage(storage,"p2","Storia"),true);
  assert.equal(loadTeacherStage(storage,"p1"),"Scene");
  assert.equal(loadTeacherStage(storage,"p2"),"Storia");
  assert.equal(initialStage(findWorkMode("REVIEW"),"Scene",findWorkMode("PRODUCTION")),"Revisione");
  assert.equal(initialStage(undefined,"Scene",findWorkMode("PRODUCTION")),"Scene");
  assert.equal(initialStage(undefined,undefined,findWorkMode("PRODUCTION")),"Produzione");
  assert.equal(initialStage(undefined,undefined,undefined),"Idea");
  assert.equal(initialStage(undefined,"Scene",findWorkMode("DOCUMENT")),"Scene");
  assert.equal(values.get("studio-atlas.projects.v0.1"),'{"revision":4,"digest":"original"}');
  const pref=[...values.keys()].find(k=>k.endsWith(":p1"))!;
  values.set(pref,"PUBLISHED");
  assert.equal(loadTeacherStage(storage,"p1"),undefined);
  const broken={getItem:()=>{throw new Error()},setItem:()=>{throw new Error()}};
  assert.equal(loadTeacherStage(broken,"p1"),undefined);
  assert.equal(saveTeacherStage(broken,"p1","Scene"),false);
});

const idea = {projectId:"probe",revision:9,experience:EMPTY_EXPERIENCE,story:EMPTY_STORY,world:EMPTY_WORLD,storyReview:{decision:"DRAFT"},worldReview:{decision:"DRAFT"},scenes:[]} as unknown as PathwayProject;
test("la navigazione cita esattamente i blocchi di dominio, separando revisione e vista studente",()=>{
  for (const project of [idea,{...idea,productReview:{decision:"PASS"}} as PathwayProject]){
    const state=derivePreviewReadiness(project,true);
    assert.deepEqual(state.blockers,project.productReview?.decision==="PASS"?getPreviewBlockers(project):getReviewPreviewBlockers(project));
    assert.equal(state.state,"blocked");
  }
  assert.equal(blockerAction("STORY_REVIEW_NOT_PASS").stage,"Storia");
  assert.equal(blockerAction("TRANSFER_SCENE_REQUIRED").stage,"Scene");
  assert.equal(blockerAction("NOT_A_PUBLIC_LABEL").stage,"Prova");
});

test("copia salvata, collegamento configurato e conferma di apertura sono fatti distinti",()=>{
  const ready={...idea,storyReview:{decision:"PASS"},experience:{...EMPTY_EXPERIENCE,grammar:"INQUIRY_EVIDENCE"},scenes:[
    {sceneId:"s",kind:"TRANSFER",interaction:"NARRATIVE",title:"Trasferisci",visibleSituation:"Vedi",learnerAction:"Fai",consequence:"Cambia",reveal:"Spiega",choices:[]}
  ]} as unknown as PathwayProject;
  assert.deepEqual(getReviewPreviewBlockers(ready),[]);
  assert.equal(derivePreviewReadiness(ready,false).state,"prepare");
  assert.equal(derivePreviewReadiness(ready,false).canOpen,false);
  assert.equal(derivePreviewReadiness(ready,true).canOpen,true);
  const saved={...ready,lastPreviewSnapshot:{version:"0.1.0-preview.8"}} as PathwayProject;
  assert.equal(derivePreviewReadiness(saved,false).state,"not-configured");
  assert.equal(derivePreviewReadiness({...saved,revision:10},true).state,"prepare");
  assert.equal(derivePreviewReadiness(saved,true).state,"open");
  const attempt = (outcome:PreviewAttempt["outcome"],revision=9)=>({projectId:"probe",revision,outcome});
  assert.equal(derivePreviewReadiness(saved,true,attempt("opening")).state,"opening");
  assert.equal(derivePreviewReadiness(saved,true,attempt("opening")).canOpen,false);
  assert.equal(derivePreviewReadiness(saved,true,attempt("opened")).state,"opened");
  assert.equal(derivePreviewReadiness(saved,true,attempt("timeout")).state,"open-error");
  assert.equal(derivePreviewReadiness(saved,true,attempt("opened",8)).state,"open");
  assert.equal(derivePreviewReadiness(idea,true,attempt("opened")).state,"blocked");
  assert.notEqual(previewOpenMessage("timeout"),previewOpenMessage("popup"));
});

test("le indicazioni principali entrano prima di esempi e banchi, e la fase ha un controllo compatto",async()=>{
  const {readFileSync}=await import("node:fs");
  const home=readFileSync("components/StudioHome.tsx","utf8");
  const workspace=readFileSync("components/PathwayWorkspace.tsx","utf8");
  assert.ok(home.indexOf("Riprendi una lezione")>=0 && home.indexOf("Riprendi una lezione")<home.indexOf("<AtelierWorkflow />"));
  assert.match(workspace,/<select[^>]+id="teacher-phase"/);
  assert.match(workspace,/aria-current=\{item === stage \? "step"/);
  assert.doesNotMatch(workspace,/collegamento Atlas attivo/);
});

test("the lesson link has a distinct name and describes its project without duplicating the workshop link",async()=>{
  const {readFileSync}=await import("node:fs");
  const home=readFileSync("components/StudioHome.tsx","utf8");
  assert.match(home,/<strong id=\{\x60project-title-\$\{project\.projectId\}\x60\}>\{project\.title\}<\/strong>/);
  assert.match(home,/<Link[^\n]+aria-describedby=\{\x60project-title-\$\{project\.projectId\}\x60\}>Riprendi lezione<\/Link>/);
});
