import {supabase} from './client';
import {authConfig} from './model';
import {bookmark,bookmarks,progress,progresses,note,notes,noteDraft,confirmNote,one,topicId,validProgress} from './learning';
import type {Bookmark,Progress,ProgressRow,Note,NoteSummary} from './learning';
const env=(import.meta as ImportMeta & {env:{VITE_SUPABASE_URL?:string;VITE_SUPABASE_PUBLISHABLE_KEY?:string}}).env;
const config=authConfig(env.VITE_SUPABASE_URL,env.VITE_SUPABASE_PUBLISHABLE_KEY);
const bCols='user_id,topic_id,created_at',pCols='user_id,topic_id,status,updated_at',nCols='id,user_id,topic_id,title,revision,updated_at',full=nCols+',body';
type Table='bookmarks'|'topic_progress'|'personal_notes';
async function request(owner:string,table:Table,query:Record<string,string>,signal:AbortSignal,method='GET',body?:object){
 if(!config||!supabase)throw Error('AUTH_UNAVAILABLE');
 // Pin one verified owner bearer to the actual request, including inserts that use auth.uid() default.
 const session=await supabase.auth.getSession();const token=session.data.session?.access_token;if(session.error||!token||session.data.session?.user.id!==owner)throw Error('AUTH_CHANGED');
 const verified=await supabase.auth.getUser(token);if(verified.error||verified.data.user?.id!==owner)throw Error('AUTH_CHANGED');
 signal.throwIfAborted();
 const u=new URL('/rest/v1/'+table,config.url);u.search=new URLSearchParams(query).toString();
 const r=await fetch(u,{method,headers:{apikey:config.key,Authorization:'Bearer '+token,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{}),...(method!=='GET'?{Prefer:'return=representation'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(20000)])});
 if(!r.ok)throw Error(r.status===409?'LEARNING_CONFLICT':'LEARNING_REQUEST_FAILED');const value=await r.json();signal.throwIfAborted();return value;
}
const owned=(owner:string,select:string)=>({user_id:'eq.'+owner,select});
export async function loadLearning(owner:string,signal:AbortSignal){
 const [b,p,n]=await Promise.all([request(owner,'bookmarks',{...owned(owner,bCols),order:'topic_id',limit:'201'},signal),request(owner,'topic_progress',{...owned(owner,pCols),order:'topic_id',limit:'201'},signal),request(owner,'personal_notes',{...owned(owner,nCols),order:'updated_at.desc,id',limit:'201'},signal)]);return {bookmarks:bookmarks(b,owner),progress:progresses(p,owner),notes:notes(n,owner)};
}
export async function setBookmark(owner:string,id:string,previous:Bookmark|undefined,signal:AbortSignal){if(!topicId(id)||previous&&(previous.user_id!==owner||previous.topic_id!==id))throw Error('INVALID_TOPIC');
 const v=previous?await request(owner,'bookmarks',{...owned(owner,bCols),topic_id:'eq.'+id},signal,'DELETE'):await request(owner,'bookmarks',{select:bCols},signal,'POST',{topic_id:id});
 const b=one(v,x=>bookmark(x,owner));if(b.topic_id!==id)throw Error('INVALID_LEARNING_RESPONSE');return previous?null:b;
}
export async function setProgress(owner:string,id:string,status:Progress,previous:ProgressRow|undefined,signal:AbortSignal){if(!topicId(id)||!validProgress(status)||previous&&(previous.user_id!==owner||previous.topic_id!==id))throw Error('INVALID_TOPIC');
 const v=previous?await request(owner,'topic_progress',{...owned(owner,pCols),topic_id:'eq.'+id,status:'eq.'+previous.status,updated_at:'eq.'+previous.updated_at},signal,'PATCH',{status}):await request(owner,'topic_progress',{select:pCols},signal,'POST',{topic_id:id,status});
 const p=one(v,x=>progress(x,owner));if(p.topic_id!==id||p.status!==status)throw Error('INVALID_LEARNING_RESPONSE');return p;
}
export async function readNote(owner:string,summary:NoteSummary,signal:AbortSignal){if(summary.user_id!==owner)throw Error('AUTH_CHANGED');const n=one(await request(owner,'personal_notes',{...owned(owner,full),id:'eq.'+summary.id},signal),x=>note(x,owner));if(n.id!==summary.id||n.topic_id!==summary.topic_id)throw Error('INVALID_LEARNING_RESPONSE');return n;}
export async function saveNote(owner:string,title:string,body:string,topic:string|null,original:Note|null,signal:AbortSignal){const d=noteDraft(title,body,topic);if(original&&(original.user_id!==owner||original.topic_id!==topic))throw Error('AUTH_CHANGED');
 const v=original?await request(owner,'personal_notes',{...owned(owner,full),id:'eq.'+original.id,revision:'eq.'+original.revision},signal,'PATCH',{title:d.title,body:d.body,revision:original.revision+1}):await request(owner,'personal_notes',{select:full},signal,'POST',d);
 return confirmNote(v,owner,{...d,revision:original?original.revision+1:1,...(original?{id:original.id}:{})});
}
export async function deleteNote(owner:string,n:Note,confirmed:boolean,signal:AbortSignal){if(!confirmed||n.user_id!==owner)throw Error('DELETE_NOT_CONFIRMED');const deleted=one(await request(owner,'personal_notes',{...owned(owner,nCols),id:'eq.'+n.id,revision:'eq.'+n.revision},signal,'DELETE'),x=>notes([x],owner)[0]);if(deleted.id!==n.id||deleted.revision!==n.revision)throw Error('INVALID_LEARNING_RESPONSE');}
