import type { ContentPack } from "./didactic-draft";
import { SUPPORT_CHOICES } from "./didactic-content-variants";

export const PENCIL_TOPIC = "La sfida dei materiali";
export const PENCIL_SOURCE_ID = "pack-pencil";
export function isPencilTopic(normalized: string) {
  return normalized === "la sfida dei materiali" || normalized === "materiali: la matita";
}

export function pencilCandidate(topic: string, duration: number, support: string): ContentPack | undefined {
  if (duration !== 25 || !SUPPORT_CHOICES.some(x => x.id === support)) return;
  return {
    id: PENCIL_SOURCE_ID, revision: support === "COMMON" ? "v1-common" : "v1-support",
    topic, subjectRef: "TECNOLOGIA", grade: "prima", sourceRef: "internal:1a-materiali-matita",
    outcomes: [{id:"o1", text:"Motivare la scelta di un materiale collegando una proprietà osservata alla funzione della parte."}],
    steps: [
      {id:"observe", title:"Fai il gesto, poi aspetta", minutes:3, outcomeRefs:["o1"], resourceRefs:[],
        content:"Passa prima la punta, poi il fianco della matita sullo stesso foglio. Fermati prima di spiegare. Ascolta due ipotesi e chiedi «Come lo sai?»",
        instruction:"Perché la punta lascia il segno e il fianco no?"},
      {id:"work", title:"Conduci le coppie", minutes:12, outcomeRefs:["o1"], resourceRefs:["sheet"],
        content:"Uno osserva e propone una piccola prova; l’altro annota. Poi scambiate i ruoli. Se il materiale non è riconoscibile, distinguete osservazione e ipotesi.",
        instruction:"Scegliete un oggetto dell’astuccio. Cambiate il materiale di una parte senza perdere la funzione. Sul quaderno: parte, materiale, proprietà, funzione, prova."
          +(support==="COMMON_WITH_SUPPORT" ? " Per iniziare: «Cambieremmo… perché abbiamo osservato che…»." : "")},
      {id:"compare", title:"Confronta due scelte", minutes:10, outcomeRefs:["o1"], resourceRefs:[],
        content:"Chiedi «Che cosa deve continuare a fare?». Dopo il confronto torna alla matita: nelle comuni mine di grafite, grafite e argilla si combinano in proporzioni diverse; le particelle di grafite lasciano una traccia sulla carta.",
        instruction:"Devi ricalcare una linea già disegnata. Sceglieresti un righello di legno o uno trasparente? Perché?"}
    ],
    resources:[{id:"sheet",kind:"STUDENT_SHEET",spec:"Griglia a cinque colonne: parte, materiale, proprietà, funzione, prova.",accessibleAlternative:"Elenco numerato delle cinque voci sul quaderno."}],
    assessmentItems:[{id:"a1",kind:"OPEN_RESPONSE",outcomeRefs:["o1"],instruction:"Quale righello useresti per ricalcare? Motiva la risposta.",criterion:"Collega una proprietà alla funzione richiesta, con un’osservazione.",
      feedback:"Per ricalcare scelgo un righello trasparente: è abbastanza rigido per guidare la matita e mi lascia vedere la linea sotto. Il legno può essere altrettanto adatto a tracciare una linea nuova."}]
  };
}
