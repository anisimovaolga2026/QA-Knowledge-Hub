import {documentDetail} from './model.ts';
import type {DocumentDetail} from './model.ts';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type Folder={id:string;user_id:string;name:string};
export function folderName(value:unknown){if(typeof value!=='string'||!value.trim()||[...value.trim()].length>250||value.includes('\0'))throw Error('INVALID_FOLDER_NAME');return value.trim();}
export function folders(value:unknown,owner:string):Folder[]{
 if(!uuid.test(owner)||!Array.isArray(value)||value.length>100)throw Error('INVALID_FOLDER_RESPONSE');const seen=new Set<string>();
 return value.map(row=>{if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='id,name,user_id'||typeof row.id!=='string'||!uuid.test(row.id)||seen.has(row.id)||row.user_id!==owner)throw Error('INVALID_FOLDER_RESPONSE');if(folderName(row.name)!==row.name)throw Error('INVALID_FOLDER_RESPONSE');seen.add(row.id);return {id:row.id,user_id:owner,name:row.name};});
}
export function confirmFolder(value:unknown,owner:string,name:string,id?:string){const [f]=folders([value],owner);if(f.name!==name||(id!==undefined&&f.id!==id))throw Error('INVALID_FOLDER_RESPONSE');return f;}
export function prepareMove(owner:string,original:DocumentDetail,target:Folder|null){
 const doc=documentDetail(original,owner);if(doc.source_type!=='native')throw Error('READ_ONLY_DOCUMENT');if(doc.folder_id===undefined)throw Error('INVALID_PRIVATE_RESPONSE');if(doc.revision>=2147483647)throw Error('REVISION_LIMIT');
 const folder_id=target===null?null:folders([target],owner)[0].id;if(folder_id===doc.folder_id)throw Error('NO_CHANGE');
 return {owner,id:doc.id,expectedRevision:doc.revision,patch:{folder_id,revision:doc.revision+1},original:doc};
}
export type MoveRequest=ReturnType<typeof prepareMove>;
export function confirmMove(request:MoveRequest,value:unknown){if(value===null)throw Error('DOCUMENT_CONFLICT');const doc=documentDetail(value,request.owner,request.id);if(doc.source_type!=='native'||doc.revision!==request.patch.revision||doc.folder_id!==request.patch.folder_id||doc.title!==request.original.title||doc.body!==request.original.body)throw Error('INVALID_PRIVATE_RESPONSE');return doc;}
export async function moveNative(owner:string,doc:DocumentDetail,target:Folder|null,write:(r:MoveRequest)=>Promise<unknown>){const request=prepareMove(owner,doc,target);return confirmMove(request,await write(request));}
