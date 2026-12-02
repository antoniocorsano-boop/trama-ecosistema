# TRAMA-INFRA-ACQUISITION-01 — Blender

Decisione del 2 dicembre 2026: autorizzata una singola acquisizione infrastrutturale su GitHub Actions, distinta dalle qualificazioni applicative. Nessuna modifica a main, nessun servizio a pagamento, nessun rilascio produttivo.

## Riferimenti congelati

- Blender Agent Skills v1.3.4: EL4CTEO/blender-skills, commit 11310568838d854fceff28e261e71854c2dab76b; licenza MIT.
- Blender 5.2.3 Linux x64: https://download.blender.org/release/Blender5.2/blender-5.2.3-linux-x64.tar.xz (385331224 byte); manifesto ufficiale nella stessa directory: blender-5.2.3.sha256.
- Sorgenti Blender: https://download.blender.org/source/blender-5.2.3.tar.xz; condizioni di licenza: https://www.blender.org/about/license/.

## Procedura

Ramo infra/acquisition-blender-01, esecutore Ubuntu standard, permessi contents: read, durata massima 12 minuti, nessun codice esterno eseguito. Acquisizione vincolata al commit e alla verifica SHA-256 ufficiale. Trasferimento temporaneo tramite artefatto con conservazione di un giorno. Pubblicazione permanente rinviata alla verifica di integrità, completezza e condizioni di redistribuzione.

## Evidenze preliminari

Verifica locale della sintassi YAML, Bash e Python; sei casi di prova del verificatore del manifesto (due positivi, quattro negativi). Impronta Git del workflow: a97ff945c6908cd51672f9dae8cba64326824f36.

## Stato

HOLD fino all'acquisizione effettiva, alla verifica del pacchetto recuperato e al collaudo originale di Blender Agent Skills. Non equivale a una qualificazione di Blender o all'ammissione produttiva di TRAMA. Non rilanciare automaticamente dopo un fallimento.

## Qualificazione cumulativa autorizzata — 2 dicembre 2026

Acquisizione precedente: run 46811842621, artefatto 15570553275, 391606634 byte, SHA-256 e630126b853d188a376a5dbb44b593796b686a7c9f1fd17c5539811eb10928fe. Copia conservata nella Libreria, identificativo libfile_a376f03757048191b19fe35e9b1d01f7.

Una sola esecuzione infrastrutturale di qualificazione, con riuso dell'artefatto esistente, senza nuovo download dalla distribuzione originaria. Controlli di integrità, 191 blob Git, inventario di 79 prove, esiti individuali e risorsa GLB dimostrativa. Eventuali skip grafici non sono PASS. Nessuna pubblicazione produttiva, fusione o rilancio automatico. Il terminale locale restituisce ClientError prima dell'esecuzione; prove locali non eseguite. Verifica statica del testo della procedura mediante connettore, sintassi effettiva da accertare su GitHub.

Stato: HOLD fino alle evidenze della qualificazione e alla revisione indipendente.

## R2 — Correzione causale del controllo di integrità

R1: run 46813136802, FAIL durante la verifica di install/install.ps1 (AssertionError). Archivio acquisito integro; nessuna prova Blender eseguita. Evidenza R1 conservata in Libreria: libfile_64c94ed5c4788191b3f025886722db92.

La regola originale .gitattributes impone CRLF ai file PowerShell; git archive applica la conversione verso il formato di lavoro. Prototipo causale via connettore: 8/8 controlli superati, con blob originale dc6639c08db994034942d5d699f9a0d35e2fbcb5 e variante CRLF 525f1fcd7ff5e8609f89d4df8a4d5ef4901c15ac. La conferma sul file contenuto nell'archivio rimane obbligatoria.

R2 verifica l'impronta esatta oppure, esclusivamente per install/install.ps1 e per l'impronta originale congelata, la trasformazione reversibile CRLF/LF. Respinge contenuti alterati, terminazioni miste e altri percorsi. Produce il registro delle impronte effettive di tutti i 191 file. Controlli causali aggiunti prima dell'esecuzione di Blender; nessuna modifica al motore, all'archivio o alle prove originarie. Nessuna nuova acquisizione.

Autorizzazione utente: procedere con R2. Terminale locale ancora indisponibile (ClientError); verifiche esecutive della patch da acquisire su GitHub. Non equivale a PASS. Nessuna fusione in main o rilascio produttivo.

## R2 conclusa — R3 qualificazione grafica residua

R2: run 46813897038, SUCCESS; commit 5ac1b7f5c997c418575a95e1fde28c1a431cf746. 191/191 blob Git verificati, 6/6 impronte di acquisizione, causa CRLF confermata sul file archiviato. Blender 5.2.3 LTS avviato. Suite originale: 74 PASS, 0 FAIL, 5 SKIP. Risorsa dimostrativa GLB: round-trip 9 mesh PASS. Evidenze conservate in Libreria: libfile_f6858cad43ac8191963033fb4595fabc (artefatto 15572079496).

R3: riuso artefatto immutabile 15570553275 e controllo integrità R2 invariato; esecutore Ubuntu standard, Mesa/LLVMpipe e Xvfb (finestra virtuale). Installazione dei soli pacchetti grafici di distribuzione. Esecuzione mirata delle cinque prove originali non eseguite in R2; divieto di contabilizzare SKIP come PASS. Ogni prova ha un registro separato, limite temporale e controllo di identità e riepilogo. Non si ripetono le 74 prove R2. Nessuna modifica ai sorgenti originali o a main, nessun servizio a pagamento. L'esecuzione grafica software non certifica prestazioni GPU reali o smartphone. Il terminale locale non è disponibile; la verifica esecutiva della procedura avviene su GitHub.

Condizioni residue separate: collaudo del caricamento GLB nel visualizzatore Atlas e su smartphone reale; revisione indipendente del candidato e del fascicolo. Non dichiarare ammissione produttiva senza evidenze.
