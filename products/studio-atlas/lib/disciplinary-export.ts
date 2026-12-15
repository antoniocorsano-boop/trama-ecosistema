// R12.6 LAB: local editorial delivery, not publication authority.
import { validatePath } from "./disciplinary-validator.mjs";
export const arena = {
  "source": "antoniocorsano-boop/CurManLight_arena@d8b1bf43388cb5c4cdcc940b0c558bb128976c4c:exports/atlas-curriculum/current.json",
  "sourceBlob": "d1ab3fd860db9c043452e62359e404e4c9b94bfd",
  "atlasSource": "antoniocorsano-boop/Curriculum-Atlas@d2938378c9384c5122adb8379396dbad5b4385fe:src/features/curriculum/arena-curriculum-export.json",
  "contract": "ARENA_ATLAS_CURRICULUM_EXPORT_V1",
  "authorityState": "PROVISIONAL_COMPLETE",
  "authorityReceiptRef": null,
  "integrityDigest": null,
  "masterVersion": "1.3",
  "structuralFingerprint": "b355be71",
  "disciplineId": "tecnologia",
  "schoolStage": "Secondaria di primo grado",
  "bands": [
    {
      "id": "secondaria-di-primo-grado-tecnologia-classe-i",
      "grade": 1,
      "objectives": [
        "osservare/misurare",
        "produrre rappresentazioni",
        "analizzare oggetti/materiali",
        "seguire procedure",
        "realizzare/verificare",
        "organizzare dati",
        "riconoscere sicurezza e impatti"
      ],
      "knowledge": [
        "oggetti/sistemi",
        "misura",
        "disegno tecnico di base",
        "materiali",
        "procedure",
        "sicurezza",
        "sostenibilità",
        "digitale/dati"
      ]
    },
    {
      "id": "secondaria-di-primo-grado-tecnologia-classe-ii",
      "grade": 2,
      "objectives": [
        "produrre rappresentazioni più rigorose",
        "analizzare proprietà/cicli dei materiali",
        "leggere processi produttivi",
        "interpretare elementi di territorio/abitare",
        "organizzare informazioni",
        "progettare semplici soluzioni"
      ],
      "knowledge": [
        "disegno/scala",
        "materiali/filiere",
        "abitare/territorio",
        "processi",
        "dati",
        "sicurezza/sostenibilità"
      ]
    },
    {
      "id": "secondaria-di-primo-grado-tecnologia-classe-iii",
      "grade": 3,
      "objectives": [
        "rappresentare soluzioni",
        "analizzare sistemi energetici/produttivi",
        "confrontare impatti",
        "usare dati",
        "progettare",
        "verificare",
        "documentare",
        "motivare scelte e interessi professionali"
      ],
      "knowledge": [
        "progetto/rappresentazione",
        "energia",
        "sistemi produttivi",
        "ambiente",
        "dati/digitale",
        "valutazione",
        "orientamento"
      ]
    }
  ]
} as const;
export type Grade = 1 | 2 | 3;
export type Scene = { title:string; situation:string; question:string; feedback:string; tag:string; blocks:unknown[][] };
export type Source = {title:string; id:string; revision:string; grade:Grade; objectives:string[]; scenes:Scene[]};
const fail=(message:string):never=>{throw new Error(message)};
function req(ok:unknown,message:string):asserts ok {if(!ok)fail(message);}
function record(value:unknown,keys:string[]): value is Record<string,unknown> {
 return !!value && typeof value==="object" && !Array.isArray(value) && Object.keys(value).length===keys.length && keys.every(k=>Object.hasOwn(value,k));
}
const text=(v:unknown,n:number):v is string=>typeof v==="string"&&v.trim().length>0&&v.length<=n;
export async function makeDelivery(input:unknown) {
 req(record(input,["title","id","revision","grade","objectives","scenes"]),"Struttura editoriale non valida");
 const a=input;
 req(text(a.title,160)&&typeof a.id==="string"&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(a.id)&&typeof a.revision==="string"&&/^[a-z0-9][a-z0-9.-]{0,40}$/.test(a.revision),"Identità o revisione non valida");
 req(a.grade===1||a.grade===2||a.grade===3,"Annualità non ammessa");
 const band=arena.bands.find(b=>b.grade===a.grade)!;
 req(Array.isArray(a.objectives)&&a.objectives.length>0&&a.objectives.length<=band.objectives.length&&new Set(a.objectives).size===a.objectives.length&&a.objectives.every(o=>typeof o==="string"&&(band.objectives as readonly string[]).includes(o)),"Obiettivi non attestati nell’estratto Arena");
 req(Array.isArray(a.scenes)&&a.scenes.length>0&&a.scenes.length<=30,"Numero di tappe non valido");
 for(const scene of a.scenes){req(record(scene,["title","situation","question","feedback","tag","blocks"]),"Struttura della tappa non valida");}
 // Clone JSON values before async work; no external references in the returned payload.
 const sourceText=JSON.stringify(a,null,2)+"\n";
 req(new TextEncoder().encode(sourceText).byteLength<=512000,"Sorgente troppo grande");
 const s=JSON.parse(sourceText) as Source;
 const p={id:s.id,key:`atlas.${s.id}.${s.revision}`,title:s.title,classe:`TECNOLOGIA · ${s.grade}ª`,theme:"ATLAS",publication:{status:"candidate",arenaRef:null,revision:s.revision,schemaVersion:1},lessons:s.scenes.map(x=>[x.title,x.situation,"",x.question,[],null,x.feedback]),meta:s.scenes.map(x=>({art:"immagine",tag:x.tag,question:x.question,points:[]})),pics:Array(s.scenes.length+1).fill(null),extra:s.scenes.map(x=>x.blocks)};
 validatePath(p);
 req(globalThis.crypto?.subtle,"Impronta SHA-256 non disponibile in questo contesto");
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(sourceText));
 const sourceSha256=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,"0")).join("");
 const pack={schemaVersion:"atlas.disciplinary.editorial-lab/v1",mode:"LAB_ONLY",payload:p,binding:{grade:s.grade,bandId:band.id,objectives:s.objectives},media:p.pics,provenance:{kind:"LAB_AUTHORED_SAMPLE",sourceSha256,editorialRevision:s.revision}};
 const packageText=JSON.stringify(pack,null,2)+"\n";
 req(new TextEncoder().encode(packageText).byteLength<=512000,"Pacchetto troppo grande");
 return {id:s.id,sourceText,packageText};
}
