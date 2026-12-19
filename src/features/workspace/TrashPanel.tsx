import {useDraftStatus} from './DraftGuard';
import {useEffect,useRef,useState} from 'react';
import {changeDocumentTrash,listTrash} from './client';
import type {TrashDocument} from './trash';

export function TrashPanel({owner,onBack}:{owner:string;onBack:()=>void}){
 const [items,setItems]=useState<TrashDocument[]>([]);
 const [status,setStatus]=useState<'loading'|'ready'|'error'>('loading');
 const [attempt,setAttempt]=useState(0);
 const [pending,setPending]=useState<TrashDocument|null>(null);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 useDraftStatus('trash',false,busy);
 const mounted=useRef(false),writing=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{
  const c=new AbortController();let active=true;setStatus('loading');setItems([]);setPending(null);
  void listTrash(owner,c.signal).then(rows=>{if(active){setItems(rows);setStatus('ready');}}).catch(()=>{if(active)setStatus('error');});
  return()=>{active=false;c.abort();};
 },[owner,attempt]);
 function refresh(){setStatus('loading');setPending(null);setAttempt(n=>n+1);}
 async function change(doc:TrashDocument,action:'restore'|'delete'){
  if(writing.current||status!=='ready'||!items.some(row=>row.id===doc.id&&row.revision===doc.revision))return;
  if(action==='delete'&&(pending?.id!==doc.id||pending.revision!==doc.revision))return;
  writing.current=true;setBusy(true);setPending(null);setMessage('');
  try{
   await changeDocumentTrash(owner,doc,action,action==='delete');
   if(mounted.current)setMessage(action==='restore'?'Документ відновлено.':'Документ остаточно видалено.');
  }catch{
   if(mounted.current)setMessage('Не вдалося підтвердити дію. Перевірте кошик і список документів перед повторною спробою.');
  }finally{
   writing.current=false;
   if(mounted.current){refresh();setBusy(false);}
  }
 }
 return <section className="panel">
  <div className="actions"><button disabled={busy} onClick={onBack}>До моїх документів</button><button disabled={busy} onClick={refresh}>Оновити кошик</button></div>
  <h2>Кошик</h2><p className="muted">Відновлення повертає документ до його папки. Остаточне видалення незворотне.</p>
  {message&&<p role="status">{message}</p>}
  {status==='loading'?<p role="status">Завантаження кошика…</p>:status==='error'?<p role="alert">Не вдалося завантажити кошик. <button disabled={busy} onClick={refresh}>Повторити</button></p>:items.length===0?<p>Кошик порожній.</p>:<ul className="trash-list">{items.map(doc=><li key={doc.id}>
   <strong>{doc.title}</strong><p className="muted small">У кошику з {new Date(doc.archived_at).toLocaleString('uk-UA')}</p>
   <div className="actions"><button disabled={busy||pending!==null} onClick={()=>void change(doc,'restore')}>Відновити</button><button className="trash-danger" disabled={busy||pending!==null} onClick={()=>setPending(doc)}>Видалити остаточно</button></div>
   {pending?.id===doc.id&&<div className="trash-confirm" role="group" aria-label="Підтвердження остаточного видалення"><p role="alert">Остаточно видалити «{doc.title}»? Після цього відновлення неможливе.</p><div className="actions"><button disabled={busy} onClick={()=>setPending(null)}>Скасувати</button><button className="trash-danger" disabled={busy} onClick={()=>void change(doc,'delete')}>Так, видалити назавжди</button></div></div>}
  </li>)}</ul>}
 </section>;
}
