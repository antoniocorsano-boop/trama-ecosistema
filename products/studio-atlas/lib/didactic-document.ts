import {reopenDisciplinarySource, MAX_SOURCE_BYTES} from "./disciplinary-source-open";

// Teacher-only references. The PDF is an opaque original, not parsed or approved content.
export const MAX_DOCUMENT_BYTES=16*1024*1024;
export const MAX_DOCUMENT_PAGES=500;
export const MAX_DOCUMENTS=4;
export const MAX_DOCUMENT_DELIVERIES=12;
export type DocumentProject={projectId:string;revision:number;archived?:boolean};
export type DocumentReceipt={schema:"studio-atlas.document-original/v1";projectId:string;sha256:string;name:string;bytes:number;pageCount:number;pageCountBasis:"TEACHER_DECLARED";analysis:"NOT_EXECUTED";review:"REVIEW_REQUIRED"};
export type DocumentOriginal={key:string;projectId:string;receipt:DocumentReceipt;blob:Blob};
export type DocumentPageLink={stage:number;pages:number[];basis:string};
export type DocumentDelivery={key:string;projectId:string;projectRevision:number;documentSha256:string;sourceSha256:string;deliveryId:string;deliveryRevision:string;sourceText:string;links:DocumentPageLink[];status:"REVIEW_REQUIRED";studentAuthorized:false;publicationAuthorized:false};
const exact=(v:unknown,keys:string[])=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(",")===keys.slice().sort().join(",");
const validId=(x:unknown):x is string=>typeof x==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(x);
const digest=(x:unknown):x is string=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
export const documentKey=(projectId:string,sha256:string)=>JSON.stringify([projectId,sha256]);
const legacyDeliveryKey=(projectId:string,doc:string,source:string)=>JSON.stringify([projectId,doc,source]);
const deliveryKey=(projectId:string,revision:number,doc:string,source:string)=>JSON.stringify([projectId,revision,doc,source]);
// Only exact query identities are valid. A stale, missing, or ambiguous reference fails closed.
export type DocumentSelection={projectId:string;documentSha256:string};
export function parseDocumentSelection(search:string):DocumentSelection|null{
 const q=new URLSearchParams(search),ids=q.getAll("progetto"),docs=q.getAll("documento");
 return ids.length===1&&docs.length===1&&validId(ids[0])&&digest(docs[0])?{projectId:ids[0],documentSha256:docs[0]}:null;
}
export function documentSelectionMatches(expected:DocumentSelection,pathname:string,search:string):boolean{
 const current=parseDocumentSelection(search);
 return pathname.replace(/\/$/,"")==="/attivita/consegna"&&!!current&&current.projectId===expected.projectId&&current.documentSha256===expected.documentSha256;
}
export function isSameDocumentDelivery(a:DocumentDelivery,b:DocumentDelivery):boolean{
 return JSON.stringify({...a,key:b.key})===JSON.stringify(b);
}
export function assertDocumentProject(expected:DocumentProject,current:DocumentProject|null){
 if(!validId(expected.projectId)||!Number.isSafeInteger(expected.revision)||expected.revision<1||expected.archived||!current||current.archived||current.projectId!==expected.projectId||current.revision!==expected.revision)throw Error("DOCUMENT_PROJECT_CONFLICT");
}
export async function documentSha256(bytes:Uint8Array){
 const value=await crypto.subtle.digest("SHA-256",new Uint8Array(bytes));
 return Array.from(new Uint8Array(value),x=>x.toString(16).padStart(2,"0")).join("");
}
export async function prepareDocumentOriginal(project:DocumentProject,blob:Blob,name:string,pageCount:number):Promise<DocumentOriginal>{
 assertDocumentProject(project,project);
 const projectId=project.projectId;
 if(!(blob instanceof Blob)||blob.type!=="application/pdf"||blob.size<8||blob.size>MAX_DOCUMENT_BYTES)throw Error("DOCUMENT_TYPE_OR_SIZE");
 if(typeof name!=="string"||!name.trim()||name.length>200||/[\u0000-\u001f\u007f/\\]/.test(name)||!/\.pdf$/i.test(name))throw Error("DOCUMENT_NAME_INVALID");
 if(!Number.isSafeInteger(pageCount)||pageCount<1||pageCount>MAX_DOCUMENT_PAGES)throw Error("DOCUMENT_PAGE_COUNT_INVALID");
 const bytes=new Uint8Array(await blob.arrayBuffer());
 if(new TextDecoder().decode(bytes.slice(0,5))!=="%PDF-")throw Error("DOCUMENT_SIGNATURE_INVALID");
 const sha256=await documentSha256(bytes);
 return {key:documentKey(projectId,sha256),projectId,receipt:{schema:"studio-atlas.document-original/v1",projectId,sha256,name,bytes:bytes.length,pageCount,pageCountBasis:"TEACHER_DECLARED",analysis:"NOT_EXECUTED",review:"REVIEW_REQUIRED"},blob:new Blob([bytes],{type:"application/pdf"})};
}
export async function verifyDocumentOriginal(row:unknown,projectId:string):Promise<DocumentOriginal>{
 if(!exact(row,["key","projectId","receipt","blob"]))throw Error("DOCUMENT_INTEGRITY_INVALID");
 const item=row as DocumentOriginal,r=item.receipt;
 if(item.projectId!==projectId||!exact(r,["schema","projectId","sha256","name","bytes","pageCount","pageCountBasis","analysis","review"])||!digest(r.sha256))throw Error("DOCUMENT_INTEGRITY_INVALID");
 const actual=await prepareDocumentOriginal({projectId,revision:1},item.blob,r.name,r.pageCount);
 if(item.key!==actual.key||Object.keys(actual.receipt).some(k=>actual.receipt[k as keyof DocumentReceipt]!==r[k as keyof DocumentReceipt]))throw Error("DOCUMENT_INTEGRITY_INVALID");
 return actual;
}
export function validateDocumentLinks(links:DocumentPageLink[],stages:number,pages:number):DocumentPageLink[]{
 if(!Array.isArray(links)||links.length!==stages||stages<1||stages>30)throw Error("DOCUMENT_MAPPING_INCOMPLETE");
 const seen=new Set<number>();
 for(const row of links){
  if(!exact(row,["stage","pages","basis"])||!Number.isSafeInteger(row.stage)||row.stage<1||row.stage>stages||seen.has(row.stage)||!Array.isArray(row.pages)||!row.pages.length||new Set(row.pages).size!==row.pages.length||!row.pages.every(p=>Number.isSafeInteger(p)&&p>=1&&p<=pages)||typeof row.basis!=="string"||!row.basis.trim()||row.basis.length>1000)throw Error("DOCUMENT_MAPPING_INVALID");
  seen.add(row.stage);
 }
 return structuredClone(links).sort((a,b)=>a.stage-b.stage);
}
export function parseDocumentPages(text:string):number[]{
 if(!/^\s*\d+(?:\s*,\s*\d+)*\s*$/.test(text)||text.length>3000)throw Error("DOCUMENT_MAPPING_INVALID");
 return text.split(",").map(p=>Number(p.trim()));
}
export async function prepareDocumentDelivery(input:{original:DocumentOriginal;project:DocumentProject;getCurrent:()=>DocumentProject|null;sourceText:string;links:DocumentPageLink[];confirmed:boolean}):Promise<DocumentDelivery>{
 if(input.confirmed!==true)throw Error("DOCUMENT_CONFIRMATION_REQUIRED");
 const project={...input.project},original=structuredClone(input.original),links=structuredClone(input.links),sourceText=input.sourceText;
 assertDocumentProject(project,input.getCurrent());
 if(typeof sourceText!=="string"||new TextEncoder().encode(sourceText).byteLength>MAX_SOURCE_BYTES)throw Error("DOCUMENT_SOURCE_INVALID");
 const verified=await verifyDocumentOriginal(original,project.projectId);
 const opened=await reopenDisciplinarySource(sourceText);
 const mapping=validateDocumentLinks(links,opened.source.scenes.length,verified.receipt.pageCount);
 const sourceSha256=await documentSha256(new TextEncoder().encode(sourceText));
 assertDocumentProject(project,input.getCurrent());
 return {key:deliveryKey(project.projectId,project.revision,verified.receipt.sha256,sourceSha256),projectId:project.projectId,projectRevision:project.revision,documentSha256:verified.receipt.sha256,sourceSha256,deliveryId:opened.source.id,deliveryRevision:opened.source.revision,sourceText,links:mapping,status:"REVIEW_REQUIRED",studentAuthorized:false,publicationAuthorized:false};
}
export async function verifyDocumentDelivery(row:unknown,original:DocumentOriginal):Promise<DocumentDelivery>{
 if(!exact(row,["key","projectId","projectRevision","documentSha256","sourceSha256","deliveryId","deliveryRevision","sourceText","links","status","studentAuthorized","publicationAuthorized"]))throw Error("DOCUMENT_ASSOCIATION_INVALID");
 const value=row as DocumentDelivery;
 const project={projectId:original.projectId,revision:value.projectRevision};
 const actual=await prepareDocumentDelivery({original,project,getCurrent:()=>project,sourceText:value.sourceText,links:value.links,confirmed:true});
 // Canonical records are created only by prepareDocumentDelivery; no authority is imported.
 // P1-03 laboratory records have the three-field key; verify every other field
 // and preserve the original key on read. New records always include the revision.
 const historical=value.key===legacyDeliveryKey(actual.projectId,actual.documentSha256,actual.sourceSha256);
 const expected=historical?{...actual,key:value.key}:actual;
 if(JSON.stringify(expected)!==JSON.stringify(value))throw Error("DOCUMENT_ASSOCIATION_INVALID");
 return expected;
}

// A document reopen may finish after navigation or a project revision change.
// Check the captured scope at both await boundaries and immediately before applying.
export async function guardedDocumentReopen<T>(read:()=>Promise<string>,decode:(raw:string)=>Promise<T>,isCurrent:()=>boolean,apply:(value:T)=>void):Promise<boolean>{
 if(!isCurrent())return false;
 const raw=await read();if(!isCurrent())return false;
 const decoded=await decode(raw);if(!isCurrent())return false;
 apply(decoded);return true;
}
