import {documentDetail,nativeDraft} from './model.ts';
import type {DocumentDetail} from './model.ts';

export function prepareEdit(owner:string,original:DocumentDetail,title:unknown,body:unknown){
 const doc=documentDetail(original,owner);
 if(doc.source_type!=='native')throw Error('READ_ONLY_DOCUMENT');
 if(doc.revision>=2147483647)throw Error('REVISION_LIMIT');
 const draft=nativeDraft(title,body);
 return {id:doc.id,owner,expectedRevision:doc.revision,patch:{...draft,revision:doc.revision+1}};
}
export type EditRequest=ReturnType<typeof prepareEdit>;
export function confirmEdit(request:EditRequest,value:unknown):DocumentDetail{
 if(value===null)throw Error('DOCUMENT_CONFLICT');
 const doc=documentDetail(value,request.owner,request.id);
 if(doc.source_type!=='native'||doc.revision!==request.patch.revision||doc.title!==request.patch.title||doc.body!==request.patch.body)throw Error('INVALID_PRIVATE_RESPONSE');
 return doc;
}
export async function saveNativeEdit(owner:string,original:DocumentDetail,title:unknown,body:unknown,write:(request:EditRequest)=>Promise<unknown>){
 const request=prepareEdit(owner,original,title,body);
 return confirmEdit(request,await write(request));
}
