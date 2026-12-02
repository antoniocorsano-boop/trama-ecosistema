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
