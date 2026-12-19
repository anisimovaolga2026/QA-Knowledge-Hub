import {ContentBlocks} from '../knowledge/Content';
import {useEffect,useRef,useState} from 'react';
import {useDraftRegistry,useGuardStatus} from './DraftGuard';
import {privateGoogleRequest,beginGoogleLink,googleCallbackNotice} from './googlePrivateClient';
import {linkedStatus,linkedDocument} from './googlePrivateModel';
import type {LinkedDocument} from './googlePrivateModel';
import {loadGooglePicker,pickGoogleDoc} from './googlePicker';
export function GoogleDocuments({owner}:{owner:string}){
 const [status,setStatus]=useState<ReturnType<typeof linkedStatus>|null>(null);
 const [selected,setSelected]=useState<LinkedDocument|null>(null);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(()=>googleCallbackNotice(owner));
 const current=useRef<AbortController|null>(null),alive=useRef(false);
 const registry=useDraftRegistry(),guard=useGuardStatus();
 const request=(path:string,signal:AbortSignal,method='GET',body?:object)=>privateGoogleRequest(owner,path,method,body,signal);
 async function refresh(signal:AbortSignal){const value=linkedStatus(await request('/status',signal));signal.throwIfAborted();setStatus(value);}
 async function run(action:(signal:AbortSignal)=>Promise<void>,clearStatus=false){
  if(current.current||!alive.current)return;const controller=new AbortController();current.current=controller;setBusy(true);setSelected(null);if(!clearStatus)setMessage('');if(clearStatus)setStatus(null);
  try{await action(controller.signal);}catch{if(!controller.signal.aborted){setSelected(null);setStatus(null);setMessage('Дія недоступна. Перевірте підключення та доступ до документа.');}}
  finally{if(current.current===controller){current.current=null;if(alive.current)setBusy(false);}}
 }
 useEffect(()=>{alive.current=true;void run(refresh,true);
  const hide=()=>{if(document.visibilityState==='hidden')setSelected(null);};
  document.addEventListener('visibilitychange',hide);
  const interval=setInterval(()=>{if(document.visibilityState==='visible'&&!current.current)void run(refresh,true);},15*60*1000);
  return()=>{alive.current=false;current.current?.abort();current.current=null;clearInterval(interval);document.removeEventListener('visibilitychange',hide);};
 // Owner is additionally keyed by the parent; all operations belong to that mount.
 },[owner]);
 const blocked=busy||guard!=='clean';
 return <section className="panel" aria-label="Google Drive — приватні документи"><h2>Документи Google Drive</h2><p className="muted">Прив’яжіть власний Google Doc для перегляду. Оригінал залишається у Google Drive.</p>
 <div className="actions"><button disabled={busy} onClick={()=>void run(refresh,true)}>Оновити підключення</button>
 {status?.connected===false&&<button className="primary" disabled={blocked} onClick={()=>{if(registry.getSnapshot()==='clean')void run(signal=>beginGoogleLink(owner,signal,()=>registry.getSnapshot()==='clean'));}}>Підключити Google Drive</button>}
 {status?.connected&&<><button className="primary" disabled={blocked} onClick={()=>void run(async signal=>{const api=await loadGooglePicker();signal.throwIfAborted();const raw=await request('/picker',signal,'POST');const id=await pickGoogleDoc(api,raw,signal);if(id===null)return;const doc=linkedDocument(await request('/link',signal,'POST',{documentId:id}));await refresh(signal);if(document.visibilityState==='visible')setSelected(doc);})}>Вибрати Google Doc</button>
 <button disabled={blocked} onClick={()=>{if(!window.confirm('Від’єднати Google Drive і прибрати всі прив’язки? Оригінали не видаляються.'))return;void run(async signal=>{const result=await request('/disconnect',signal,'POST') as {disconnected?:boolean;revocationConfirmed?:boolean};if(result?.disconnected!==true||typeof result.revocationConfirmed!=='boolean')throw Error('INVALID_RESPONSE');await refresh(signal);setMessage(result.revocationConfirmed?'Google Drive від’єднано.':'Прив’язки прибрано. Скасування дозволу Google не підтверджено; перевірте його в акаунті Google.');});}}>Від’єднати Google Drive</button></>}
 </div>{busy&&<p role="status">Зачекайте…</p>}{message&&<p role="status">{message}</p>}
 {status?.connected&&<>{status.links.length===0?<p>Прив’язаних документів немає.</p>:<ul>{status.links.map((link,i)=><li key={link.id}><span>{link.title||'Google Doc '+(i+1)}</span> <button disabled={busy} onClick={()=>void run(async signal=>{const doc=linkedDocument(await request('/links/'+link.id,signal),link.id);signal.throwIfAborted();if(document.visibilityState==='visible')setSelected(doc);})}>Переглянути</button> <button disabled={blocked} onClick={()=>{if(!window.confirm('Відв’язати документ? Оригінал у Google Drive не видаляється.'))return;void run(async signal=>{const result=await request('/links/'+link.id,signal,'DELETE') as {unlinked?:boolean};if(result?.unlinked!==true)throw Error('INVALID_RESPONSE');await refresh(signal);});}}>Відв’язати</button></li>)}</ul>}</>}
 {selected&&<article className="panel"><h3>{selected.title}</h3><p className="muted">Лише читання</p><button onClick={()=>setSelected(null)}>Закрити перегляд</button><div className="article" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{selected.blocks?<ContentBlocks blocks={selected.blocks}/>:selected.body}</div></article>}
 </section>;
}
