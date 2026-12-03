import {test} from "node:test";
import assert from "node:assert/strict";
import {defaultDidacticConfig,sourceForIdea} from "./didactic-content-candidates";
import {composeDidacticDraft} from "./didactic-draft";
import {projectLessonForLim} from "./lesson-flow";
import {readLessonOutcome,saveLessonOutcome,lessonsToResume} from "./lesson-outcome";
import {saveLessonMaterial} from "./lesson-material";
import {OLIVE_DIAGRAM} from "./olive-lesson";
const topic="Dall’oliveto alla bottiglia";
const p={projectId:"2c",revision:1,idea:topic,grammar:""};
function store(){
 const m=new Map<string,string>();
 return {getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v);},removeItem:(k:string)=>{m.delete(k);}};
}
test("La lezione sull’olio per la 2C funziona in entrambe le durate senza attestare il curricolo",()=>{
 const c=defaultDidacticConfig(topic);
 assert.equal(c.grade,"seconda");
 assert.equal(c.durationMinutes,55);
 for(const durationMinutes of [25,55]){
  const pack=sourceForIdea(topic,durationMinutes);
  const d=composeDidacticDraft({project:p,config:{...c,durationMinutes},pack,draftId:"olive"});
  assert.equal(d.sources[0]?.id,"pack-olive-ufita");
  assert.equal(d.steps.reduce((n,s)=>n+s.minutes,0),durationMinutes);
  assert.equal(d.curricolo.status,"UNBOUND");
  assert.equal(d.governance.publicationAuthorized,false);
 }
});
test("the 2C teacher note persists and ranks by lesson outcome, not editing",()=>{
 const storage=store(), note="Da riprendere: perché si separano olio e acqua?";
 const t="2026-12-03T20:20:00.000Z";
 saveLessonOutcome(storage,"2c",{status:"resume",note},t);
 assert.equal(readLessonOutcome(storage,"2c")?.note,note);
 assert.equal(readLessonOutcome(storage,"1a"),null);
 assert.deepEqual(lessonsToResume(storage,[{projectId:"1a",archived:false},{projectId:"2c",archived:false}]).map(x=>x.project.projectId),["2c"]);
 assert.deepEqual(lessonsToResume(storage,[{projectId:"2c",archived:true}]),[]);
 const d=composeDidacticDraft({project:p,config:defaultDidacticConfig(topic),pack:sourceForIdea(topic,55),draftId:"olive"});
 const linked=saveLessonMaterial(storage,p,d,d.steps[1].id,OLIVE_DIAGRAM);
 const lim=projectLessonForLim(d,p,1,false,linked);
 assert.equal(lim?.material?.title,"Dentro il frantoio");
 assert.ok(!JSON.stringify(lim).includes(note));
 saveLessonOutcome(storage,"2c",{status:"done",note:""},t);
 assert.deepEqual(lessonsToResume(storage,[{projectId:"2c",archived:false}]),[]);
 assert.throws(()=>saveLessonOutcome(storage,"2c",{status:"resume",note:" ".repeat(2)},t));
});
