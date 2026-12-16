import {makeDelivery,type Source} from "./disciplinary-export";
import {makeIllustratedDelivery,type IllustratedSource,type VisualSlot} from "./disciplinary-media-delivery";
export const MAX_SOURCE_BYTES=1_250_000;
/** Reopen only a canonical source emitted by the existing producer. No approval or package is imported. */
export async function reopenDisciplinarySource(raw:string):Promise<{source:Source;visuals:VisualSlot[]}> {
 if(new TextEncoder().encode(raw).byteLength>MAX_SOURCE_BYTES)throw Error("Sorgente troppo grande");
 const parsed:unknown=JSON.parse(raw);
 if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))throw Error("Sorgente disciplinare non valida");
 const hasVisuals=Object.hasOwn(parsed,"visuals");
 const result=hasVisuals?await makeIllustratedDelivery(parsed as IllustratedSource):await makeDelivery(parsed);
 // Re-serialization rejects ambiguous duplicate keys and non-canonical input, rather than silently dropping data.
 if(result.sourceText!==raw)throw Error("Seleziona il file sorgente originale generato da Studio, senza modifiche manuali.");
 const validated=JSON.parse(result.sourceText) as Source|IllustratedSource;
 if("visuals" in validated){const {visuals,...source}=validated;return {source,visuals};}
 return {source:validated,visuals:[]};
}
