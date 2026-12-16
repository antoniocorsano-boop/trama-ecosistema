"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  listActivityDrafts,
  saveActivityDraft,
  type ActivityDraft,
} from "../../lib/activity-drafts";
import { GALLERY_VERIFIED } from "../../lib/activity-gallery";
import { DISPLAY_MAX_PIXELS } from "../../lib/activity-media-limits";
import { previewFile, verifiedPreviewHtml } from "../../lib/activity-preview";
import { activityQualityProgress, type QualityEvidence } from "../../lib/content-quality-progress";
import { resolveActivityTechnicalEvidence } from "../../lib/content-quality-evidence";

const FIRST_PACKAGE = "https://github.com/antoniocorsano-boop/" + ["Curri", "culum-Atlas"].join("") + "/pull/84";

export default function AttivitaPage() {
  const [url, setUrl] = useState(FIRST_PACKAGE);
  const [activities, setActivities] = useState<ActivityDraft[]>([]);
  const [selectedKey, setSelectedKey] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [zipFile, setZipFile] = useState<File | null>(null);
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState("");
  const [preview, setPreview] = useState<"CLOSED" | "EXPERIENCE" | "GUIDE">("CLOSED");

  useEffect(() => {
    listActivityDrafts().then(setActivities).catch((error) => {
      setProblem(error instanceof Error ? error.message : "Archivio locale non disponibile");
    });
  }, []);

  const current = useMemo(() =>
    activities.find((item) => item.key === selectedKey) ?? activities[0] ?? null,
    [activities, selectedKey]
  );
  const [technicalEvidence,setTechnicalEvidence]=useState<{draft:ActivityDraft;items:QualityEvidence[]}|null>(null);
  useEffect(()=>{
    setTechnicalEvidence(null);
    if(!current)return;
    let cancelled=false;
    resolveActivityTechnicalEvidence(current).then(items=>{
      if(!cancelled)setTechnicalEvidence({draft:current,items});
    }).catch(()=>{});
    return ()=>{cancelled=true;};
  },[current]);
  const quality = current ? activityQualityProgress(current,technicalEvidence?.draft===current?technicalEvidence.items:[]) : null;
  const imageAssets = current?.manifest.assets.filter((item) => item.type === "IMAGE") ?? [];
  const [galleryLimit,setGalleryLimit]=useState(8);
  useEffect(()=>setGalleryLimit(8),[current?.key]);
  const galleryReady=current?.galleryValidation===GALLERY_VERIFIED;
  const visibleImages=galleryReady?imageAssets.slice(0,galleryLimit):[];
  const findFile = (path: string) => current?.files.find((item) => item.path === path);
  const html = current && previewFile(current,"EXPERIENCE");
  const guide = current && previewFile(current,"GUIDE");
  const [verifiedPreview,setVerifiedPreview]=useState<{draft:ActivityDraft;kind:"EXPERIENCE"|"GUIDE";html:string}|null>(null);
  useEffect(()=>{
    setVerifiedPreview(null);
    if(!current || preview==="CLOSED") return;
    let cancelled=false;
    verifiedPreviewHtml(current,preview).then(html=>{
      if(!cancelled) setVerifiedPreview({draft:current,kind:preview,html});
    }).catch(error=>{
      if(!cancelled) {setProblem(error instanceof Error?error.message:"Anteprima non disponibile");setPreview("CLOSED");}
    });
    return ()=>{cancelled=true;};
  },[current,preview]);
  const previewHtml=verifiedPreview && verifiedPreview.draft===current && verifiedPreview.kind===preview?verifiedPreview.html:"";

  async function importActivity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProblem("");
    setNotice("");
    setLoading(true);
    setPreview("CLOSED");
    try {
      const response = await fetch("/api/attivita/importa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim() }),
      });
      const result = await response.json() as { draft?: ActivityDraft; verified?: number; error?: string };
      if (!response.ok || !result.draft) throw new Error(result.error ?? "Importazione non riuscita");
      const outcome = await saveActivityDraft(result.draft);
      const updated = await listActivityDrafts();
      setActivities(updated);
      setSelectedKey(result.draft.key);
      setNotice(outcome === "EXISTS"
        ? "Attività già presente: nessuna modifica agli originali."
        : "Attività importata come bozza: " + result.verified + " risorse verificate e conservate.");
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Non è stato possibile importare l'attività");
    } finally {
      setLoading(false);
    }
  }

  async function importZip(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!zipFile || loading) return;
    setProblem(""); setNotice(""); setLoading(true); setPreview("CLOSED");
    try {
      if(zipFile.size>17*1024*1024) throw new Error("Pacchetto troppo grande");
      const response=await fetch("/api/attivita/importa/zip",{
        method:"POST",headers:{"Content-Type":"application/zip"},body:zipFile,
      });
      const result=await response.json() as {draft?:ActivityDraft;verified?:number;error?:string};
      if(!response.ok || !result.draft) throw new Error(result.error??"Importazione non riuscita");
      const outcome=await saveActivityDraft(result.draft);
      setActivities(await listActivityDrafts());
      setSelectedKey(result.draft.key);
      setNotice(outcome==="EXISTS"?"Attività già presente: nessuna modifica agli originali.":"Attività importata come bozza: "+result.verified+" risorse verificate e conservate.");
    } catch(error) {
      setProblem(error instanceof Error?error.message:"Importazione non riuscita");
    } finally { setLoading(false); }
  }

  return (
    <main className="studio-shell activity-shell">
      <nav className="back-nav"><Link href="/">← Studio Atlas</Link></nav>
      <header className="studio-header">
        <div>
          <p className="eyebrow">Biblioteca di Studio Atlas</p>
          <h1>Attività da utilizzare e sviluppare.</h1>
          <Link href="/attivita/consegna">Prepara una consegna editoriale di laboratorio</Link>
        </div>
      </header>

      <section className="activity-import" aria-labelledby="import-title">
        <h2 id="import-title">Importa attività</h2>
        <p>Carica un pacchetto ZIP creato con EduTwin Studio. Le risorse vengono verificate dal servizio Studio Atlas e conservate come bozza locale, senza pubblicazione o assegnazione a una classe. Non includere dati degli studenti.</p>
        <form onSubmit={importZip} className="activity-form">
          <label htmlFor="activity-zip">Pacchetto di attività (.zip)</label>
          <div className="activity-form-row">
            <input id="activity-zip" type="file" accept=".zip,application/zip" disabled={loading}
              onChange={event=>setZipFile(event.target.files?.[0]??null)} />
            <button type="submit" className="primary-action" disabled={loading||!zipFile}>
              {loading?"Verifica in corso…":"Carica pacchetto"}
            </button>
          </div>
        </form>
        <p>Oppure acquisisci da una revisione di Curricolo Atlas.</p>
        <form onSubmit={importActivity} className="activity-form">
          <label htmlFor="activity-url">Collegamento alla revisione che contiene il materiale</label>
          <div className="activity-form-row">
            <input
              id="activity-url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              type="url"
              required
              spellCheck={false}
              placeholder="https://github.com/.../pull/..."
              disabled={loading}
            />
            <button type="submit" className="primary-action" disabled={loading}>
              {loading ? "Verifica in corso…" : "Importa"}
            </button>
          </div>
        </form>
        {problem && <p className="activity-message error" role="alert">{problem}</p>}
        {notice && <p className="activity-message" role="status">{notice}</p>}
      </section>

      <section className="activity-library" aria-label="Attività importate">
        <div className="section-heading">
          <h2>Le tue attività</h2>
          <span>{activities.length}</span>
        </div>
        {activities.length === 0 ? (
          <p className="activity-empty">Non ci sono ancora attività importate su questo dispositivo.</p>
        ) : (
          <div className="activity-list">
            {activities.map((activity) => (
              <button
                type="button"
                key={activity.key}
                className={"activity-list-item" + (current?.key === activity.key ? " active" : "")}
                onClick={() => { setSelectedKey(activity.key); setPreview("CLOSED"); setNotice(""); }}
                aria-pressed={current?.key === activity.key}
              >
                <strong>{activity.manifest.title}</strong>
                <small>Bozza · versione {activity.version} · {activity.files.length} risorse</small>
              </button>
            ))}
          </div>
        )}
      </section>

      {current && (
        <section className="activity-details" aria-labelledby="activity-title">
          <p className="eyebrow">Materiale acquisito · revisione docente necessaria</p>
          <h2 id="activity-title">{current.manifest.title}</h2>
          <p className="activity-meta">
            {current.manifest.learning?.suggestedDurationMinutes
              ? current.manifest.learning.suggestedDurationMinutes + " minuti · " : ""}
            {current.files.length} file originali verificati · versione {current.version}
          </p>

          {imageAssets.length>0 && !galleryReady && <p>Illustrazioni conservate. La verifica delle dimensioni non è riuscita: la galleria resta disattivata per proteggere il dispositivo.</p>}
          {imageAssets.length > 0 && galleryReady && (
            <div className="activity-gallery" aria-label="Illustrazioni conservate">
              {visibleImages.map((asset) => {
                const file = findFile(asset.path);
                return file && file.format==="image/webp" && typeof file.pixelWidth==="number" && typeof file.pixelHeight==="number" && file.pixelWidth>0 && file.pixelHeight>0 && file.pixelWidth*file.pixelHeight<=DISPLAY_MAX_PIXELS ? (
                  <figure key={asset.id}>
                    {/* The image is an integrity-checked, locally stored data URI. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img loading="lazy" decoding="async" src={"data:" + file.format + ";base64," + file.base64} alt={"Illustrazione " + asset.id + "; descrizione da verificare"} />
                    <figcaption>{asset.id}</figcaption>
                  </figure>
                ) : null;
              })}
              {galleryLimit<imageAssets.length && <button type="button" onClick={()=>setGalleryLimit(n=>n+8)}>Mostra altre illustrazioni</button>}
            </div>
          )}

          {Array.isArray(current.manifest.learning?.objectives) && (
            <div className="activity-teaching">
              <h3>Proposta didattica</h3>
              <ul>{current.manifest.learning.objectives.filter((objective)=>typeof objective==="string").map((objective) =>
                <li key={objective}>{objective}</li>)}
              </ul>
            </div>
          )}

          {quality && <section className="activity-review-line" aria-labelledby="quality-title">
            <h3 id="quality-title">Percorso di qualità</h3>
            <p><strong>{quality.next ? "Prossima verifica: "+quality.next.label : "Verifiche documentate"}</strong></p>
            {quality.next && <p>{quality.next.action}</p>}
            {!quality.planBound && <p>Il piano editoriale non è ancora associato a questa versione. Le verifiche restano aperte.</p>}
            <ol>{quality.steps.map(step=><li key={step.title}>
              <details>
                <summary>{step.title} · {step.decision==="PASS"?"Verificato":step.decision==="REWORK"?"Da correggere":"Da verificare"}</summary>
                <ul>{step.items.map(item=><li key={item.id}>{item.label} — {item.decision==="PASS"?"Verificato":item.decision==="REWORK"?"Da correggere":"Da verificare"}</li>)}</ul>
                {step.title==="Produci" && quality.voicePreparation && <p>{quality.voicePreparation.status} {quality.voicePreparation.next}</p>}
              </details>
            </li>)}</ol>
            <p>Riepilogo in sola consultazione. Nessuna autorizzazione di pubblicazione è stata concessa.</p>
          </section>}

          {!html && <p>Anteprima in attesa di verifica del codice. Le risorse restano conservate; nessun HTML non verificato viene eseguito.</p>}
          <div className="activity-controls">
            {html && <button type="button" className="secondary-action"
              onClick={() => setPreview(preview === "EXPERIENCE" ? "CLOSED" : "EXPERIENCE")}>
              {preview === "EXPERIENCE" ? "Chiudi prova" : "Prova l'attività in ambiente isolato"}
            </button>}
            {guide && <button type="button" className="secondary-action"
              onClick={() => setPreview(preview === "GUIDE" ? "CLOSED" : "GUIDE")}>
              {preview === "GUIDE" ? "Chiudi guida" : "Leggi guida docente"}
            </button>}
          </div>
          {preview !== "CLOSED" && previewHtml && (
            <div className="activity-preview">
              <p>{preview === "EXPERIENCE"
                ? "Anteprima isolata per il docente. Non equivale ad autorizzazione per gli studenti."
                : "Guida docente originale, in consultazione protetta."}</p>
              <iframe
                key={current.key + preview}
                title={preview === "EXPERIENCE" ? "Prova riservata dell'attività" : "Guida docente"}
                sandbox={preview === "EXPERIENCE" ? "allow-scripts allow-forms" : ""}
                referrerPolicy="no-referrer"
                srcDoc={previewHtml}
              />
            </div>
          )}

          <details className="activity-resource-details">
            <summary>Verifica le risorse conservate ({current.files.length})</summary>
            <ul>{current.files.map((file) =>
              <li key={file.path}>{file.path} · SHA-256 {file.sha256.slice(0, 12)}…</li>
            )}</ul>
          </details>
          <p className="activity-source">
            {current.source.kind==="LOCAL_ZIP"
              ? <>Fonte: pacchetto ZIP importato · SHA-256 {current.source.archiveDigest.slice(0,12)}….</>
              : <>Fonte: <a href={"https://github.com/" + current.source.repository + "/pull/" + current.source.pullRequest}
                target="_blank" rel="noopener noreferrer">revisione GitHub #{current.source.pullRequest}</a>.</>}
            Archivio locale del dispositivo; nessuna sincronizzazione o collegamento automatico alle UDA.
          </p>
        </section>
      )}
    </main>
  );
}
