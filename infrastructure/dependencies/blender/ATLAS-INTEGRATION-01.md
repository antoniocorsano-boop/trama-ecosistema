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

## R3 — ripristino grafico verificabile

R2, run 46816854834: FAIL. Identità geometrica della cattura confermata, stato orbitale zero, ma immagine ripristinata identica a quella ruotata. 9 mesh, 108 triangoli, 9 draw call, zero errori JS e richieste di rete. Evidenza R2 conservata: libfile_bd5d26b488ac81918c82efb8b5139fa7, SHA-256 ea95ad0141521fba959e4a618be874360234b3925f28e6503666757bb9acd40d. L'ipotesi della sola posizione di cattura non è sufficiente; causa interna specifica non ancora dimostrata.

R3 modifica esclusivamente il driver GLB sperimentale: presentazione del rendering in requestAnimationFrame, aggiornamento esplicito matrici e buffer di disegno persistente per garantire acquisizioni verificabili. Quest'ultimo comporta un possibile costo prestazionale da misurare sul dispositivo fisico; non viene applicato agli altri visualizzatori Atlas. Il rendering rimane su richiesta, tranne il benchmark esplicito. La prova verifica sequenza del rendering, matrice vista/proiezione, pixel effettivi non uniformi, divergenza dopo rotazione e uguaglianza esatta dopo ripristino, sia nel framebuffer sia nelle catture. Profili 320/390/844 e touch autonomo con DPR 1/2, rigetto archivio alterato, benchmark, rilascio risorse, zero rete e zero errori. R2 costituisce l'evidenza negativa del difetto; R3 non presume PASS e conserva evidenze anche in caso di fallimento. Typecheck ripetuto e regressioni grafiche mirate, senza ripetere le 335 regressioni generali. Nessun nuovo motore, servizio a pagamento o modifica alla beta/main. Terminale locale ClientError; esecuzione su GitHub. Revisione indipendente e collaudo fisico ancora obbligatori.

## R4 — chiusura mirata del percorso tattile

R3, run 46818528261: tre profili integrati 320/390/844 px PASS su ripristino esatto matrici, framebuffer e screenshot, 120 fotogrammi e chiusura. Timeout del primo profilo autonomo, dopo il comando di ripristino tattile, riga 82. Il secondo profilo autonomo non è stato eseguito. Artefatto R3 15574158759, SHA-256 4c73ffaa67453cc4e318d05bb2056e21058c66a140ad3086dbbc8dc8f2f0daeb, Libreria libfile_eaadf1bd9bb08191830c0b8a932d2265. Il motore R3 non viene modificato in R4: non vi è evidenza sufficiente di un ulteriore difetto del driver.

R4 riutilizza esattamente l'HTML R3, verificando SHA-256 dell'archivio e dell'HTML e i tre profili già superati. Esegue esclusivamente i due profili autonomi DPR 1/2. Registra gli eventi pointer/touch/click effettivi, centra il pulsante prima dell'interazione, accerta hit-test e usa un tap CDP nativo, con verifica di pointerdown touch e click trusted, senza fallback a click sintetico. Mantiene il criterio triplice esatto e i controlli negativi, i 120 fotogrammi, la chiusura e l'assenza di rete/errori. Se supera, evidenza di un percorso tattile funzionante sotto il nuovo protocollo; non si attribuisce retroattivamente una causa certa al timeout R3 senza riproduzione causale. Se fallisce, conservare traccia e non rilanciare automaticamente. Terminale locale verificato nuovamente: ClientError prima dell'esecuzione. Nessuna modifica alla beta/main, nessuna ricompilazione, nessuna ripetizione delle prove valide. Collaudo fisico e revisione indipendente ancora aperti.

## R5 — diagnosi causale, motore congelato

R4 run 46819200080: timeout dopo l'invio del comando di ripristino, riga 104, prima della verifica della traccia eventi; hit-test superato. Artefatto diagnostico 15574601317, SHA-256 acf52e598e66c91b6f7ef07c086268ab1eea6aa73cd8eef07b362eb3b26b09ba, Libreria libfile_31b9ff9ce01c8191bb189f1c2819da94. R5 recupera e stampa le tracce effettive R4 dall'archivio verificato, senza presumere il risultato. Terminale locale ClientError accertato prima dell'esecuzione.

Mandato utente approvato: diagnosi isolata in unica esecuzione. R5 mantiene identico l'HTML R3, verifica SHA-256, preserva i tre profili integrati PASS e non ricompila il prodotto. Matrice di otto casi: DPR 1/2, controllo DOM nativo con cattura del puntatore, controllo applicativo senza trascinamento, trascinamento e tap dalla stessa sessione CDP, trascinamento e tap Playwright. Ogni caso in contesto fresco, traccia eventi trusted e fasi indipendenti, distingue ricezione, attivazione, aggiornamento orbitale, matrice e pixel. Il clic mouse eventuale è soltanto controllo diagnostico e non qualifica il touch. Si conservano anche i casi falliti e si completano le prove indipendenti. SUCCESS del workflow attesta l'esecuzione della diagnosi, non l'ammissione: DIAGNOSTIC_COMPLETE non equivale a PASS. Nessuna modifica applicativa, beta, main, nessun servizio a pagamento. Revisione indipendente e collaudo fisico non eseguiti. HOLD finché la causa non è accertata e il percorso tattile non è qualificato.
