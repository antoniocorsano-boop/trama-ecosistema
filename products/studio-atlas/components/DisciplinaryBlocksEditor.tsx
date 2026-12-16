"use client";
import {useState} from "react";
import {BLOCK_KINDS,MAX_BLOCKS,blockLabel,insertBlock,setPart,updateBlock,removeBlock,moveBlock,canRemoveLastCategory,removeLastCategory,type Block,type BlockKind} from "../lib/disciplinary-blocks";

type EditorProps={blocks:Block[];onChange:(blocks:Block[])=>void};
const asText=(v:unknown)=>typeof v==="string"?v:"";
const asNumber=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)?v:"";
function TextField({label,value,limit,multiline,onChange}:{label:string;value:unknown;limit:number;multiline?:boolean;onChange:(value:string)=>void}){
 return <label>{label}{multiline?<textarea required maxLength={limit} value={asText(value)} onChange={e=>onChange(e.target.value)}/>:<input required maxLength={limit} value={asText(value)} onChange={e=>onChange(e.target.value)}/>}</label>;
}
function NumberField({label,value,min,max,onChange}:{label:string;value:unknown;min:number;max:number;onChange:(value:number|null)=>void}){
 return <label>{label}<input type="number" required min={min} max={max} step={1} value={asNumber(value)} onChange={e=>onChange(e.target.value===""?null:e.target.valueAsNumber)}/></label>;
}
function BlockFields({block,onChange}:{block:Block;onChange:(value:Block)=>void}){
 const put=(i:number,v:unknown)=>onChange(setPart(block,i,v));
 const txt=(i:number,label:string,limit:number,multiline=false)=><TextField label={label} value={block[i]} limit={limit} multiline={multiline} onChange={v=>put(i,v)}/>;
 const num=(i:number,label:string,min:number,max:number)=><NumberField label={label} value={block[i]} min={min} max={max} onChange={v=>put(i,v)}/>;
 const changeItem=(i:number,index:number,value:unknown)=>put(i,(block[i] as unknown[]).map((old,j)=>j===index?value:old));
 const addRow=(i:number,row:unknown)=>put(i,[...(block[i] as unknown[]),row]);
 const removeLast=(i:number)=>put(i,(block[i] as unknown[]).slice(0,-1));
 switch(block[0]){
  case "Paragrafo":return txt(1,"Approfondimento",6000,true);
  case "Sintesi":case "Riscontro":return txt(1,"Testo",2000,true);
  case "Glossario":return <>{txt(1,"Termine",120)}{txt(2,"Definizione",2000,true)}</>;
  case "Catena":return <>{block.slice(1).map((v,i)=><TextField key={i} label={`Fase ${i+1}`} value={v} limit={160} onChange={text=>put(i+1,text)}/>)}<div className="disciplinary-block-actions"><button type="button" disabled={block.length>=11} onClick={()=>onChange([...block,""])}>Aggiungi fase</button><button type="button" disabled={block.length<=3} onClick={()=>onChange(block.slice(0,-1))}>Rimuovi ultima fase</button></div></>;
  case "Confronto":{
   const rows=block[1] as unknown[][];
   return <>{rows.map((r,i)=><fieldset key={i}><legend>Voce {i+1}</legend><TextField label="Titolo della voce" value={r[0]} limit={160} onChange={v=>changeItem(1,i,[v,r[1]])}/><TextField label="Descrizione" value={r[1]} limit={2000} multiline onChange={v=>changeItem(1,i,[r[0],v])}/></fieldset>)}<div className="disciplinary-block-actions"><button type="button" disabled={rows.length>=8} onClick={()=>addRow(1,["",""])}>Aggiungi voce</button><button type="button" disabled={rows.length<=2} onClick={()=>removeLast(1)}>Rimuovi ultima voce</button></div></>;
  }
  case "Classificazione":{
   const options=block[2] as string[],rows=block[3] as unknown[][];
   return <>{txt(1,"Consegna di classificazione",160)}<fieldset><legend>Categorie</legend>{options.map((v,i)=><TextField key={i} label={`Categoria ${i+1}`} value={v} limit={120} onChange={text=>changeItem(2,i,text)}/>)}<div className="disciplinary-block-actions"><button type="button" disabled={options.length>=8} onClick={()=>addRow(2,"")}>Aggiungi categoria</button><button type="button" disabled={!canRemoveLastCategory(block)} onClick={()=>onChange(removeLastCategory(block))}>Rimuovi ultima categoria</button></div><p>Una categoria utilizzata come risposta non può essere rimossa.</p></fieldset>{rows.map((r,i)=><fieldset key={i}><legend>Elemento {i+1}</legend><TextField label="Elemento da classificare" value={r[0]} limit={300} onChange={v=>changeItem(3,i,[v,r[1]])}/><label>Categoria corretta<select aria-label="Categoria corretta" required value={asNumber(r[1])} onChange={e=>changeItem(3,i,[r[0],e.target.value===""?null:Number(e.target.value)])}><option value="">Seleziona una categoria</option>{options.map((v,j)=><option key={j} value={j}>{v.trim()||`Categoria ${j+1}`}</option>)}</select></label></fieldset>)}<div className="disciplinary-block-actions"><button type="button" disabled={rows.length>=12} onClick={()=>addRow(3,["",null])}>Aggiungi elemento</button><button type="button" disabled={rows.length<=1} onClick={()=>removeLast(3)}>Rimuovi ultimo elemento</button></div></>;
  }
  case "BilancioMateria":return <>{txt(1,"Titolo del bilancio",160)}<p>Modello ipotetico: la massa in ingresso viene ripartita fra due destinazioni. Le percentuali devono rispettare l’intervallo e il passo.</p>{num(2,"Massa in ingresso (kg)",1,10000)}{txt(3,"Prima destinazione",80)}{txt(4,"Seconda destinazione",80)}{num(5,"Percentuale minima",0,100)}{num(6,"Percentuale massima",0,100)}{num(7,"Percentuale iniziale",0,100)}{num(8,"Passo percentuale",1,100)}</>;
  case "Esperimento":return <>{txt(1,"Titolo della simulazione",160)}{num(2,"Potenza elettrica (W)",1,100000)}{num(3,"Durata massima (ore)",1,100)}{num(4,"Durata iniziale (ore)",0,100)}<p>Il lettore calcola l’energia in Wh come potenza × ore di utilizzo. Il risultato è un modello, non una misura sperimentale.</p></>;
  case "SchedaLavoro":{
   const rows=block[3] as unknown[][];
   return <>{txt(1,"Titolo della scheda",160)}{txt(2,"Intestazione",200)}{rows.map((r,i)=><fieldset key={i}><legend>Quesito {i+1}</legend><TextField label="Titolo del quesito" value={r[0]} limit={160} onChange={v=>changeItem(3,i,[v,r[1],r[2]])}/><TextField label="Consegna" value={r[1]} limit={2000} multiline onChange={v=>changeItem(3,i,[r[0],v,r[2]])}/><NumberField label="Righe per la risposta" value={r[2]} min={1} max={5} onChange={v=>changeItem(3,i,[r[0],r[1],v])}/></fieldset>)}<div className="disciplinary-block-actions"><button type="button" disabled={rows.length>=12} onClick={()=>addRow(3,["","",2])}>Aggiungi quesito</button><button type="button" disabled={rows.length<=1} onClick={()=>removeLast(3)}>Rimuovi ultimo quesito</button></div></>;
  }
  default:return <p role="alert">Blocco non riconosciuto: rimuovilo prima di preparare la consegna.</p>;
 }
}
export function DisciplinaryBlocksEditor({blocks,onChange}:EditorProps){
 const [kind,setKind]=useState<BlockKind>("Paragrafo");
 return <fieldset className="disciplinary-blocks"><legend>Blocchi didattici della tappa</legend><p>{blocks.length}/{MAX_BLOCKS} blocchi. Scegli una funzione, completa i campi e ordina la sequenza.</p>
 {blocks.map((block,i)=><fieldset key={`${i}:${String(block[0])}`} className="disciplinary-block"><legend>{i+1}. {blockLabel(block[0])}</legend><BlockFields block={block} onChange={value=>onChange(updateBlock(blocks,i,value))}/><div className="disciplinary-block-actions"><button type="button" disabled={i===0} aria-label={`Sposta prima il blocco ${i+1}`} onClick={()=>onChange(moveBlock(blocks,i,-1))}>Sposta prima</button><button type="button" disabled={i===blocks.length-1} aria-label={`Sposta dopo il blocco ${i+1}`} onClick={()=>onChange(moveBlock(blocks,i,1))}>Sposta dopo</button><button type="button" aria-label={`Rimuovi blocco ${i+1}: ${blockLabel(block[0])}`} onClick={()=>onChange(removeBlock(blocks,i))}>Rimuovi blocco</button></div></fieldset>)}
 <label>Tipo di blocco<select aria-label="Tipo di blocco" value={kind} onChange={e=>setKind(e.target.value as BlockKind)}>{BLOCK_KINDS.map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></label><button type="button" disabled={blocks.length>=MAX_BLOCKS} onClick={()=>onChange(insertBlock(blocks,kind))}>Aggiungi blocco</button></fieldset>;
}
