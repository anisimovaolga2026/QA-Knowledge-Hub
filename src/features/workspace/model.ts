export type SourceType = 'native'|'google';
export type DocumentSummary = {id:string; user_id:string; title:string; source_type:SourceType; revision:number; updated_at:string; folder_id?:string|null};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function authConfig(url:unknown,key:unknown):{url:string;key:string}|null{
 if(typeof url!=='string'||typeof key!=='string'||!/^sb_publishable_[a-zA-Z0-9_-]{10,200}$/.test(key))return null;
 try{const u=new URL(url);if(u.protocol!=='https:'||!/^([a-z0-9-]+)\.supabase\.co$/.test(u.hostname)||u.username||u.password||u.port||u.pathname!=='/'||u.search||u.hash)return null;return {url:u.origin,key};}catch{return null;}
}
export function documentSummaries(value:unknown,owner:string):DocumentSummary[]{
 if(!uuid.test(owner)||!Array.isArray(value)||value.length>100)throw Error('INVALID_PRIVATE_RESPONSE');
 const seen=new Set<string>();return value.map((x:unknown)=>{
  if(!x||typeof x!=='object'||Array.isArray(x))throw Error('INVALID_PRIVATE_RESPONSE');
  const d=x as Record<string,unknown>;
  if(!['id,revision,source_type,title,updated_at,user_id','folder_id,id,revision,source_type,title,updated_at,user_id'].includes(Object.keys(d).sort().join(','))||(Object.hasOwn(d,'folder_id')&&d.folder_id!==null&&(typeof d.folder_id!=='string'||!uuid.test(d.folder_id)))||typeof d.id!=='string'||!uuid.test(d.id)||seen.has(d.id)||d.user_id!==owner||typeof d.title!=='string'||!d.title.trim()||[...d.title].length>250||(d.source_type!=='native'&&d.source_type!=='google')||typeof d.revision!=='number'||!Number.isSafeInteger(d.revision)||d.revision<1||typeof d.updated_at!=='string'||!Number.isFinite(Date.parse(d.updated_at)))throw Error('INVALID_PRIVATE_RESPONSE');
  seen.add(d.id);return {id:d.id,user_id:owner,title:d.title,source_type:d.source_type,revision:d.revision,updated_at:d.updated_at,...(Object.hasOwn(d,'folder_id')?{folder_id:d.folder_id as string|null}:{})};
 });
}

export type DocumentDetail = DocumentSummary & {body:string};
export function nativeDraft(title:unknown,body:unknown):{title:string;body:string}{
 if(typeof title!=='string'||typeof body!=='string'||!title.trim()||[...title.trim()].length>250||[...body].length>100000||title.includes('\u0000')||body.includes('\u0000'))throw Error('INVALID_DRAFT');
 return {title:title.trim(),body};
}
export function documentDetail(value:unknown,owner:string,expectedId?:string):DocumentDetail{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('INVALID_PRIVATE_RESPONSE');
 const {body,...summary}=value as Record<string,unknown>;
 if(typeof body!=='string'||[...body].length>100000||body.includes('\u0000'))throw Error('INVALID_PRIVATE_RESPONSE');
 const [d]=documentSummaries([summary],owner);
 if(expectedId!==undefined&&d.id!==expectedId)throw Error('INVALID_PRIVATE_RESPONSE');
 return {...d,body};
}
