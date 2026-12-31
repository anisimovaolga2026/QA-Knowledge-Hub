import {previewOnly} from '../../app/buildInfo';
import {changeTrash,trashDocuments} from "./trash";
import type {TrashAction,TrashDocument} from "./trash";
import type {DocumentSummary} from "./model";
import {folders,folderName,confirmFolder,moveNative} from './folders';
import type {Folder} from './folders';
import {saveNativeEdit} from "./edit";
import type {DocumentDetail} from "./model";
import {createClient} from '@supabase/supabase-js';
import {authStorage} from './authStorage';
import {authConfig,documentSummaries,documentDetail,nativeDraft} from './model';
const env=(import.meta as ImportMeta & {env:{VITE_SUPABASE_URL?:string;VITE_SUPABASE_PUBLISHABLE_KEY?:string}}).env;
const config=authConfig(env.VITE_SUPABASE_URL,env.VITE_SUPABASE_PUBLISHABLE_KEY);
function initialize(){if(previewOnly||!config)return null;try{const storageKey='sb-'+new URL(config.url).hostname.split('.')[0]+'-auth-token';return createClient(config.url,config.key,{auth:{flowType:'pkce',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storageKey,storage:authStorage(window.sessionStorage,window.localStorage,storageKey)}});}catch{return null;}}
export const supabase=initialize();
export async function listDocuments(owner:string,signal:AbortSignal){
 const client=await requireOwner(owner);if(signal.aborted)throw Error('ABORTED');
 const {data,error}=await client.from('personal_documents').select('id,user_id,title,source_type,revision,updated_at,folder_id').eq('user_id',owner).is('archived_at',null).order('updated_at',{ascending:false}).limit(100).abortSignal(signal);
 if(error)throw Error('PRIVATE_READ_FAILED');return documentSummaries(data,owner);
}
const detailColumns='id,user_id,title,source_type,revision,updated_at,body,folder_id';
async function requireOwner(owner:string){
 if(!supabase)throw Error('AUTH_UNAVAILABLE');
 const {data,error}=await supabase.auth.getUser();
 if(error||data.user?.id!==owner)throw Error('AUTH_CHANGED');
 return supabase;
}
export async function createDocument(owner:string,title:string,body:string){
 const draft=nativeDraft(title,body);const client=await requireOwner(owner);
 const {data,error}=await client.from('personal_documents').insert({...draft,user_id:owner}).select(detailColumns).single();
 if(error)throw Error('PRIVATE_WRITE_FAILED');const doc=documentDetail(data,owner);
 if(doc.source_type!=='native')throw Error('INVALID_PRIVATE_RESPONSE');return doc;
}
export async function readDocument(owner:string,id:string,signal:AbortSignal){
 const client=await requireOwner(owner);if(signal.aborted)throw Error('ABORTED');
 const {data,error}=await client.from('personal_documents').select(detailColumns).eq('user_id',owner).eq('id',id).is('archived_at',null).abortSignal(signal).single();
 if(error)throw Error('PRIVATE_READ_FAILED');return documentDetail(data,owner,id);
}

export async function updateDocument(owner:string,original:DocumentDetail,title:string,body:string){
 return saveNativeEdit(owner,original,title,body,async request=>{
  const client=await requireOwner(request.owner);
  const {data,error}=await client.from('personal_documents').update(request.patch)
   .eq('user_id',request.owner).eq('id',request.id).eq('source_type','native')
   .eq('revision',request.expectedRevision).is('archived_at',null).select(detailColumns).maybeSingle();
  if(error){if(error.code==='40001')throw Error('DOCUMENT_CONFLICT');throw Error('PRIVATE_WRITE_FAILED');}
  return data;
 });
}

const folderColumns='id,user_id,name';
export async function listFolders(owner:string,signal:AbortSignal){const client=await requireOwner(owner);if(signal.aborted)throw Error('ABORTED');const {data,error}=await client.from('personal_folders').select(folderColumns).eq('user_id',owner).order('name').order('id').limit(100).abortSignal(signal);if(error)throw Error('PRIVATE_READ_FAILED');return folders(data,owner);}
export async function createFolder(owner:string,name:string){const normalized=folderName(name);const client=await requireOwner(owner);const {data,error}=await client.from('personal_folders').insert({name:normalized,user_id:owner}).select(folderColumns).single();if(error)throw Error('PRIVATE_WRITE_FAILED');return confirmFolder(data,owner,normalized);}
export async function renameFolder(owner:string,folder:Folder,name:string){const [original]=folders([folder],owner);const normalized=folderName(name);const client=await requireOwner(owner);const {data,error}=await client.from('personal_folders').update({name:normalized}).eq('id',original.id).eq('user_id',owner).eq('name',original.name).select(folderColumns).maybeSingle();if(error)throw Error('PRIVATE_WRITE_FAILED');if(!data)throw Error('FOLDER_CONFLICT');return confirmFolder(data,owner,normalized,original.id);}
export async function moveDocument(owner:string,doc:DocumentDetail,target:Folder|null){return moveNative(owner,doc,target,async request=>{const client=await requireOwner(owner);const {data,error}=await client.from('personal_documents').update(request.patch).eq('id',request.id).eq('user_id',owner).eq('source_type','native').eq('revision',request.expectedRevision).is('archived_at',null).select(detailColumns).maybeSingle();if(error){if(error.code==='40001')throw Error('DOCUMENT_CONFLICT');throw Error('PRIVATE_WRITE_FAILED');}return data;});}

const trashColumns='id,user_id,title,source_type,revision,updated_at,folder_id,archived_at';
export async function listTrash(owner:string,signal:AbortSignal){
 const client=await requireOwner(owner);if(signal.aborted)throw Error('ABORTED');
 const {data,error}=await client.from('personal_documents').select(trashColumns).eq('user_id',owner).eq('source_type','native').not('archived_at','is',null).order('archived_at',{ascending:false}).order('id').limit(100).abortSignal(signal);
 if(error)throw Error('PRIVATE_READ_FAILED');return trashDocuments(data,owner);
}
export async function changeDocumentTrash(owner:string,doc:DocumentSummary|TrashDocument,action:TrashAction,confirmed=false){
 return changeTrash(owner,doc,action,confirmed,async request=>{
  const client=await requireOwner(request.owner);
  const table=client.from('personal_documents');
  const query=request.action==='delete'?table.delete():table.update({archived_at:request.action==='archive'?new Date().toISOString():null,revision:request.expectedRevision+1});
  const matched=query.eq('user_id',request.owner).eq('id',request.id).eq('source_type','native').eq('revision',request.expectedRevision);
  const state=request.action==='archive'?matched.is('archived_at',null):matched.not('archived_at','is',null);
  const {data,error}=await state.select(request.action==='delete'?'id,user_id':trashColumns).maybeSingle();
  if(error){if(error.code==='40001')throw Error('DOCUMENT_CONFLICT');throw Error('PRIVATE_WRITE_FAILED');}
  return data;
 });
}
