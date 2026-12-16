"use client";
import Link from "next/link";
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {getProject} from "../lib/store";
import {readDocumentArchive,saveDocumentOriginal} from "../lib/didactic-material-archive";
import {MAX_DOCUMENT_BYTES,MAX_DOCUMENT_PAGES,type DocumentOriginal,type DocumentProject} from "../lib/didactic-document";
import "./document-source.css";

export function downloadDocumentOriginal(original:DocumentOriginal){
 // Download only. No inline PDF renderer, no upload, no automatic extraction.
 const url=URL.createObjectURL(original.blob);const anchor=document.createElement("a");
 anchor.href=url;anchor.download=original.receipt.name;document.body.appendChild(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function DocumentSourcePanel({project}:{project:DocumentProject}){
 const [rows,setRows]=useState<DocumentOriginal[]>([]),[ready,setReady]=useState(false);
 const [file,setFile]=useState<File|null>(null),[pageCount,setPageCount]=useState(""),[confirmed,setConfirmed]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[status,setStatus]=useState("");
 const input=useRef<HTMLInputElement>(null),lock=useRef(false),mounted=useRef(false);
 useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{let active=true;setReady(false);setError("");
 readDocumentArchive(project.projectId).then(items=>{if(active){setRows(items);setReady(true);}}).catch(()=>{if(active)setError("Archivio non leggibile. Nessun originale verrà sovrascritto.");});
 return()=>{active=false;};},[project.projectId]);
 async function acquire(){
  if(lock.current||!file||!confirmed||!ready)return;
  lock.current=true;setBusy(true);setError("");setStatus("");
  try{
   const item=await saveDocumentOriginal({project,getCurrent:()=>mounted.current?getProject(project.projectId):null,blob:file,name:file.name,pageCount:Number(pageCount)});
   if(!mounted.current)return;
   setRows(old=>[...old.filter(r=>r.key!==item.key),item]);setFile(null);setPageCount("");setConfirmed(false);if(input.current)input.current.value="";
   setStatus("Originale conservato in questo dispositivo. Analisi e revisione non effettuate.");
  }catch(e){if(mounted.current)setError(`Acquisizione non completata (${e instanceof Error?e.message:"ARCHIVE_ERROR"}). I documenti precedenti restano conservati.`);}
  finally{lock.current=false;if(mounted.current)setBusy(false);}
 }
 return <section className="document-source-panel" aria-label="Fonti documentali del progetto">
  <h2>Fonti del progetto</h2><p>Conserva una copia originale del PDF in questo dispositivo. Il numero di pagine è dichiarato dal docente; il controllo di firma e impronta non equivale a verifica del PDF o dei suoi contenuti. Analisi automatica non disponibile.</p>
  <fieldset disabled={busy||!ready}><legend>Acquisisci un originale</legend>
  <label>File PDF (massimo {MAX_DOCUMENT_BYTES/(1024*1024)} MiB)<input ref={input} type="file" accept="application/pdf,.pdf" onChange={e=>{setFile(e.target.files?.[0]??null);setConfirmed(false);}}/></label>
  <label>Numero di pagine dichiarato<input type="number" min={1} max={MAX_DOCUMENT_PAGES} step={1} value={pageCount} onChange={e=>{setPageCount(e.target.value);setConfirmed(false);}}/></label>
  <label className="document-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Ho verificato la provenienza del file e che non contenga dati personali degli studenti. La revisione dei contenuti resta da fare.</label>
  <button type="button" className="primary-action" disabled={!file||!pageCount||!confirmed||busy} onClick={acquire}>{busy?"Acquisizione…":"Conserva originale"}</button></fieldset>
  {status&&<p role="status">{status}</p>}{error&&<p role="alert">{error}</p>}
  {ready&&!rows.length&&<p>Nessun documento conservato per questo progetto.</p>}
  {rows.map(item=><article key={item.key}><strong>{item.receipt.name}</strong><p>{item.receipt.pageCount} pagine dichiarate · {(item.receipt.bytes/1024/1024).toFixed(2)} MiB</p><small>SHA-256: {item.receipt.sha256}</small><div className="document-actions"><button type="button" className="quiet-action" disabled={busy} onClick={()=>downloadDocumentOriginal(item)}>Scarica originale</button><Link className="secondary-action" href={`/attivita/consegna?progetto=${encodeURIComponent(project.projectId)}&documento=${item.receipt.sha256}`}>Apri composizione disciplinare</Link></div></article>)}
 </section>;
}
