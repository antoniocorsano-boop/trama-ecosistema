import type {ContentPack} from "./didactic-draft";
import {SUPPORT_CHOICES} from "./didactic-content-variants";

export const OLIVE_TOPIC="Dall’oliveto alla bottiglia";
export const OLIVE_SOURCE_ID="pack-olive-ufita";
export const OLIVE_SOURCE_REF="internal:2c-olio-ufita";
export const OLIVE_DIAGRAM={
  asset:"olive-ufita",
  variant:"desktop-lim-horizontal",
  sha256:"34129f4d6adc6757435a300b119fc8464a31fefa926d7ef2f8ec04de4bbd73b7",
} as const;
export const OLIVE_DIAGRAM_VIEW={
  title:"Dentro il frantoio",
  alt:"Frangitura: le olive diventano pasta. Gramolatura: le gocce d’olio si uniscono. Estrazione: l’olio viene separato dalle altre frazioni.",
  src:"/design/lesson/frantoio-ufita-v1.svg",
  sha256:OLIVE_DIAGRAM.sha256,
};
export const OLIVE_DOP_SOURCE="https://www.gazzettaufficiale.it/eli/gu/2010/04/16/88/sg/pdf#page=39";
export function isOliveTopic(normalized:string){
  return normalized.replaceAll("'","’")===OLIVE_TOPIC.toLocaleLowerCase("it");
}
export function oliveCandidate(topic:string,duration:number,support:string):ContentPack|undefined{
  if(![25,55].includes(duration)||!SUPPORT_CHOICES.some(x=>x.id===support))return;
  const minutes=duration===55?[15,25,15]:[5,12,8];
  return {
    id:OLIVE_SOURCE_ID,revision:duration===55?"v1-hour":"v1-short",topic,subjectRef:"TECNOLOGIA",grade:"seconda",sourceRef:OLIVE_SOURCE_REF,
    outcomes:[{id:"o1",text:"Distinguere frangitura, gramolatura ed estrazione, spiegando che cosa cambia in ogni fase."},
      {id:"o2",text:"Distinguere la varietà coltivata dalla denominazione d’origine."}],
    steps:[
      {id:"observe",title:"Apri con la domanda del frantoio",minutes:minutes[0],outcomeRefs:["o1"],resourceRefs:[],
        content:"Metti a confronto oliva e bottiglia. Lascia emergere l’idea che il frantoio crei l’olio: l’olio è già nel frutto, ma è mescolato ad acqua e parti solide. Riprendi coltivazione, raccolta e trasporto. A differenza della cottura del pane, qui recuperiamo principalmente una sostanza già presente.",
        instruction:"Se l’olio è già nell’oliva, perché non basta schiacciarla?"},
      {id:"work",title:"Ricostruite il lavoro al frantoio",minutes:minutes[1],outcomeRefs:["o1"],resourceRefs:[],
        content:"Dopo defogliazione e lavaggio, la frangitura rompe le olive. La gramolatura rimescola la pasta e favorisce l’unione delle gocce oleose; l’estrazione separa l’olio dalle altre frazioni. Mostra lo schema dopo le ipotesi e chiedi di spiegare i passaggi, non solo di nominarli.",
        instruction:"In coppia, spiegate cosa entra, cosa succede e cosa esce in ciascuna delle tre fasi. Se manca l’estrazione, che cosa rimane?"
          +(support==="COMMON_WITH_SUPPORT"?" Aiutatevi con i verbi: rompere, riunire, separare.":"")},
      {id:"compare",title:"Controlla processo e provenienza",minutes:minutes[2],outcomeRefs:["o1","o2"],resourceRefs:[],
        content:"Ravece è una cultivar. Irpinia – Colline dell’Ufita è una DOP. Il minimo 60% citato dal disciplinare riguarda la composizione degli oliveti aziendali, non quella dichiarata sulla bottiglia. Se la classe sa ordinare le fasi ma non motivarle, la prossima volta riparti dalla separazione di olio e acqua.",
        instruction:"Quale operazione fa riunire le gocce? Quale separa l’olio? Ravece e DOP vogliono dire la stessa cosa?"}],
    resources:[],
    assessmentItems:[{id:"a1",kind:"OPEN_RESPONSE",outcomeRefs:["o1","o2"],instruction:"Spiega la differenza tra gramolatura ed estrazione e tra cultivar e DOP.",
      criterion:"Distingue riunione delle gocce, separazione dell’olio, varietà e origine tutelata.",
      feedback:"La gramolatura favorisce l’unione delle gocce. L’estrazione separa l’olio. Ravece è una varietà; la DOP identifica un prodotto legato a un’area e a regole di produzione."}],
  };
}
