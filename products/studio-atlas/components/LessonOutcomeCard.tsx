"use client";
import {useState,type FormEvent} from "react";
import {LESSON_OUTCOMES,saveLessonOutcome,type LessonOutcome,type LessonOutcomeStatus} from "../lib/lesson-outcome";

export function LessonOutcomeCard({id,outcome,onSaved}:{id:string;outcome:LessonOutcome|null;onSaved:(outcome:LessonOutcome)=>void}){
  const [status,setStatus]=useState<LessonOutcomeStatus|undefined>(outcome?.status);
  const [note,setNote]=useState(outcome?.note??"");
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(!status){setError("Scegli com’è andata la lezione.");return;}
    if(status==="resume"&&!note.trim()){setError("Scrivi in una frase da dove vuoi ripartire.");return;}
    try {onSaved(saveLessonOutcome(localStorage,id,{status,note}));setError("");setNotice("Esito salvato solo su questo browser.");}
    catch {setError("Non ho potuto salvare l’esito. La nota resta qui, riprova.");}
  }
  return <section className="lesson-card" id="dopo-la-lezione" aria-labelledby="outcome-title">
    <h2 id="outcome-title">Dopo la lezione</h2>
    <p>Un promemoria per la prossima ora. Non inserire nomi o dati degli studenti.</p>
    <form className="lesson-outcome-form" onSubmit={save}>
      <fieldset><legend>Com’è andata?</legend>
        <div className="lesson-buttons">{LESSON_OUTCOMES.map(s=><label key={s.id}><input type="radio" name="lesson-outcome" checked={status===s.id} onChange={()=>{setStatus(s.id);setNotice("");}}/> {s.label}</label>)}</div>
      </fieldset>
      <label htmlFor="lesson-outcome-note">{status==="resume"?"Da dove riparti?":"Nota per la prossima ora (facoltativa)"}</label>
      <textarea id="lesson-outcome-note" maxLength={240} rows={2} value={note} onChange={e=>{setNote(e.target.value);setNotice("");}}/>
      <button className="primary-action" type="submit">Salva l’esito</button>
      {notice&&<p role="status">{notice}</p>}
      {error&&<p role="alert">{error}</p>}
    </form>
  </section>;
}
