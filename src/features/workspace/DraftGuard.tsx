import {createContext,useCallback,useContext,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react';
import type {ReactNode} from 'react';
import {useBlocker} from 'react-router-dom';
import {createDraftRegistry,draftStatus,warnBeforeUnload} from './draftGuard';
import type {DraftRegistry} from './draftGuard';
const Context=createContext<DraftRegistry|null>(null);
export function useDraftRegistry(){const registry=useContext(Context);if(!registry)throw Error('DRAFT_GUARD_UNAVAILABLE');return registry;}
export function useDraftStatus(key:string,dirty:boolean,busy:boolean){
 const registry=useDraftRegistry();const status=draftStatus(dirty,busy);
 useLayoutEffect(()=>{registry.set(key,status);},[registry,key,status]);
 useLayoutEffect(()=>()=>registry.remove(key),[registry,key]);
 return registry;
}
export function useGuardStatus(){const registry=useDraftRegistry();return useSyncExternalStore(registry.subscribe,registry.getSnapshot,registry.getSnapshot);}
function NavigationGuard(){
 const registry=useDraftRegistry(),status=useGuardStatus();
 const shouldBlock=useCallback(()=>registry.getSnapshot()!=='clean',[registry]);
 const blocker=useBlocker(shouldBlock);
 const dialog=useRef<HTMLDialogElement>(null);
 useLayoutEffect(()=>{
  if(status==='clean')return;
  const listener=(e:BeforeUnloadEvent)=>warnBeforeUnload(e,registry.getSnapshot());
  window.addEventListener('beforeunload',listener);
  return()=>window.removeEventListener('beforeunload',listener);
 },[registry,status]);
 const blocked=blocker.state==='blocked';
 useLayoutEffect(()=>{
  const el=dialog.current;if(!blocked||!el)return;
  if(!el.open)el.showModal();
  return()=>{if(el.open)el.close();};
 },[blocked]);
 if(blocker.state!=='blocked')return null;
 return <dialog ref={dialog} className="draft-dialog" aria-labelledby="draft-dialog-title" onCancel={e=>{e.preventDefault();blocker.reset();}}>
  <h2 id="draft-dialog-title">{status==='busy'?'Зачекайте завершення запису':status==='dirty'?'Незбережені зміни':'Запис завершено'}</h2>
  <p>{status==='busy'?'Зараз виконується запис. Перехід буде доступний після його завершення.':status==='dirty'?'Якщо перейти зараз, незбережені зміни буде втрачено.':'Можна продовжити перехід або залишитися тут.'}</p>
  <div className="actions"><button autoFocus onClick={()=>blocker.reset()}>Залишитися</button><button disabled={status==='busy'} onClick={()=>{if(registry.getSnapshot()!=='busy')blocker.proceed();}}>{status==='dirty'?'Перейти без збереження':'Перейти'}</button></div>
 </dialog>;
}
export function DraftGuard({children}:{children:ReactNode}){
 const [registry]=useState(createDraftRegistry);
 return <Context.Provider value={registry}><NavigationGuard/>{children}</Context.Provider>;
}
