"use client";

import {useEffect, useState} from "react";

type InstallPrompt = Event & {prompt(): Promise<void>; userChoice: Promise<{outcome: "accepted" | "dismissed"}>};

export function StudioPwa() {
  const [prompt, setPrompt] = useState<InstallPrompt>();
  const [installed, setInstalled] = useState(false);
  const [online, setOnline] = useState(true);
  const [worker, setWorker] = useState<"pending" | "ready" | "unavailable">("pending");
  const [waiting, setWaiting] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let mounted = true;
    let registration: ServiceWorkerRegistration | undefined;
    let observed: ServiceWorker | null = null;
    const mode = window.matchMedia("(display-mode: standalone)");
    const sync = () => {setOnline(navigator.onLine); setInstalled(mode.matches || (navigator as Navigator & {standalone?: boolean}).standalone === true);};
    const onPrompt = (event: Event) => {event.preventDefault(); setPrompt(event as InstallPrompt);};
    const onInstalled = () => {setPrompt(undefined); setInstalled(true); setMessage("");};
    const onState = () => {if (mounted && registration) setWaiting(Boolean(registration.waiting && navigator.serviceWorker.controller));};
    const onUpdate = () => {observed?.removeEventListener("statechange", onState); observed = registration?.installing ?? null; observed?.addEventListener("statechange", onState); onState();};
    sync();
    mode.addEventListener("change", sync);
    window.addEventListener("online", sync); window.addEventListener("offline", sync);
    window.addEventListener("beforeinstallprompt", onPrompt); window.addEventListener("appinstalled", onInstalled);
    if (window.isSecureContext && "serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/studio-sw.js", {scope: "/", updateViaCache: "none"}).then(reg => {
        if (!mounted) return;
        registration = reg; setWorker("ready"); reg.addEventListener("updatefound", onUpdate); onUpdate();
      }).catch(() => {if (mounted) setWorker("unavailable");});
    } else setWorker("unavailable");
    return () => {
      mounted = false; registration?.removeEventListener("updatefound", onUpdate); observed?.removeEventListener("statechange", onState);
      mode.removeEventListener("change", sync); window.removeEventListener("online", sync); window.removeEventListener("offline", sync);
      window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  async function install() {
    if (!prompt) return;
    const current = prompt; setPrompt(undefined);
    try { await current.prompt(); const choice = await current.userChoice; setMessage(choice.outcome === "accepted" ? "Installazione richiesta al browser." : "Puoi installare Studio Atlas dal menu del browser."); }
    catch {setMessage("Apri il menu del browser per installare Studio Atlas.");}
  }
  return <section className="studio-pwa" aria-label="Installazione e connessione">
    <div><strong>Studio Atlas · Beta 1</strong><p role="status">{!online ? "Connessione assente: non ricaricare il lavoro aperto. Le funzioni server non sono disponibili." : installed ? "Applicazione aperta in modalità installata." : "Installabile dal browser. I generatori server richiedono connessione."}</p>
    <p>Sperimentazione con materiali fittizi: non inserire dati personali. Importazione GitHub e generazione visiva remota non sono abilitate nel profilo riservato. L’archivio locale è legato al browser e all’indirizzo del sito.</p>
    {worker === "unavailable" && <p>Gestione PWA non disponibile in questo ambiente.</p>}
    {waiting && <p>Aggiornamento pronto: salva il lavoro, chiudi tutte le finestre di Studio Atlas e riaprilo. Nessun aggiornamento forzato.</p>}
    {message && <p role="status">{message}</p>}</div>
    {!installed && (prompt ? <button type="button" className="secondary-action" onClick={install}>Installa Studio Atlas</button> : <details><summary>Come installare</summary><p>Android e computer: menu del browser, Installa app (se disponibile). iPhone e iPad: in Safari, Condividi → Aggiungi alla schermata Home.</p></details>)}
  </section>;
}
