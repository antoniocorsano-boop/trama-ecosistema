# Studio Atlas Beta 1 — profilo Render/PWA riservato

Stato: **candidato di laboratorio; distribuzione HOLD**. Il profilo protegge tutti i percorsi attraverso il server Node che ospita Next. Non è TRAMA Access, non attribuisce identità, ruoli o autorità curricolare e non è un sistema di autenticazione di produzione. È destinato esclusivamente a un piccolo gruppo autorizzato per prove con dati fittizi. La credenziale condivisa non offre revoca individuale né disconnessione affidabile in tutti i browser: non adatta a dispositivi condivisi o a dati personali. Se necessario, ruotare l'invito e ritirare la beta. Revisione indipendente obbligatoria prima della pubblicazione.

## Configurazione candidata (nessuna modifica effettuata a Render)

Servizio esistente `studio-atlas-pr262-materials`, piano Free. Non modificare la produzione Atlas né creare nuovi servizi. Verificare condizioni del piano, quote residue dell'intero workspace (ore, traffico, build), limite effettivo di spesa zero, mantenimento del servizio, assenza di credenziali/provider remoti, permessi e autorizzazione alla pubblicazione. Conservare configurazione attuale e SHA del rilascio precedente per ritiro/ripristino; il ripristino di un vecchio profilo pubblico non è un ripiego riservato.

Configurazione proposta, da radice repository:

- Runtime Node.js 22; verificare disponibilità `python3` anche durante l'esecuzione.
- Build: `cd products/studio-atlas && python3 --version && npm ci --no-audit --no-fund && npm run build`
- Start: `cd products/studio-atlas && STUDIO_ATLAS_BETA_HOST=0.0.0.0 npm run start:beta`
- Variabili Render `PORT`, `RENDER=true`, `RENDER_EXTERNAL_URL` devono essere disponibili; il profilo accetta solo l'URL HTTPS canonico `*.onrender.com`. Nessun alias; nessuna anteprima automatica. TCP health check, non aprire una rotta HTTP pubblica di salute.
- Impostare `NEXT_TELEMETRY_DISABLED=1` e solo `STUDIO_ATLAS_BETA_ACCESS_SHA256` come impronta esadecimale dell'invito casuale (32 byte). Generazione e custodia dell'invito avvengono localmente, fuori da chat, repository e log; non inserire password deboli. Non usare segreti di produzione, credenziali GitHub o provider esterni. Il server non si avvia in assenza della configurazione.
- L'accesso HTTP Basic usa il nome `beta` e l'invito base64url di 43 caratteri; prova esclusivamente con TLS. Il segreto non va incluso nell'URL, nella scheda di riscontro o in evidenze. Prima di distribuire il collegamento, verificare che Render e intermediari non registrino l'header Authorization.
- Non configurare un avvio standard `npm start` nel servizio riservato: non applica il gate. Non avviare distribuzione automatica da main/PR.

## PWA: perimetro e limitazioni

Manifesto con identità stabile `/`, icone PNG 192/512/180 e maskable. Il service worker adotta il principio network-first del Control Center senza riutilizzarne la cache dei documenti: non memorizza risposte, non mette in coda scritture, non intercetta richieste API e non forza ricaricamenti. Se una navigazione applicativa non riesce per rete, restituisce solo un messaggio statico 503. Non è una beta offline completa. Il lavoro già aperto può dipendere da risorse non ancora caricate. Le API diagrammi e ZIP elaborano richieste sul server (solo origine canonica); importazione live GitHub e generazione visiva remota sono bloccate. I normali archivi applicativi restano invariati e locali; il dominio è parte dell'identità di persistenza, quindi browser/profili/origini differenti non condividono dati. Il candidato non include LF4-B7. Nessun recupero automatico o migrazione da vecchie installazioni; usare un profilo di prova pulito e non cancellare i dati dei profili già in uso.

## Qualificazione riproducibile

Con dipendenze esatte installate, eseguire `npm run test:pwa`, `npm test`, `npm run build`, `npx --no-install tsx scripts/qualify-beta-http.mjs`. La qualifica HTTP crea una credenziale casuale effimera e un server su loopback, senza esportare l'invito. I test service worker usano un ambiente simulato Node, non un browser. Le icone sono una scelta grafica provvisoria, basata sulla tavolozza esistente.

Prima di invitare i colleghi: verifica anonima negata (pagine, asset, API, alias, URL diretti), autorizzata positiva, verifica TLS, header di risposta e assenza di log sensibili, prova positiva diagrammi/ZIP, installazione reale Android/desktop e comportamento iOS, modalità standalone, riapertura, aggiornamento senza perdita dati, disconnessione e fallback, concorrenza, navigazione e accessibilità. Verificare che un cambio dell'invito blocchi le sessioni online e documentare il limite dei contenuti già aperti. Se un browser non installa a causa dell'autenticazione HTTP Basic, non allentare la protezione: correggere e riqualificare il profilo o rinviare la distribuzione. Verificare la sostenibilità effettiva del server Free; nessun costo o attivazione implicita. Il collaudo locale non autorizza la pubblicazione.
