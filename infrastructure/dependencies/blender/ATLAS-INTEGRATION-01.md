# TRAMA-BLENDER-ATLAS-INTEGRATION-01 — R1

Base congelata Studio Atlas beta: 9e92a741590ad9ee38abb78abf92e8d0274a6f0e. R2: run 46813897038, 74 prove PASS, 5 SKIP; R3: run 46814727930, cinque prove residue PASS; totale cumulativo 79/79 PASS. Archivi R2 e R3 conservati nella Libreria. GLB dimostrativo R2: 9 mesh, round-trip PASS.

## Decisione sperimentale

Ramo separato dalla beta, nessuna fusione, nessuna pubblicazione. Riuso Three.js r128 e SHA-256 già usato per AWC-F. Pannello Mondo, selezione Ambiente 3-D; importazione locale del fascicolo R2 con SHA-256 congelata, rifiuto di archivi differenti, modello senza risorse esterne, caricatore GLTFLoader del motore già adottato. Nessun caricamento di dati degli studenti o mutazione del Percorso. Il materializzatore Visual Factory WebP rimane invariato; il modello è una prova separata, non un nuovo canale produttivo.

## Qualificazione

Un'unica procedura GitHub autorizzata per il candidato isolato: ripristino dai lock esistenti, typecheck, regressioni Studio, prova del componente reale in un banco browser, tre dimensioni di schermo, archivio alterato, rotazione/ripristino, chiusura, assenza di richieste di rete, misure 120 fotogrammi e prova tattile virtuale. Generazione pagina HTML autonoma usando lo stesso componente. Nessun collaudo Blender ripetuto. Il terminale locale è indisponibile: non si dichiara alcuna prova locale esecutiva.

## Condizioni aperte

1. Acquisire esito browser, distinguendo il banco componenti dal collaudo completo della beta.
2. Verificare su smartphone fisico la pagina autonoma (apertura, trascinamento, ripristino, misura e assenza di errori); non usare l'emulazione come sostituto.
3. Revisione indipendente Codex sul commit esatto dopo qualificazione. Nessuna approvazione autogenerata. Ammissione produttiva HOLD. La pagina offline è dimostrativa, non autorizzata agli studenti.

## R2 — diagnosi circoscritta del ripristino tattile

R1: run 46816187232. Typecheck PASS; regressioni 335 PASS, 1 SKIP; tre profili browser PASS; confronto esatto dopo reset tattile FAIL alla riga 67. Artefatto immutabile 15572483075, SHA-256 c9f0cc4ad1c230143b16735516142d15033096e124a05e984f51edba60356de9, conservato in Libreria libfile_81b8d0df909881918da2034e3f9bfc43.

Ipotesi da verificare: differente geometria di cattura dopo lo scorrimento automatico durante l'interazione. R2 conserva esattamente il codice applicativo e la pagina HTML già prodotta; verifica identità dell'artefatto e recupera le evidenze valide. Confronta catture non normalizzate e catture con geometria fissata, con DPR 1 e 2, controllo negativo della rotazione, stato orbitale azzerato, uguaglianza esatta delle immagini, misurazione 120 fotogrammi e chiusura del modello. Se il difetto permane, HOLD senza degradare i criteri. Non si dichiara la causa certa finché non osservata. Nessuna nuova compilazione di Blender o ripetizione delle regressioni valide. Terminale locale ClientError; verifica esecutiva via GitHub. Collaudo fisico e revisione Codex rimangono obbligatori.
