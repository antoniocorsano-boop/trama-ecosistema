"use client";
import Link from "next/link";
import {Suspense,useCallback,useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from "react";
import {useSearchParams} from "next/navigation";
import {getProject} from "../lib/store";
import {readDocumentArchive,readDocumentDeliveries,saveDocumentDelivery} from "../lib/didactic-material-archive";
import {parseDocumentPages,parseDocumentSelection,documentSelectionMatches,type DocumentSelection,type DocumentOriginal,type DocumentDelivery,type DocumentProject} from "../lib/didactic-document";
import {downloadDocumentOriginal} from "./DocumentSourcePanel";
import "./document-source.css";

type PanelProps={sourceText:string|null;titles:string[];editorBusy:boolean;onReopen:(raw:string,isCurrent:()=>boolean)=>Promise<boolean>};
function subscribeProjects(notify:()=>void){
 window.addEventListener("storage",notify);window.addEventListener("studio-atlas:projects",notify);
 return()=>{window.removeEventListener("storage",notify);window.removeEventListener("studio-atlas:projects",notify);};
}
export function DocumentDeliveryPanel(props:PanelProps){
 return <Suspense fallback={null}><DocumentDeliveryRoute {...props}/></Suspense>;
}
function DocumentDeliveryRoute(props:PanelProps){
 const search=useSearchParams(),raw=search.toString(),selection=parseDocumentSelection(raw);
 const projectId=selection?.projectId;
 const snapshot=useCallback(()=>{
  const p=projectId?getProject(projectId):null;
  return p&&!p.archived?JSON.stringify({projectId:p.projectId,revision:p.revision}):"";
 },[projectId]);
 const current=useSyncExternalStore(subscribeProjects,snapshot,()=>"");
 if(!search.has("progetto")&&!search.has("documento"))return null;
 if(!selection||!current)return <p role="alert">Riferimento documentale non valido o progetto non disponibile. Nessun collegamento acquisito.</p>;
 const project=JSON.parse(current) as DocumentProject;
 // A change of document, project or revision invalidates pending UI state and confirmation.
 return <DocumentDeliveryScope key={JSON.stringify([selection.projectId,selection.documentSha256,project.revision])} {...props} selection={selection} project={project}/>;
}
function DocumentDeliveryScope({sourceText,titles,editorBusy,onReopen,selection,project}:PanelProps&{selection:DocumentSelection;project:DocumentProject}){
 const [original,setOriginal]=useState<DocumentOriginal|null>(null);
 const [rows,setRows]=useState<DocumentDelivery[]>([]),[error,setError]=useState(""),[status,setStatus]=useState(""),[busy,setBusy]=useState(false),[historyReady,setHistoryReady]=useState(false);
 const [mapping,setMapping]=useState<Record<number,{pages:string;basis:string}>>({}),[confirmed,setConfirmed]=useState(false);
 const lock=useRef(false),mounted=useRef(false),currentSource=useRef(sourceText),currentEditorBusy=useRef(editorBusy);
 useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useLayoutEffect(()=>{currentSource.current=sourceText;setMapping({});setConfirmed(false);setStatus("");},[sourceText]);
 useLayoutEffect(()=>{currentEditorBusy.current=editorBusy;},[editorBusy]);
 const scopeCurrent=()=>{if(!mounted.current||!documentSelectionMatches(selection,location.pathname,location.search))return false;const current=getProject(project.projectId);return !!current&&!current.archived&&current.projectId===project.projectId&&current.revision===project.revision;};
 const getCurrent=()=>scopeCurrent()?getProject(project.projectId):null;
 useEffect(()=>{let active=true;
 readDocumentArchive(project.projectId).then(async(items)=>{
  const item=items.find(r=>r.receipt.sha256===selection.documentSha256);if(!item)throw Error("DOCUMENT_NOT_FOUND");
  if(!active||!scopeCurrent())return;setOriginal(item);
  const associations=await readDocumentDeliveries(item);if(active&&scopeCurrent()){setRows(associations);setHistoryReady(true);}
 }).catch(e=>{if(active&&scopeCurrent())setError(`Archivio non verificabile (${e instanceof Error?e.message:"ARCHIVE_ERROR"}). Nessuna associazione importata.`);});
 return()=>{active=false;};},[]);
 function edit(index:number,field:"pages"|"basis",value:string){setMapping(old=>({...old,[index]:{pages:old[index]?.pages??"",basis:old[index]?.basis??"",[field]:value}}));setConfirmed(false);}
 async function associate(){
  if(!original||!sourceText||!confirmed||lock.current||!historyReady||editorBusy||!scopeCurrent()||currentSource.current!==sourceText)return;
  lock.current=true;setBusy(true);setError("");setStatus("");
  try{
   const links=titles.map((_,i)=>({stage:i+1,pages:parseDocumentPages(mapping[i]?.pages??""),basis:mapping[i]?.basis??""}));
   const saved=await saveDocumentDelivery({project,getCurrent:()=>currentSource.current===sourceText&&!currentEditorBusy.current?getCurrent():null,documentSha256:original.receipt.sha256,sourceText,links,confirmed});
   if(!scopeCurrent()||currentSource.current!==sourceText)return;
   setRows(old=>[...old.filter(r=>r.key!==saved.key),saved]);setStatus(`Sorgente ${saved.deliveryId} (${saved.deliveryRevision}) conservata nel progetto. Riferimenti dichiarati dal docente; nessuna approvazione.`);setConfirmed(false);
  }catch(e){if(scopeCurrent())setError(`Associazione non salvata (${e instanceof Error?e.message:"ARCHIVE_ERROR"}). Nessuna sorgente precedente sostituita.`);}finally{lock.current=false;if(mounted.current)setBusy(false); }
 }
 return <section className="document-source-panel" aria-label="Raccordo con la fonte del progetto">
 <h2>Fonte del progetto</h2>{project&&<Link href={`/percorso/${encodeURIComponent(project.projectId)}?modalita=DOCUMENT`}>Torna alle fonti del progetto</Link>}
 {original&&<><p><strong>{original.receipt.name}</strong> · {original.receipt.pageCount} pagine dichiarate. Originale riservato al docente, analisi automatica non disponibile.</p><button type="button" className="quiet-action" onClick={()=>downloadDocumentOriginal(original)}>Scarica originale</button>
 <h3>Consegne conservate</h3>{historyReady&&!rows.length&&<p>Nessuna consegna collegata.</p>}
 {rows.map(row=><article key={row.key}><strong>{row.deliveryId} · {row.deliveryRevision}</strong><p>Revisione del progetto {row.projectRevision}{row.projectRevision!==project?.revision?" (storica)":""}; revisione contenuto richiesta.</p><details><summary>Riferimenti alle pagine</summary><ul>{row.links.map(link=><li key={link.stage}>Tappa {link.stage}: pp. {link.pages.join(", ")} — {link.basis}</li>)}</ul></details><button type="button" disabled={busy||editorBusy} onClick={()=>{if(scopeCurrent()&&getCurrent()?.revision===project.revision)void onReopen(row.sourceText,scopeCurrent);}}>Riapri nel banco esistente</button></article>)}
 {sourceText?<fieldset disabled={busy||editorBusy||!historyReady}><legend>Conserva la consegna verificata con i riferimenti alla fonte</legend><p>Questi riferimenti sono riservati al docente: il pacchetto studente non viene modificato. Per modificare una relazione già archiviata, crea una nuova revisione della consegna.</p>
 {titles.map((title,i)=><fieldset key={i}><legend>Tappa {i+1} · {title}</legend><label>Pagine (numeri separati da virgola)<input value={mapping[i]?.pages??""} onChange={e=>edit(i,"pages",e.target.value)} maxLength={3000} placeholder="1, 2"/></label><label>Relazione tra fonte e rielaborazione<textarea rows={2} maxLength={1000} value={mapping[i]?.basis??""} onChange={e=>edit(i,"basis",e.target.value)}/></label></fieldset>)}
 <label className="document-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Confermo i riferimenti dichiarati per questa precisa sorgente. Non costituisce approvazione educativa o di pubblicazione.</label><button type="button" disabled={!confirmed||busy} onClick={associate}>{busy?"Conservazione…":"Conserva relazione e sorgente"}</button></fieldset>:<p>Prepara prima la consegna nel banco sottostante, poi registra i riferimenti per ogni tappa.</p>}</>}
 {error&&<p role="alert">{error}</p>}{status&&<p role="status">{status}</p>}
 </section>;
}
