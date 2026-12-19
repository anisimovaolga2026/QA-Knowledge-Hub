import {parseGoogle,hydrateGoogleImages} from './google-rich.mjs';
import {SyncError} from './sync.mjs';
const fail=code=>{throw new SyncError(code)};
const idOk=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,200}$/.test(x);
// One approved source = one stable topic. Malformed or unsupported content is held.
export function normalizeGoogleDocument(doc,source,images=new Map()){
 const m=source.topic,c=source.category;if(!m||!c||!idOk(m.id)||!idOk(m.slug)||!idOk(c.slug))fail('INVALID_DOCUMENT');
 const {blocks}=parseGoogle(doc,{fail,images});if(!blocks.length)fail('EMPTY_DOCUMENT_REVIEW');
 return {schemaVersion:1,visibility:'public',synthetic:false,revision:doc.revisionId??'google-read',categories:[{slug:c.slug,title:c.title,description:c.description,topics:[{id:m.id,slug:m.slug,title:doc.title,summary:m.summary,keywords:m.keywords??[],blocks}]}],glossary:[]};
}
export function googleAdapter({tokenFor,fetcher=fetch}){return {async read(source){if(!idOk(source.documentId))fail('INVALID_SOURCE');const token=await tokenFor(source);if(typeof token!=='string'||!token)fail('AUTH_REQUIRED');const id=encodeURIComponent(source.documentId);const headers={Authorization:`Bearer ${token}`,Accept:'application/json'};
 async function get(url){const r=await fetcher(url,{method:'GET',headers,redirect:'error',signal:AbortSignal.timeout(15000)});if(r.status===401)fail('AUTH_REQUIRED');if(r.status===429||r.status>=500)fail('TRANSIENT_FAILURE');if(r.status===403||r.status===404)fail('ACCESS_UNCONFIRMED');if(!r.ok)fail('SOURCE_ERROR');if(!r.body)fail('SOURCE_ERROR');const chunks=[];let size=0;const reader=r.body.getReader();try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>20_000_000){await reader.cancel();fail('SOURCE_TOO_LARGE');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
 const meta=await get(`https://www.googleapis.com/drive/v3/files/${id}?fields=id,mimeType,trashed,version`);if(meta.id!==source.documentId||meta.mimeType!=='application/vnd.google-apps.document'||typeof meta.trashed!=='boolean')fail('INVALID_DOCUMENT');if(meta.trashed)return {kind:'revoked'};
 const doc=await get(`https://docs.googleapis.com/v1/documents/${id}?includeTabsContent=true&suggestionsViewMode=PREVIEW_WITHOUT_SUGGESTIONS`);if(doc.documentId!==source.documentId)fail('INVALID_DOCUMENT');let images,imageError;try{images=await hydrateGoogleImages(doc,fetcher,fail);}catch(e){imageError=e;}const after=await get(`https://www.googleapis.com/drive/v3/files/${id}?fields=id,mimeType,trashed,version`);if(after.trashed===true)return {kind:'revoked'};if(after.id!==meta.id||after.mimeType!==meta.mimeType||after.trashed!==false||typeof meta.version!=='string'||meta.version!==after.version)fail('SOURCE_CHANGED_DURING_READ');if(imageError)throw imageError;return {kind:'snapshot',complete:true,snapshot:normalizeGoogleDocument(doc,source,images)};
 }};}
