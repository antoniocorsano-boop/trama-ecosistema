import {canonicalDraft,type Draft} from "./didactic-draft";
import {inspectMaterial,materialKey,type MaterialBinding,type MaterialProject} from "./didactic-materials";

import {assertDocumentProject,prepareDocumentOriginal,verifyDocumentOriginal,prepareDocumentDelivery,verifyDocumentDelivery,isSameDocumentDelivery,documentKey,MAX_DOCUMENTS,MAX_DOCUMENT_DELIVERIES,type DocumentOriginal,type DocumentDelivery,type DocumentProject,type DocumentPageLink} from "./didactic-document";

// Separate teacher-only archive. Large material bytes do not enter localStorage or the project payload.
const DB_NAME="studio-atlas.didactic-materials.v0.1";
const STORE="bindings";
const PROJECT_INDEX="projectId";
// Keep IndexedDB version 1 and its existing object store. Document envelopes are
// deliberately not indexed by projectId; legacy clients query only that index.
const DOCUMENTS="original" as const;
const DELIVERIES="delivery" as const;
type DocumentKind=typeof DOCUMENTS|typeof DELIVERIES;
const DOCUMENT_ENVELOPE="studio-atlas.document-archive/v1" as const;
export function documentArchivePrefix(kind:DocumentKind,projectId:string){
 if(![DOCUMENTS,DELIVERIES].includes(kind)||typeof projectId!=="string"||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(projectId))throw Error("DOCUMENT_PROJECT_CONFLICT");
 return `@document/${kind}/${JSON.stringify(projectId)}/`;
}
export function documentArchiveEnvelope(kind:DocumentKind,value:DocumentOriginal|DocumentDelivery){
 return {key:documentArchivePrefix(kind,value.projectId)+value.key,schema:DOCUMENT_ENVELOPE,value};
}
export function unwrapDocumentArchiveEnvelope(kind:DocumentKind,projectId:string,row:unknown):unknown{
 if(!row||typeof row!=="object"||Object.keys(row).sort().join(",")!=="key,schema,value")throw Error("DOCUMENT_ARCHIVE_CONFLICT");
 const entry=row as ReturnType<typeof documentArchiveEnvelope>;
 if(entry.schema!==DOCUMENT_ENVELOPE||!entry.value||entry.value.projectId!==projectId||typeof entry.value.key!=="string"||entry.key!==documentArchivePrefix(kind,projectId)+entry.value.key)throw Error("DOCUMENT_ARCHIVE_CONFLICT");
 return entry.value;
}
function documentRange(kind:DocumentKind,projectId:string){const prefix=documentArchivePrefix(kind,projectId);return IDBKeyRange.bound(prefix,prefix+"\uffff");}
const MAX_BINDINGS=24; // Explicit limit, no silent eviction.
export type MaterialContext={draft:Draft|null;project:MaterialProject};
type Stored={key:string;projectId:string;binding:MaterialBinding};
export type ArchivedMaterial={key:string;status:"CURRENT"|"OBSOLETE";binding:MaterialBinding}|{key:string;status:"INVALID"};
// Opening for documents uses the same v1 schema as historical materials.
// A database already upgraded by an experimental build is NOT downgraded or deleted.
function openArchive():Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(DB_NAME,1);let blocked=false;
  req.onupgradeneeded=()=>{if(blocked){req.transaction?.abort();return;}const store=req.result.createObjectStore(STORE,{keyPath:"key"});store.createIndex(PROJECT_INDEX,"projectId",{unique:false});};
  req.onerror=()=>reject(Error(req.error?.name==="VersionError"?"MATERIAL_ARCHIVE_VERSION_UNSUPPORTED":"MATERIAL_ARCHIVE_UNAVAILABLE"));
  req.onblocked=()=>{blocked=true;reject(Error("MATERIAL_ARCHIVE_BLOCKED"));};
  req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>db.close();if(blocked){db.close();return;}
   if(db.version!==1||!db.objectStoreNames.contains(STORE)){db.close();reject(Error("MATERIAL_ARCHIVE_VERSION_UNSUPPORTED"));return;}resolve(db);};
 });
}
function assertCurrent(binding:MaterialBinding,context:MaterialContext){
 if(!context.draft||context.project.projectId!==binding.project.projectId||context.project.revision!==binding.project.revision||context.project.idea!==binding.project.idea||canonicalDraft(context.draft)!==binding.draftSnapshot)throw Error("MATERIAL_REVISION_CONFLICT");
}
export async function saveMaterialBinding(binding:MaterialBinding,getCurrent:()=>MaterialContext):Promise<string>{
 const candidate=structuredClone(binding);
 const context=getCurrent();assertCurrent(candidate,context);
 if(await inspectMaterial(candidate,context.draft,context.project)!=="CURRENT")throw Error("MATERIAL_INVALID");
 const key=materialKey(candidate),projectId=candidate.project.projectId;
 const db=await openArchive();
 try{return await new Promise<string>((resolve,reject)=>{
  const tx=db.transaction(STORE,"readwrite"),store=tx.objectStore(STORE);let error="MATERIAL_ARCHIVE_WRITE_FAILED";
  const fail=(cause:unknown)=>{error=cause instanceof Error?cause.message:error;try{tx.abort();}catch{reject(Error(error));}};
  tx.onabort=()=>reject(Error(error));tx.onerror=()=>{error=tx.error?.name??error;};tx.oncomplete=()=>resolve(key);
  const existing=store.get(key);
  existing.onsuccess=()=>{
   try{
    assertCurrent(candidate,getCurrent());
    if(existing.result!==undefined){const stored=existing.result as Stored;if(stored.projectId!==projectId||stored.key!==key||JSON.stringify(stored.binding)!==JSON.stringify(candidate))throw Error("MATERIAL_ARCHIVE_CONFLICT");return;}
    const count=store.index(PROJECT_INDEX).count(projectId);
    count.onsuccess=()=>{try{assertCurrent(candidate,getCurrent());if(count.result>=MAX_BINDINGS)throw Error("MATERIAL_ARCHIVE_LIMIT");store.add({key,projectId,binding:candidate} satisfies Stored);}catch(e){fail(e);}};
   }catch(e){fail(e);}
  };
 });}finally{db.close();}
}
export async function readMaterialArchive(context:MaterialContext):Promise<ArchivedMaterial[]>{
 const db=await openArchive();let rows:unknown[];
 try{rows=await new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,"readonly"),req=tx.objectStore(STORE).index(PROJECT_INDEX).getAll(context.project.projectId,MAX_BINDINGS+1);
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(Error("MATERIAL_ARCHIVE_READ_FAILED"));tx.onabort=()=>reject(Error("MATERIAL_ARCHIVE_READ_FAILED"));
 });}finally{db.close();}
 if(rows.length>MAX_BINDINGS)throw Error("MATERIAL_ARCHIVE_LIMIT");
 const results:ArchivedMaterial[]=[];
 for(const row of rows){
  const entry=row as Partial<Stored>|null,key=typeof entry?.key==="string"?entry.key:"invalid-"+results.length;
  try{
   if(!entry||Object.keys(entry).sort().join(",")!=="binding,key,projectId"||entry.projectId!==context.project.projectId||!entry.binding||materialKey(entry.binding)!==key)throw Error("MATERIAL_INVALID");
   const status=await inspectMaterial(entry.binding,context.draft,context.project);
   results.push(status==="INVALID"?{key,status}:{key,status,binding:entry.binding});
  }catch{results.push({key,status:"INVALID"});}
 }
 return results;
}

