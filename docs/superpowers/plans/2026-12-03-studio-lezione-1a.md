# Studio Atlas: lezione dallo Studio alla LIM

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:executing-plans.

**Goal:** rendere verificabile la sequenza didattica 1ª A nell'app.
**Architecture:** riusare PathwayProject, DidacticDraft, validazione e revisioni; un'entrata breve e due proiezioni locali in Studio. Atlas runtime/review mantiene i suoi gate.
**Tech stack:** Next.js, React, TypeScript, node:test.
**Spec:** docs/superpowers/specs/2026-12-03-studio-lezione-1a.md

## Constraints
Nessun nuovo schema, backend, provider, costo, modifica remota o autorizzazione. Solo una fonte candidata esplicitamente registrata per la matita; nessuna generazione senza fonte. Istruzioni LIM esplicitamente proiettate, nessuna nota o metadato interno; nessun esito prima del comando.

## Review focus
Fonte ignota, discordanza di annualità, bozza obsoleta/illeggibile, navigazione interrotta, risposte anticipate, editor e controllo Atlas ancora disponibili.

## Tasks
- [x] Scrivere test rossi per il nuovo candidato 25 min, mismatch, proiezione pulita e rifiuto di revisioni obsolete.
- [x] Inserire il candidato e funzione di proiezione esplicita, mantenere il compositore e lo storage.
- [x] Esporre azioni Home, form breve e sottoviste su /percorso; riusare DidacticDraftPanel e editor avanzato.
- [x] Eseguire suite, TypeScript, build e prova nel browser sulla vera app. Conservare patch, evidenze e schermate.
