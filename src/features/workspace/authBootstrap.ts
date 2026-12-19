import {supabase} from './client';
import {authRedirect,parseAuthCallback,callbackOutcome} from './authFlow';
const markerKey='qah:recovery-owner';
let marker:string|null=null;
try{marker=sessionStorage.getItem(markerKey);}catch{/* cannot persist recovery, fail closed on callback */}
let notice:'none'|'confirmed'|'error'='none';
export function authNotice(){return notice;}
export function recoveryOwner(){return marker;}
export function clearRecovery(){marker=null;try{sessionStorage.removeItem(markerKey);}catch{/* memory remains authoritative */}}
function markRecovery(owner:string){
 marker=owner;sessionStorage.setItem(markerKey,owner);
}
// Run once before rendering router or private content; URL tokens never reach the router.
export async function bootstrapAuth(){
 const callback=parseAuthCallback(location.href);
 if(callback.kind==='none')return;
 try{
  history.replaceState(null,'',authRedirect(location.href)+'#/workspace');
  if(callback.kind==='error'||!supabase){notice='error';return;}
  // The SDK emits PASSWORD_RECOVERY for a PKCE recovery exchange. Subscribe before exchange.
  let recoveryEventOwner:string|null=null;
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{if(event==='PASSWORD_RECOVERY')recoveryEventOwner=session?.user.id??null;});
  const result=await supabase.auth.exchangeCodeForSession(callback.code,callback.flowId?{flowId:callback.flowId}:undefined).finally(()=>subscription.unsubscribe());
  const {data,error}=result;
  if(error||!data.session||!data.user){notice='error';return;}
  const outcome=callbackOutcome(recoveryEventOwner===data.user.id?'recovery':null,data.user.id);
  if(outcome==='recovery'){
   try{markRecovery(data.user.id);}catch{await supabase.auth.signOut({scope:'local'});notice='error';}
  }else if(outcome==='confirmed'){clearRecovery();notice='confirmed';}
  else{notice='error';await supabase.auth.signOut({scope:'local'});}
 }catch{notice='error';}
}
