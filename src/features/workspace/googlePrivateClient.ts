import {supabase} from './client';
import {recoveryOwner} from './authBootstrap';
import {authorizationUrl,parseGoogleCallback,GOOGLE_CALLBACK_PATH} from './googlePrivateModel';
const pendingKey='qah:google-link-owner';
let callbackMessage='',callbackOwner='';
export const googleCallbackNotice=(owner:string)=>callbackOwner===owner?callbackMessage:'';
async function bearer(owner:string){
 if(!supabase||recoveryOwner()===owner)throw Error('UNAUTHORIZED');
 const {data,error}=await supabase.auth.getUser();if(error||data.user?.id!==owner)throw Error('UNAUTHORIZED');
 const session=await supabase.auth.getSession();if(session.error||session.data.session?.user.id!==owner)throw Error('UNAUTHORIZED');return session.data.session.access_token;
}
export async function privateGoogleRequest(owner:string,path:string,method='GET',body?:object,signal?:AbortSignal):Promise<unknown>{
 // Same origin only. Never persist/forward the QA Hub bearer to Google.
 if(!/^\/(status|start|complete|picker|link|disconnect|links\/[0-9a-f-]{36})$/.test(path))throw Error('INVALID_ROUTE');
 const token=await bearer(owner);signal?.throwIfAborted();
 const timeout=AbortSignal.timeout(20000);const r=await fetch('/api/private-google'+path,{method,headers:{Authorization:'Bearer '+token,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),credentials:'omit',cache:'no-store',redirect:'error',signal:signal?AbortSignal.any([signal,timeout]):timeout});
 if(!r.ok)throw Error('PRIVATE_GOOGLE_UNAVAILABLE');return r.json();
}
export async function beginGoogleLink(owner:string,signal?:AbortSignal,canNavigate=()=>true){
 const url=authorizationUrl(await privateGoogleRequest(owner,'/start','POST',undefined,signal),location.origin);
 signal?.throwIfAborted();if(!canNavigate())throw Error('UNSAVED_CHANGES');sessionStorage.setItem(pendingKey,JSON.stringify({owner,state:new URL(url).searchParams.get('state')}));location.assign(url);
}
export async function bootstrapGoogleCallback():Promise<boolean>{
 if(location.pathname!==GOOGLE_CALLBACK_PATH)return false;
 const result=parseGoogleCallback(location.href);
 history.replaceState(null,'',location.origin+'/#/workspace');
 try{
  const raw=sessionStorage.getItem(pendingKey);sessionStorage.removeItem(pendingKey);const pending=JSON.parse(raw??'null');if(typeof pending?.owner==='string')callbackOwner=pending.owner;
  if(!result||result.kind!=='code'||!pending||pending.state!==result.state||typeof pending.owner!=='string')throw Error('INVALID_CALLBACK');
  const response=await privateGoogleRequest(pending.owner,'/complete','POST',{code:result.code,state:result.state});
  if(!response||typeof response!=='object'||(response as {connected?:boolean}).connected!==true)throw Error('INVALID_RESPONSE');
  callbackOwner=pending.owner;callbackMessage='Google Drive підключено.';
 }catch{callbackMessage='Не вдалося підключити Google Drive. Запросіть нове підключення в цій вкладці.';}
 return true;
}
