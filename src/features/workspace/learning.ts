export const PROGRESS=['not_started','learning','review','known','interview_ready'] as const;
export type Progress=typeof PROGRESS[number];
export const progressLabels:Record<Progress,string>={not_started:'Не розпочато',learning:'Вивчаю',review:'Повторити',known:'Знаю',interview_ready:'Готова до співбесіди'};
export const topicId=(v:unknown):v is string=>typeof v==='string'&&/^[a-z0-9][a-z0-9_-]{0,159}$/.test(v);
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export const validProgress=(v:unknown):v is Progress=>typeof v==='string'&&(PROGRESS as readonly string[]).includes(v);
const fail=()=>{throw Error('INVALID_LEARNING_RESPONSE');};
function row(v:unknown,owner:string,keys:string[]){if(!uuid(owner)||!v||typeof v!=='object'||Array.isArray(v))return fail();const r=v as Record<string,unknown>;if(r.user_id!==owner||Object.keys(r).length!==keys.length||!keys.every(k=>Object.hasOwn(r,k)))return fail();return r;}
function list<T>(v:unknown,parse:(x:unknown)=>T,key:(x:T)=>string){if(!Array.isArray(v)||v.length>200)return fail();const result=v.map(parse);if(new Set(result.map(key)).size!==result.length)return fail();return result;}
const date=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v));
export type Bookmark={user_id:string;topic_id:string;created_at:string};
export type ProgressRow={user_id:string;topic_id:string;status:Progress;updated_at:string};
export type NoteSummary={id:string;user_id:string;topic_id:string|null;title:string;revision:number;updated_at:string};
export type Note=NoteSummary & {body:string};
export function bookmark(v:unknown,owner:string):Bookmark{const r=row(v,owner,['user_id','topic_id','created_at']);if(!topicId(r.topic_id)||!date(r.created_at))return fail();return {user_id:owner,topic_id:r.topic_id,created_at:r.created_at};}
export function progress(v:unknown,owner:string):ProgressRow{const r=row(v,owner,['user_id','topic_id','status','updated_at']);if(!topicId(r.topic_id)||!validProgress(r.status)||!date(r.updated_at))return fail();return {user_id:owner,topic_id:r.topic_id,status:r.status,updated_at:r.updated_at};}
export function noteSummary(v:unknown,owner:string):NoteSummary{const r=row(v,owner,['id','user_id','topic_id','title','revision','updated_at']);if(!uuid(r.id)||r.topic_id!==null&&!topicId(r.topic_id)||typeof r.title!=='string'||!r.title.trim()||[...r.title].length>250||r.title.includes('\0')||typeof r.revision!=='number'||!Number.isSafeInteger(r.revision)||r.revision<1||!date(r.updated_at))return fail();return {id:r.id,user_id:owner,topic_id:r.topic_id,title:r.title,revision:r.revision,updated_at:r.updated_at};}
export function note(v:unknown,owner:string):Note{const r=row(v,owner,['id','user_id','topic_id','title','revision','updated_at','body']);const {body,...summary}=r;if(typeof body!=='string'||[...body].length>100000||body.includes('\0'))return fail();return {...noteSummary(summary,owner),body};}
export const bookmarks=(v:unknown,owner:string)=>list(v,x=>bookmark(x,owner),x=>x.topic_id);
export const progresses=(v:unknown,owner:string)=>list(v,x=>progress(x,owner),x=>x.topic_id);
export const notes=(v:unknown,owner:string)=>list(v,x=>noteSummary(x,owner),x=>x.id);
export function noteDraft(title:string,body:string,topic:string|null){if(!title.trim()||[...title.trim()].length>250||[...body].length>100000||title.includes('\0')||body.includes('\0')||topic!==null&&!topicId(topic))throw Error('INVALID_NOTE');return {title:title.trim(),body,topic_id:topic};}
export function one<T>(value:unknown,parse:(x:unknown)=>T):T{if(!Array.isArray(value)||value.length!==1)throw Error('LEARNING_CONFLICT');return parse(value[0]);}
export function confirmNote(v:unknown,owner:string,expected:{title:string;body:string;topic_id:string|null;id?:string;revision:number}){const n=one(v,x=>note(x,owner));if(n.title!==expected.title||n.body!==expected.body||n.topic_id!==expected.topic_id||n.revision!==expected.revision||expected.id!==undefined&&n.id!==expected.id)return fail();return n;}
export function learningTopicIds(published:readonly string[],saved:readonly string[]){return [...new Set([...published,...saved])];}
