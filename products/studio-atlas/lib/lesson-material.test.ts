import {test} from "node:test";
import assert from "node:assert/strict";
import {composeDidacticDraft} from "./didactic-draft";
import {defaultDidacticConfig,sourceForIdea} from "./didactic-content-candidates";
import {projectLessonForLim} from "./lesson-flow";
import {readLessonMaterial,saveLessonMaterial,clearLessonMaterial} from "./lesson-material";
const project={projectId:"material-lesson",revision:1,idea:"La sfida dei materiali",grammar:""};
const config=defaultDidacticConfig(project.idea);
const draft=composeDidacticDraft({project,config,pack:sourceForIdea(project.idea,25,config.differentiationMode),draftId:"d"});
const diagram={variant:"desktop-lim-horizontal",sha256:"a".repeat(64)} as const;
function storage(){
 const data=new Map<string,string>();
 return {getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v);},removeItem:(k:string)=>{data.delete(k);}};
}
test("a confirmed diagram survives reopening and only projects on the chosen instruction",()=>{
 const db=storage();
 const saved=saveLessonMaterial(db,project,draft,draft.steps[1].id,diagram);
 const reopened=readLessonMaterial(db,project,draft);
 assert.deepEqual(reopened,saved);
 assert.equal(projectLessonForLim(draft,project,0,false,reopened)?.material,null);
 assert.equal(projectLessonForLim(draft,project,1,false,reopened)?.material?.title,"Dal campo alla tavola");
 assert.equal(projectLessonForLim(draft,project,1,false,reopened)?.material?.sha256,diagram.sha256);
 clearLessonMaterial(db,project.projectId);
 assert.equal(readLessonMaterial(db,project,draft),null);
});
test("no cross-project, stale, invalid step or arbitrary URL can reach LIM",()=>{
 const db=storage();
 assert.throws(()=>saveLessonMaterial(db,project,draft,"absent",diagram));
 assert.throws(()=>saveLessonMaterial(db,project,draft,draft.steps[1].id,{...diagram,variant:"https://other.invalid/x"} as unknown as typeof diagram));
 const saved=saveLessonMaterial(db,project,draft,draft.steps[1].id,diagram);
 assert.equal(readLessonMaterial(db,{...project,revision:2},draft),null);
 assert.equal(readLessonMaterial(db,{...project,projectId:"elsewhere"},draft),null);
 assert.equal(projectLessonForLim(draft,project,1,false,{...saved,variant:"https://other.invalid/x"} as unknown as typeof saved)?.material,null);
});
