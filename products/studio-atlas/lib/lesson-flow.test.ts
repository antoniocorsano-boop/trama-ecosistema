import { test } from "node:test";
import assert from "node:assert/strict";
import { composeDidacticDraft } from "./didactic-draft";
import { defaultDidacticConfig, sourceForIdea } from "./didactic-content-candidates";
import { projectLessonForLim, projectionView, projectionSearch } from "./lesson-flow";

const project={projectId:"p",revision:1,idea:"La sfida dei materiali",grammar:""};
function make(grade?:string){
 const config=defaultDidacticConfig(project.idea);
 return composeDidacticDraft({project,config:{...config,grade:grade??config.grade},pack:sourceForIdea(project.idea,config.durationMinutes,config.differentiationMode),draftId:"d"});
}
test("a new pencil lesson composes from its explicit 25-minute contextual candidate",()=>{
 const d=make();
 assert.equal(d.config.grade,"prima");
 assert.equal(d.steps.reduce((n,s)=>n+s.minutes,0),25);
 assert.equal(d.sources[0]?.id,"pack-pencil");
 assert.equal(d.curricolo.status,"UNBOUND");
 assert.equal(d.governance.studentAuthorized,false);
 assert.equal(sourceForIdea("Un argomento non presente",25),undefined);
});
test("LIM projection is allowlisted and reveals feedback only on request",()=>{
 const d=make();
 d.steps[0].content="NOTA RISERVATA DOCENTE";
 const first=projectLessonForLim(d,project,0);
 const last=projectLessonForLim(d,project,2);
 const revealed=projectLessonForLim(d,project,2,true);
 assert.equal(first?.illustration,"pencil");
 assert.equal(first?.material,null);
 assert.equal(first?.instruction,d.steps[0].instruction);
 assert.ok(!JSON.stringify(first).includes("NOTA RISERVATA"));
 assert.ok(!JSON.stringify(last).includes(d.assessmentItems[0].feedback));
 assert.equal(revealed?.feedback[0],d.assessmentItems[0].feedback);
 assert.deepEqual(projectLessonForLim(d,project,0,true)?.feedback,[]);
});
test("LIM refuses a wrong class, invalid step and obsolete or different project",()=>{
 assert.equal(projectLessonForLim(make("terza"),project,0),null);
 assert.equal(projectLessonForLim(make(),project,99),null);
 assert.equal(projectLessonForLim(make(),{...project,revision:2},0),null);
 assert.equal(projectLessonForLim(make(),{...project,projectId:"q"},0),null);
});

test("LIM and neutral exit survive reload without reopening teacher content",()=>{
 assert.equal(projectionView("?vista=lim"),"lim");
 assert.equal(projectionView("?vista=fine-lim"),"lim-end");
 assert.equal(projectionView("?vista=guida"),"prepare");
 assert.equal(projectionSearch("?other=1","lim").get("vista"),"lim");
 const exit=projectionSearch("?other=1&vista=lim","lim-end");
 assert.equal(exit.get("vista"),"fine-lim");
 assert.equal(projectionView(exit.toString()),"lim-end");
 const guide=projectionSearch(exit.toString(),"guide");
 assert.equal(guide.has("vista"),false);
 assert.equal(guide.get("other"),"1");
});