// Document originals and delivery associations share the existing archive, not localStorage.
// A different version of a source remains a separate immutable record; no silent eviction.
async function readDocumentRows(kind:DocumentKind,projectId:string,limit:number):Promise<unknown[]>{
 const db=await openArchive();
 try{return await new Promise<unknown[]>((resolve,reject)=>{
  const tx=db.transaction(STORE,"readonly"),req=tx.objectStore(STORE).getAll(documentRange(kind,projectId),limit+1);
  tx.onabort=()=>reject(Error("DOCUMENT_ARCHIVE_READ_FAILED"));
  req.onerror=()=>reject(Error("DOCUMENT_ARCHIVE_READ_FAILED"));
  tx.oncomplete=()=>{if(req.result.length>limit)reject(Error("DOCUMENT_ARCHIVE_LIMIT"));else resolve(req.result);};
 }).then(rows=>rows.map(row=>unwrapDocumentArchiveEnvelope(kind,projectId,row)));}finally{db.close();}
}
export async function readDocumentArchive(projectId:string){
 const rows=await readDocumentRows(DOCUMENTS,projectId,MAX_DOCUMENTS);
 return Promise.all(rows.map(row=>verifyDocumentOriginal(row,projectId)));
}
// The decisive lookup, quota check and add must share a readwrite transaction.
// Cryptographic verification of blobs and canonical sources stays outside it: awaiting
// arbitrary promises in an IndexedDB callback could make the transaction inactive.
function insertDocumentRecord<T extends DocumentOriginal|DocumentDelivery>(db:IDBDatabase,kind:DocumentKind,candidate:T,limit:number,guard:()=>void,select:(rows:unknown[])=>T|undefined,original?:DocumentOriginal):Promise<T>{
 return new Promise<T>((resolve,reject)=>{
  const tx=db.transaction(STORE,"readwrite"),store=tx.objectStore(STORE);let error="DOCUMENT_ARCHIVE_WRITE_FAILED",result=candidate;
  const fail=(e:unknown)=>{error=e instanceof Error?e.message:error;try{tx.abort();}catch{reject(Error(error));}};
  tx.onabort=()=>reject(Error(error));tx.onerror=()=>{error=tx.error?.name??error;};tx.oncomplete=()=>resolve(result);
  const decide=()=>{try{
   guard();const req=store.getAll(documentRange(kind,candidate.projectId),limit+1);
   req.onsuccess=()=>{try{
    guard();const rows=req.result.map(row=>unwrapDocumentArchiveEnvelope(kind,candidate.projectId,row));
    if(rows.length>limit)throw Error("DOCUMENT_ARCHIVE_LIMIT");
    const existing=select(rows);
    if(existing){result=existing;guard();return;}
    if(rows.length>=limit)throw Error("DOCUMENT_ARCHIVE_LIMIT");
    const add=store.add(documentArchiveEnvelope(kind,candidate));add.onsuccess=()=>{try{guard();}catch(e){fail(e);}};
   }catch(e){fail(e);}};
  }catch(e){fail(e);}};
  if(!original){decide();return;}
  const req=store.get(documentArchiveEnvelope(DOCUMENTS,original).key);
  req.onsuccess=()=>{try{
   guard();const stored=unwrapDocumentArchiveEnvelope(DOCUMENTS,candidate.projectId,req.result) as DocumentOriginal;
   if(JSON.stringify(stored.receipt)!==JSON.stringify(original.receipt)||!(stored.blob instanceof Blob)||stored.blob.size!==original.blob.size||stored.blob.type!==original.blob.type)throw Error("DOCUMENT_ARCHIVE_CONFLICT");
   decide();
  }catch(e){fail(e);}};
 });
}
export async function saveDocumentOriginal(input:{project:DocumentProject;getCurrent:()=>DocumentProject|null;blob:Blob;name:string;pageCount:number}){
 const project={...input.project},guard=()=>assertDocumentProject(project,input.getCurrent());guard();
 const candidate=await prepareDocumentOriginal(project,input.blob,input.name,input.pageCount);
 // Retain full preflight integrity validation; never use its snapshot to decide insertion.
 await readDocumentArchive(project.projectId);guard();
 const db=await openArchive();let saved:DocumentOriginal;
 try{saved=await insertDocumentRecord(db,DOCUMENTS,candidate,MAX_DOCUMENTS,guard,rows=>{
  const matches=rows.filter(row=>(row as Partial<DocumentOriginal>).key===candidate.key) as DocumentOriginal[];
  if(matches.length>1)throw Error("DOCUMENT_ARCHIVE_CONFLICT");
  const existing=matches[0];if(existing&&JSON.stringify(existing.receipt)!==JSON.stringify(candidate.receipt))throw Error("DOCUMENT_METADATA_CONFLICT");return existing;
 });}finally{db.close();}
 // The winning record may have been inserted by another tab after the preflight.
 // Rehash it before returning; a corrupted winner is not accepted or overwritten.
 if(saved===candidate)return candidate;
 const verified=await verifyDocumentOriginal(saved,project.projectId);guard();return verified;
}
export async function readDocumentDeliveries(original:DocumentOriginal){
 const verified=await verifyDocumentOriginal(original,original.projectId);
 const rows=await readDocumentRows(DELIVERIES,verified.projectId,MAX_DOCUMENT_DELIVERIES);
 // A bad row never becomes a trusted delivery. Other documents' records are not opened here.
 return Promise.all(rows.filter(row=>(row as Partial<DocumentDelivery>|null)?.documentSha256===verified.receipt.sha256).map(row=>verifyDocumentDelivery(row,verified)));
}
export async function saveDocumentDelivery(input:{project:DocumentProject;getCurrent:()=>DocumentProject|null;documentSha256:string;sourceText:string;links:DocumentPageLink[];confirmed:boolean}){
 const project={...input.project},snapshot={...input,project,links:structuredClone(input.links)},guard=()=>assertDocumentProject(project,snapshot.getCurrent());guard();
 const original=(await readDocumentArchive(project.projectId)).find(x=>x.key===documentKey(project.projectId,snapshot.documentSha256));
 if(!original)throw Error("DOCUMENT_NOT_FOUND");
 const candidate=await prepareDocumentDelivery({...snapshot,original});
 // Preflight verifies historical and current records, but a concurrent winner
 // must be selected inside the same transaction that would insert a new row.
 await readDocumentDeliveries(original);guard();
 const db=await openArchive();let saved:DocumentDelivery;
 try{saved=await insertDocumentRecord(db,DELIVERIES,candidate,MAX_DOCUMENT_DELIVERIES,guard,rows=>{
  const matches=(rows as DocumentDelivery[]).filter(row=>row.key===candidate.key||(row.documentSha256===candidate.documentSha256&&row.projectRevision===candidate.projectRevision&&row.sourceSha256===candidate.sourceSha256));
  if(matches.length>1)throw Error("DOCUMENT_ASSOCIATION_CONFLICT");
  const existing=matches[0];if(existing&&!isSameDocumentDelivery(existing,candidate))throw Error("DOCUMENT_ASSOCIATION_CONFLICT");return existing;
 },original);}finally{db.close();}
 if(saved===candidate)return candidate;
 const verified=await verifyDocumentDelivery(saved,original);guard();return verified;
}
