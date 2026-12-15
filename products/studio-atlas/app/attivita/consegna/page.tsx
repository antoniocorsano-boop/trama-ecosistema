"use client";
import Link from "next/link";
import "./delivery.css";
import { useState, type FormEvent } from "react";
import { arena, makeDelivery, type Source, type Scene, type Grade } from "../../../lib/disciplinary-export";
import {evaluateContentQuality} from "../../../lib/content-quality-progress";
import {makeSceneIllustration,sceneImageBytes} from "../../../lib/scene-media";
import {makeIllustratedDelivery,requireDecodedWebp,type VisualSlot} from "../../../lib/disciplinary-media-delivery";
const emptyScene=():Scene=>({title:"",situation:"",question:"",feedback:"",tag:"Osserva",blocks:[]});
function download(name:string,content:string){
 const url=URL.createObjectURL(new Blob([content],{type:"application/json"}));
 const a=document.createElement("a");a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export default function ConsegnaPage(){
 const [source,setSource]=useState<Source>({title:"",id:"",revision:"r1-lab",grade:1,objectives:[],scenes:[emptyScene()]});
 const [visuals,setVisuals]=useState<VisualSlot[]>([]);
 const [mediaStage,setMediaStage]=useState<number>(0);
 const [mediaRole,setMediaRole]=useState<"narrative"|"technical">("narrative");
 const [mediaAlt,setMediaAlt]=useState("");const [mediaSource,setMediaSource]=useState("");const [mediaFile,setMediaFile]=useState<File|null>(null);
 const [delivery,setDelivery]=useState<(Awaited<ReturnType<typeof makeDelivery>> & {qualityDigest:string;qualityVersion:string})|null>(null);
 const [busy,setBusy]=useState(false);const [error,setError]=useState("");
 const update=(patch:Partial<Source>)=>{setDelivery(null);setError("");setSource(s=>({...s,...patch}));};
 const scene=(index:number,patch:Partial<Scene>)=>update({scenes:source.scenes.map((s,i)=>i===index?{...s,...patch}:s)});
 async function attachVisual(){
  if(busy||!mediaFile)return;setBusy(true);setDelivery(null);setError("");
  try{
   if(!mediaAlt.trim()||!mediaSource.trim())throw Error("Indica descrizione e provenienza.");
   if(mediaStage===source.scenes.length&&mediaRole!=="narrative")throw Error("La copertina deve essere narrativa.");
   if(mediaFile.size>256*1024)throw Error("Immagine oltre il limite di Studio.");
   const image=await makeSceneIllustration(new Uint8Array(await mediaFile.arrayBuffer()));
   await requireDecodedWebp(sceneImageBytes(image),image);
   setVisuals(old=>[...old.filter(v=>v.stage!==mediaStage),{...image,stage:mediaStage,role:mediaRole,source:mediaSource,alt:mediaAlt}]);
   setMediaAlt("");setMediaSource("");setMediaFile(null);
  }catch(e){setError(e instanceof Error?e.message:"Risorsa non ammessa");}finally{setBusy(false);}
 }
 function changeSceneCount(scenes:Scene[]){
  // Avoid silently rebinding a cover or illustration to a different scene.
  if(visuals.length){setError("Rimuovi le associazioni visuali prima di cambiare il numero delle tappe.");return;}
  setMediaStage(0);update({scenes});
 }
 async function generate(e:FormEvent<HTMLFormElement>){e.preventDefault();setDelivery(null);setError("");setBusy(true);try{
   const result=visuals.length?await makeIllustratedDelivery({...source,visuals}):await makeDelivery(source);
   const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(result.packageText));
   setDelivery({...result,qualityDigest:Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join(""),qualityVersion:source.revision});
  }catch(e){setError(e instanceof Error?e.message:"Consegna non valida");}finally{setBusy(false);}}
 // A proposed review plan, not governed evidence; never infer PASS from a package.
 const candidate=delivery?{activityId:delivery.id,version:delivery.qualityVersion,manifestDigest:delivery.qualityDigest}:null;
 const quality=candidate?evaluateContentQuality(candidate,{...candidate,narrative:true,visual:true,voice:"NOT_PLANNED"},[]):null;
 return <main className="studio-shell activity-shell disciplinary-delivery-shell">
 <nav className="back-nav"><Link href="/attivita">← Attività di Studio Atlas</Link></nav>
 <header className="studio-header"><div><p className="eyebrow">Laboratorio disciplinare</p><h1>Prepara una consegna editoriale</h1></div></header>
 <section className="activity-import"><p>Bozza locale di Tecnologia. Arena 1.3: curricolo provvisorio, non vigente. I riferimenti sono proposte da verificare. Non inserire dati personali degli studenti. Questa funzione non pubblica, non salva a distanza e non assegna attività.</p>
 <form className="activity-form" onSubmit={generate}><fieldset disabled={busy} style={{display:"grid",gap:12,minWidth:0}}>
 <legend>Identità e raccordo</legend>
 <label>Titolo<input required maxLength={160} value={source.title} onChange={e=>update({title:e.target.value})}/></label>
 <label>Identificativo (lettere minuscole, numeri e trattini)<input required pattern={"[a-z0-9][a-z0-9\\-]{0,63}"} value={source.id} onChange={e=>update({id:e.target.value})}/></label>
 <label>Revisione<input required pattern={"[a-z0-9][a-z0-9.\\-]{0,40}"} value={source.revision} onChange={e=>update({revision:e.target.value})}/></label>
 <label>Annualità<select value={source.grade} onChange={e=>update({grade:Number(e.target.value) as Grade,objectives:[]})}>{[1,2,3].map(g=><option key={g} value={g}>Classe {g}</option>)}</select></label>
 <fieldset><legend>Obiettivi Arena proposti</legend>{arena.bands.find(b=>b.grade===source.grade)!.objectives.map(o=><label key={o} style={{display:"block"}}><input type="checkbox" checked={source.objectives.includes(o)} onChange={e=>update({objectives:e.target.checked?[...source.objectives,o]:source.objectives.filter(x=>x!==o)})}/> {o}</label>)}</fieldset>
 {source.scenes.map((s,i)=><fieldset key={i} style={{display:"grid",gap:8,minWidth:0}}><legend>Tappa {i+1}</legend>
 <label>Titolo<input required maxLength={160} value={s.title} onChange={e=>scene(i,{title:e.target.value})}/></label>
 <label>Situazione<textarea required maxLength={1200} value={s.situation} onChange={e=>scene(i,{situation:e.target.value})}/></label>
 <label>Domanda<textarea required maxLength={300} value={s.question} onChange={e=>scene(i,{question:e.target.value})}/></label>
 <label>Riscontro<textarea required maxLength={2000} value={s.feedback} onChange={e=>scene(i,{feedback:e.target.value})}/></label>
 <label>Invito all’azione<input required maxLength={80} value={s.tag} onChange={e=>scene(i,{tag:e.target.value})}/></label>
 <label>Approfondimento facoltativo<textarea maxLength={6000} value={String(s.blocks[0]?.[1]??"")} onChange={e=>scene(i,{blocks:e.target.value.trim() ? [["Paragrafo",e.target.value]] : []})}/></label>
 <button type="button" disabled={source.scenes.length===1} onClick={()=>changeSceneCount(source.scenes.filter((_,j)=>j!==i))}>Elimina tappa</button></fieldset>)}
 <button type="button" disabled={source.scenes.length>=30} onClick={()=>changeSceneCount([...source.scenes,emptyScene()])}>Aggiungi tappa</button>
 <fieldset style={{display:"grid",gap:10,minWidth:0}}><legend>Risorse visuali della consegna</legend>
 <p>Riusa i file WebP della produzione. La decodifica integrale avviene su questo dispositivo; se non è disponibile puoi preparare una consegna testuale. Nessuna generazione automatica; diritti, pertinenza e revisione visiva restano da accertare.</p>
 <label>Destinazione<select value={mediaStage} onChange={e=>setMediaStage(Number(e.target.value))}>{source.scenes.map((_,i)=><option key={i} value={i}>Tappa {i+1}</option>)}<option value={source.scenes.length}>Copertina</option></select></label>
 <label>Ruolo<select value={mediaRole} onChange={e=>setMediaRole(e.target.value as VisualSlot["role"])}><option value="narrative">Illustrazione narrativa</option><option value="technical">Diagramma o schema tecnico</option></select></label>
 <label>File WebP<input type="file" accept="image/webp,.webp" onChange={e=>setMediaFile(e.target.files?.[0]??null)}/></label>
 <label>Descrizione alternativa<input maxLength={300} value={mediaAlt} onChange={e=>setMediaAlt(e.target.value)}/></label>
 <label>Riferimento alla fonte o produzione<input maxLength={200} value={mediaSource} onChange={e=>setMediaSource(e.target.value)}/></label>
 <button type="button" disabled={!mediaFile||!mediaAlt.trim()||!mediaSource.trim()} onClick={attachVisual}>Associa immagine</button>
 {visuals.map(v=><figure key={v.stage} style={{margin:0}}><img style={{display:"block",maxWidth:"100%",maxHeight:240,objectFit:"contain"}} src={"data:image/webp;base64,"+v.base64} alt={v.alt}/><figcaption>{v.stage===source.scenes.length?"Copertina":"Tappa "+(v.stage+1)} · {v.role==="technical"?"Tecnico":"Narrativo"} · revisione da effettuare</figcaption><button type="button" onClick={()=>{setVisuals(old=>old.filter(x=>x.stage!==v.stage));setDelivery(null);}}>Rimuovi associazione</button></figure>)}
 </fieldset>
 <button type="submit" className="primary-action">{busy?"Verifica in corso…":"Verifica e prepara i file"}</button></fieldset></form>
 {error&&<p role="alert" className="activity-message error">{error}</p>}
 {delivery&&<section aria-label="Consegna pronta"><p role="status">Consegna di laboratorio formalmente predisposta. L’acquisizione e la revisione del contenuto sono ancora da effettuare. Scarica entrambi i file; non costituiscono autorizzazione alla pubblicazione.</p><button type="button" onClick={()=>download(delivery.id+"-source.json",delivery.sourceText)}>Scarica sorgente</button> <button type="button" onClick={()=>download(delivery.id+"-package.json",delivery.packageText)}>Scarica pacchetto</button>
 {quality&&<section aria-label="Piano proposto di revisione"><h3>Revisione del prodotto</h3><p>Proposta legata all’impronta del pacchetto. Nessuna evidenza governata è stata acquisita. La produzione non equivale ad approvazione.</p>
 {quality.steps.map(step=><details key={step.title}><summary>{step.title} · da verificare</summary><ul>{step.items.map(item=><li key={item.id}><strong>{item.label}</strong> — {item.action}</li>)}</ul></details>)}
 </section>}
 </section>}
 </section></main>;
}
