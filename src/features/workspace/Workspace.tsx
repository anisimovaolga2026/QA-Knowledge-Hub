import {stageOnly,emailStage,nativeProduction} from '../../app/buildInfo';
import {useEffect,useState,useRef} from 'react';
import type {FormEvent} from 'react';
import {supabase} from './client';
import {Documents} from './Documents';
import {GoogleDocuments} from './GoogleDocuments';
import {LearningPanel} from './LearningPanel';
import {DraftGuard,useDraftRegistry,useDraftStatus,useGuardStatus} from './DraftGuard';
import {canDiscard,preserveVerifiedOwner} from './draftGuard';
import {authRedirect,validNewPassword,recoveryRequired} from './authFlow';
import {authNotice,recoveryOwner,clearRecovery} from './authBootstrap';
type Identity={id:string;email:string};
type AuthState={kind:'checking'}|{kind:'guest'}|{kind:'unavailable'}|{kind:'authenticated';user:Identity};
function useIdentity(){
 const [state,setState]=useState<AuthState>(()=>({kind:supabase?'checking':'unavailable'}));
 useEffect(()=>{const client=supabase;if(!client)return;let alive=true;let version=0;let timer:ReturnType<typeof setTimeout>|undefined;let expected:string|null=null;
  function verify(owner:string){
   const attempt=++version;if(timer)clearTimeout(timer);
   setState(current=>current.kind==='authenticated'&&preserveVerifiedOwner(current.user.id,owner)?current:{kind:'checking'});
   timer=setTimeout(()=>{void client!.auth.getUser().then(({data,error})=>{if(!alive||attempt!==version)return;const u=data.user;if(error||!u||u.id!==owner){setState({kind:'guest'});return;}setState({kind:'authenticated',user:{id:u.id,email:u.email??''}});}).catch(()=>{if(alive&&attempt===version)setState({kind:'guest'});});},0);
  }
  const {data:{subscription}}=client.auth.onAuthStateChange((_event,session)=>{
   expected=session?.user.id??null;
   if(!expected){++version;if(timer)clearTimeout(timer);setState({kind:'guest'});return;}
   verify(expected);
  });
  const revalidate=()=>{if(expected&&document.visibilityState==='visible')verify(expected);};
  window.addEventListener('focus',revalidate);document.addEventListener('visibilitychange',revalidate);
  const interval=setInterval(revalidate,60000);
  return()=>{alive=false;++version;if(timer)clearTimeout(timer);clearInterval(interval);window.removeEventListener('focus',revalidate);document.removeEventListener('visibilitychange',revalidate);subscription.unsubscribe();};
 },[]);return state;
}
function SignIn(){const [mode,setMode]=useState<'login'|'register'|'reset'>('login');const [email,setEmail]=useState('');const [password,setPassword]=useState('');const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');const pending=useRef(false);
 function switchMode(next:typeof mode){if(stageOnly&&!emailStage&&next!=='login')return;setMode(next);setPassword('');setMessage('');}
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!supabase||pending.current)return;if(stageOnly&&!emailStage&&(mode!=='login'||!email.trim().endsWith('@example.invalid'))){setMessage('Тут дозволені лише спеціальні тестові акаунти.');return;}pending.current=true;setBusy(true);setMessage('');try{
  if(mode==='register'){const {error}=await supabase.auth.signUp({email:email.trim(),password,options:{emailRedirectTo:authRedirect(location.href)}});if(error)throw error;setMessage('Якщо реєстрація доступна, перевірте пошту для підтвердження. Натисніть посилання в листі в тому самому браузері.');}
  else if(mode==='reset'){const {error}=await supabase.auth.resetPasswordForEmail(email.trim(),{redirectTo:authRedirect(location.href)});if(error)throw error;setMessage('Якщо відновлення доступне, перевірте пошту. Натисніть посилання в листі в тому самому браузері.');}
  else{const {error}=await supabase.auth.signInWithPassword({email:email.trim(),password});if(error)throw error;}
 }catch{setMessage('Не вдалося виконати дію. Перевірте дані або повторіть пізніше.');}finally{pending.current=false;setBusy(false);setPassword('');}}
 return <section className="panel settings"><h2>{mode==='login'?'Вхід':mode==='register'?'Реєстрація':'Відновлення пароля'}</h2><p className="muted">Персональні матеріали доступні лише після підтвердження особи.</p><form className="workspace-form" onSubmit={submit}><label>Електронна пошта<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label>{mode!=='reset'&&<label>Пароль<input type="password" autoComplete={mode==='register'?'new-password':'current-password'} required minLength={mode==='register'?12:1} maxLength={mode==='register'?128:undefined} value={password} onChange={e=>setPassword(e.target.value)}/></label>}<button className="primary" disabled={busy} type="submit">{busy?'Зачекайте…':mode==='login'?'Увійти':mode==='register'?'Зареєструватися':'Надіслати посилання'}</button>{(!stageOnly||emailStage)&&(mode==='login'?<><button type="button" disabled={busy} onClick={()=>switchMode('register')}>Створити акаунт</button><button type="button" disabled={busy} onClick={()=>switchMode('reset')}>Забули пароль?</button></>:<button type="button" disabled={busy} onClick={()=>switchMode('login')}>Вже маю акаунт</button>)}</form>{message&&<p role="status">{message}</p>}</section>;
}
function Recovery({user,onDone}:{user:Identity;onDone:()=>void}){
 const [password,setPassword]=useState(''),[confirmation,setConfirmation]=useState(''),[busy,setBusy]=useState(false),[changed,setChanged]=useState(false),[message,setMessage]=useState('');const pending=useRef(false);
 async function finish(){if(!supabase)return;const {error}=await supabase.auth.signOut({scope:'global'});if(error)throw error;clearRecovery();onDone();}
 async function submit(e:FormEvent){e.preventDefault();if(!supabase||pending.current||!validNewPassword(password,confirmation))return;pending.current=true;setBusy(true);setMessage('');try{
  const {data,error}=await supabase.auth.getUser();if(error||data.user?.id!==user.id||recoveryOwner()!==user.id)throw Error('AUTH_CHANGED');
  const update=await supabase.auth.updateUser({password});if(update.error||update.data.user?.id!==user.id)throw Error('UPDATE_FAILED');
  setChanged(true);setPassword('');setConfirmation('');await finish();
 }catch{setMessage('Не вдалося завершити дію. Спробуйте ще раз або завершіть сеанс.');}finally{pending.current=false;setBusy(false);}}
 async function leave(){if(pending.current)return;pending.current=true;setBusy(true);try{await finish();}catch{setMessage('Не вдалося завершити сеанс. Повторіть дію.');}finally{pending.current=false;setBusy(false);}}
 return <section className="panel settings recovery-panel"><h2>Новий пароль</h2><p>Приватний простір закрито до завершення відновлення. Використовуйте від 12 до 128 символів.</p>{!changed&&<form className="workspace-form" onSubmit={submit}><label>Новий пароль<input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)}/></label><label>Повторіть пароль<input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={confirmation} onChange={e=>setConfirmation(e.target.value)}/></label>{confirmation&&password!==confirmation&&<p role="status">Паролі не збігаються.</p>}<button className="primary" disabled={busy||!validNewPassword(password,confirmation)}>Змінити пароль</button></form>}{changed&&<p role="status">Пароль змінено. Завершіть сеанс і увійдіть знову.</p>}<button className="recovery-exit" type="button" disabled={busy} onClick={()=>void leave()}>Завершити сеанс</button>{message&&<p role="status">{message}</p>}</section>;
}
function OwnWorkspace({user}:{user:Identity}){const [signingOut,setSigningOut]=useState(false);const [logoutError,setLogoutError]=useState(false);
 const registry=useDraftRegistry(),guardStatus=useGuardStatus();const loggingOut=useRef(false);
 useDraftStatus('logout',false,signingOut);
 async function logout(){if(!supabase||loggingOut.current||!canDiscard(registry.getSnapshot(),()=>window.confirm('Вийти з акаунта без збереження змін?')))return;loggingOut.current=true;setSigningOut(true);setLogoutError(false);try{const {error}=await supabase.auth.signOut({scope:'local'});if(error)throw error;}catch{setLogoutError(true);}finally{loggingOut.current=false;setSigningOut(false);}}
 return <><section className="panel"><h2>Мій акаунт</h2><p>{user.email}</p><button disabled={signingOut||guardStatus==='busy'} onClick={()=>void logout()}>Вийти</button>{logoutError&&<p role="alert">Не вдалося завершити сеанс. Повторіть дію.</p>}</section><div inert={signingOut}><Documents key={user.id} owner={user.id}/>{!stageOnly&&!nativeProduction&&!signingOut&&<GoogleDocuments key={user.id} owner={user.id}/>}<LearningPanel owner={user.id}/></div></>;
}
export function Workspace(){const state=useIdentity();const [notice,setNotice]=useState(authNotice);const [finished,setFinished]=useState(false);return <><h1>Мій простір</h1><p className="muted">Приватні документи та підготовка до співбесід.</p>{notice!=='none'&&<p role="status">{notice==='confirmed'?'Посилання оброблено. Перевірте стан входу.':'Посилання недійсне або прострочене. Запросіть нове посилання та відкрийте його в тому самому браузері.'} <button onClick={()=>setNotice('none')}>Закрити повідомлення</button></p>}{finished&&<p role="status">Сеанс завершено. Увійдіть знову.</p>}{state.kind==='unavailable'?<section className="panel"><h2>Авторизація ще не налаштована</h2><p>Публічна база доступна без акаунта. Приватні дані не завантажуються.</p></section>:state.kind==='checking'?<p role="status">Перевірка сеансу…</p>:state.kind==='guest'?<SignIn/>:recoveryRequired(state.user.id,recoveryOwner())?<Recovery user={state.user} onDone={()=>setFinished(true)}/>:<DraftGuard key={state.user.id}><OwnWorkspace user={state.user}/></DraftGuard>}</>;}
