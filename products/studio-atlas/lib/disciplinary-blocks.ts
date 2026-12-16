// Editing operations only. The qualified validatePath remains the publication boundary.
export const BLOCK_KINDS = [
 ["Paragrafo","Approfondimento"], ["Glossario","Glossario"], ["Catena","Sequenza di fasi"],
 ["Confronto","Confronto"], ["Classificazione","Classificazione"], ["BilancioMateria","Bilancio di materia"],
 ["Esperimento","Simulazione dei consumi elettrici"], ["SchedaLavoro","Scheda di lavoro"], ["Sintesi","Sintesi"], ["Riscontro","Riscontro"]
] as const;
export type BlockKind=typeof BLOCK_KINDS[number][0];
export type Block=unknown[];
export const MAX_BLOCKS=20;
export const blockLabel=(kind:unknown)=>BLOCK_KINDS.find(([k])=>k===kind)?.[1]??"Blocco non riconosciuto";
export function emptyBlock(kind:BlockKind):Block{
 switch(kind){
  case "Paragrafo":case "Sintesi":case "Riscontro":return [kind,""];
  case "Glossario":return [kind,"",""];
  case "Catena":return [kind,"",""];
  case "Confronto":return [kind,[["",""],["",""]]];
  case "Classificazione":return [kind,"",["",""],[["",null]]];
  case "BilancioMateria":return [kind,"",100,"","",0,100,50,5];
  case "Esperimento":return [kind,"",100,100,50];
  case "SchedaLavoro":return [kind,"","",[["","",2]]];
 }
}
export function insertBlock(blocks:Block[],kind:BlockKind):Block[]{
 if(blocks.length>=MAX_BLOCKS||!BLOCK_KINDS.some(([k])=>k===kind))throw Error("Tipo o numero di blocchi non ammesso");
 return [...blocks,emptyBlock(kind)];
}
export function setPart(block:Block,index:number,value:unknown):Block{
 if(!Number.isInteger(index)||index<1||index>=block.length)throw Error("Campo non ammesso");
 return block.map((v,i)=>i===index?value:v);
}
export function updateBlock(blocks:Block[],index:number,value:Block):Block[]{
 if(!Number.isInteger(index)||index<0||index>=blocks.length||value[0]!==blocks[index][0])throw Error("Blocco non ammesso");
 return blocks.map((b,i)=>i===index?value:b);
}
export function removeBlock(blocks:Block[],index:number):Block[]{
 if(!Number.isInteger(index)||index<0||index>=blocks.length)throw Error("Blocco non ammesso");
 return blocks.filter((_,i)=>i!==index);
}
export function moveBlock(blocks:Block[],index:number,direction:-1|1):Block[]{
 const dest=index+direction;
 if(!Number.isInteger(index)||index<0||index>=blocks.length||dest<0||dest>=blocks.length||![-1,1].includes(direction))throw Error("Posizione non ammessa");
 const out=[...blocks];[out[index],out[dest]]=[out[dest],out[index]];return out;
}
// Deleting a category must not silently change a correct answer.
export function canRemoveLastCategory(block:Block):boolean{
 if(block[0]!=="Classificazione"||!Array.isArray(block[2])||!Array.isArray(block[3]))return false;
 const n=block[2].length;
 return n>2&&block[3].every(row=>Array.isArray(row)&&row[1]!==n-1);
}
export function removeLastCategory(block:Block):Block{
 if(!canRemoveLastCategory(block))throw Error("Categoria utilizzata da una risposta: correggi prima l'associazione");
 return setPart(block,2,(block[2] as string[]).slice(0,-1));
}
