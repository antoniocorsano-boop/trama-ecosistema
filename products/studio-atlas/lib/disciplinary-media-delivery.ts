// R12.7: optional, version-bound local media for the existing disciplinary delivery.
// This does not authorize rights, runtime, publication or Visual Factory execution.
import {makeDelivery,type Source} from "./disciplinary-export";
import {validatePath} from "./disciplinary-validator.mjs";
import {sceneImageBytes,SCENE_IMAGE_MAX_BYTES,PROJECT_IMAGE_MAX_BYTES} from "./scene-media";
export type VisualSlot={stage:number;role:"narrative"|"technical";source:string;sha256:string;pixelWidth:number;pixelHeight:number;base64:string;alt:string};
export type IllustratedSource=Source & {visuals:VisualSlot[]};
const MAX=SCENE_IMAGE_MAX_BYTES,TOTAL=PROJECT_IMAGE_MAX_BYTES;
function req(ok:unknown,message:string):asserts ok {if(!ok)throw Error(message);}
const text=(v:unknown,n:number):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=n&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v);
const hash=async (bytes:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(bytes))),v=>v.toString(16).padStart(2,'0')).join('');
// One dimensional contract for authoring and final export; no change to the original limit.
export function requireDisciplinaryVisualDimensions(a:{pixelWidth:number;pixelHeight:number}):void {
  req(Number.isInteger(a.pixelWidth)&&Number.isInteger(a.pixelHeight)&&a.pixelWidth>0&&a.pixelHeight>0&&a.pixelWidth<=8192&&a.pixelHeight<=8192&&a.pixelWidth*a.pixelHeight<=12_000_000,'Dimensione dichiarata non ammessa');
}
// Full frame decoding is a separate, mandatory gate. No header-only fallback.
// This adapter is local to the browser; it sends no image bytes over the network.
type FullWebpDecoder=(bytes:Uint8Array<ArrayBuffer>)=>Promise<{pixelWidth:number;pixelHeight:number}>;
export const decodeBrowserWebp:FullWebpDecoder=async bytes=>{
 if(typeof ImageDecoder==="undefined"||!await ImageDecoder.isTypeSupported("image/webp"))throw Error("Decodifica WebP completa non disponibile in questo browser. Puoi preparare una consegna testuale.");
 let decoder:ImageDecoder|undefined;
 try{
  decoder=new ImageDecoder({data:bytes,type:"image/webp",preferAnimation:false});
  await decoder.tracks.ready;await decoder.completed;
  const track=decoder.tracks.selectedTrack;
  req(decoder.complete&&track&&!track.animated&&track.frameCount===1,"Decodifica WebP completa non riuscita");
  const result=await decoder.decode({frameIndex:0,completeFramesOnly:true});
  try{
   req(result.complete,"Decodifica WebP completa non riuscita");
   return {pixelWidth:result.image.displayWidth,pixelHeight:result.image.displayHeight};
  }finally{result.image.close();}
 }catch{throw Error("Decodifica WebP completa non riuscita");}
 finally{decoder?.close();}
};
export async function requireDecodedWebp(raw:Uint8Array,expected:{pixelWidth:number;pixelHeight:number}){
 // A copy binds verification to the exact original bytes without permitting mutation.
 const actual=await decodeBrowserWebp(new Uint8Array(raw));
 req(actual.pixelWidth===expected.pixelWidth&&actual.pixelHeight===expected.pixelHeight,"Dimensioni decodificate non corrispondenti");
}
export async function makeIllustratedDelivery(input:IllustratedSource){
 req(input&&typeof input==='object'&&Object.keys(input).length===7&&Object.hasOwn(input,'visuals'),'Sorgente illustrata non valida');
 // Snapshot before asynchronous work: never bind media to a moving authoring draft.
 const sourceText=JSON.stringify(input,null,2)+'\n';
 req(new TextEncoder().encode(sourceText).byteLength<=1_250_000,'Sorgente illustrata troppo grande');
 const {visuals,...textSource}=JSON.parse(sourceText) as IllustratedSource;
 const base=await makeDelivery(textSource);const pack=JSON.parse(base.packageText);const n=textSource.scenes.length;
 req(Array.isArray(visuals)&&visuals.length>0&&visuals.length<=n+1,'Inventario visuale non valido');
 const seen=new Set<number>();let bytesTotal=0,pixelsTotal=0;
 for(const a of visuals){
  req(a&&typeof a==='object'&&!Array.isArray(a)&&Object.keys(a).length===8&&['stage','role','source','sha256','pixelWidth','pixelHeight','base64','alt'].every(k=>Object.hasOwn(a,k)),'Risorsa visuale non valida');
  req(Number.isInteger(a.stage)&&a.stage>=0&&a.stage<=n&&!seen.has(a.stage),'Posizione visuale non valida o duplicata');seen.add(a.stage);
  req(a.role==='narrative'||a.role==='technical','Ruolo visuale non valido');req(a.stage!==n||a.role==='narrative','Copertina: usare una illustrazione narrativa, non un grafico');
  req(text(a.alt,300)&&text(a.source,200),'Descrizione o provenienza assente');
  requireDisciplinaryVisualDimensions(a);
  req(typeof a.base64==='string'&&a.base64.length<=4*Math.ceil(MAX/3)&&a.base64.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(a.base64),'Formato WebP non ammesso');
  const binary=atob(a.base64);
  req(btoa(binary)===a.base64,'Codifica WebP non canonica');
  // Reuse Studio’s original structural WebP/dimension validator before sealing delivery.
  // The receiving compiler still performs an independent full raster decode.
  const raw=sceneImageBytes(a);
  req(/^[0-9a-f]{64}$/.test(a.sha256)&&await hash(raw)===a.sha256,'Impronta visuale non corrispondente');
  bytesTotal+=raw.length;pixelsTotal+=a.pixelWidth*a.pixelHeight;req(bytesTotal<=TOTAL&&pixelsTotal<=24_000_000,'Budget visuale superato');
  await requireDecodedWebp(raw,a);
  pack.payload.pics[a.stage]=['data:image/webp;base64,'+a.base64,a.alt];
  pack.media[a.stage]={stage:a.stage,role:a.role,sha256:a.sha256,source:a.source};
 }
 validatePath(pack.payload);
 pack.provenance.sourceSha256=await hash(new TextEncoder().encode(sourceText));
 const packageText=JSON.stringify(pack,null,2)+'\n';req(new TextEncoder().encode(packageText).byteLength<=1_250_000,'Pacchetto illustrato troppo grande');
 return {id:base.id,sourceText,packageText};
}
