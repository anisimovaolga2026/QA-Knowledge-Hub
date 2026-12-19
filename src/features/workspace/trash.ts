import {documentSummaries} from './model.ts';
import type {DocumentSummary} from './model.ts';

export type TrashDocument=DocumentSummary & {archived_at:string};
export type TrashAction='archive'|'restore'|'delete';
function validTimestamp(value:unknown):value is string{return typeof value==='string'&&Number.isFinite(Date.parse(value));}
// Separate contract: active readers still reject archive metadata and body leakage.
export function trashDocuments(value:unknown,owner:string):TrashDocument[]{
 if(!Array.isArray(value)||value.length>100)throw Error('INVALID_PRIVATE_RESPONSE');
 const dates:string[]=[];
 const summaries=value.map(row=>{
  if(!row||typeof row!=='object'||Array.isArray(row))throw Error('INVALID_PRIVATE_RESPONSE');
  const {archived_at,...summary}=row;
  if(!validTimestamp(archived_at)||summary.source_type!=='native'||!Object.hasOwn(summary,'folder_id'))throw Error('INVALID_PRIVATE_RESPONSE');
  dates.push(archived_at);return summary;
 });
 return documentSummaries(summaries,owner).map((doc,i)=>({...doc,archived_at:dates[i]}));
}
export function prepareTrash(owner:string,original:DocumentSummary|TrashDocument,action:TrashAction,confirmed=false){
 if(action!=='archive'&&action!=='restore'&&action!=='delete')throw Error('INVALID_TRASH_ACTION');
 const archived=action!=='archive';
 const doc=archived?trashDocuments([original],owner)[0]:documentSummaries([original],owner)[0];
 if(doc.source_type!=='native')throw Error('READ_ONLY_DOCUMENT');
 if(doc.folder_id===undefined)throw Error('INVALID_PRIVATE_RESPONSE');
 if(action==='delete'&&!confirmed)throw Error('DELETE_CONFIRMATION_REQUIRED');
 if(action!=='delete'&&doc.revision>=2147483647)throw Error('REVISION_LIMIT');
 return {owner,id:doc.id,expectedRevision:doc.revision,action,original:doc};
}
export type TrashRequest=ReturnType<typeof prepareTrash>;
export function confirmTrash(request:TrashRequest,value:unknown){
 if(value===null)throw Error('DOCUMENT_CONFLICT');
 if(request.action==='delete'){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!=='id,user_id'||!('id' in value)||!('user_id' in value)||value.id!==request.id||value.user_id!==request.owner)throw Error('INVALID_PRIVATE_RESPONSE');
  return;
 }
 let doc:DocumentSummary;
 if(request.action==='archive')doc=trashDocuments([value],request.owner)[0];
 else{
  if(!value||typeof value!=='object'||Array.isArray(value)||!('archived_at' in value)||value.archived_at!==null)throw Error('INVALID_PRIVATE_RESPONSE');
  const {archived_at:_,...summary}=value;
  doc=documentSummaries([summary],request.owner)[0];
 }
 if(doc.id!==request.id||doc.source_type!=='native'||doc.revision!==request.expectedRevision+1||doc.title!==request.original.title||doc.folder_id!==request.original.folder_id)throw Error('INVALID_PRIVATE_RESPONSE');
}
export async function changeTrash(owner:string,original:DocumentSummary|TrashDocument,action:TrashAction,confirmed:boolean,write:(request:TrashRequest)=>Promise<unknown>){
 const request=prepareTrash(owner,original,action,confirmed);
 confirmTrash(request,await write(request));
}
