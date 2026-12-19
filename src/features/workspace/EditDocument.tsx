import {useDraftStatus} from './DraftGuard';
import {documentDirty,canDiscard} from './draftGuard';
import {BodyEditor} from './FormattedBody';
import {useEffect,useRef,useState} from 'react';
import type {FormEvent} from 'react';
import type {DocumentDetail} from './model';
import {updateDocument} from './client';

export function EditDocument({owner,original,onSaved,onCancel}:{owner:string;original:DocumentDetail;onSaved:(doc:DocumentDetail)=>void;onCancel:()=>void}){
 const [title,setTitle]=useState(original.title);const [body,setBody]=useState(original.body);
 const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [conflict,setConflict]=useState(false);
 const alive=useRef(false);const writing=useRef(false);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const dirty=documentDirty(title,body,original);const registry=useDraftStatus('edit',dirty,busy);
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(writing.current||conflict||!dirty)return;
  writing.current=true;setBusy(true);setError('');
  try{const saved=await updateDocument(owner,original,title,body);if(alive.current)onSaved(saved);}
  catch(err){if(alive.current){const code=err instanceof Error?err.message:'';
   if(code==='DOCUMENT_CONFLICT'){setConflict(true);setError('Документ змінився або більше недоступний. Ваш текст залишився в редакторі. Скопіюйте зміни перед виходом та повторно відкрийте документ.');}
   else if(code==='INVALID_DRAFT'){setError('Перевірте назву та довжину тексту.');}
   else{setError('Не вдалося підтвердити збереження. Чернетка залишилася в редакторі. Перед повторною спробою врахуйте, що попередній запит міг зберегти зміни.');}
  }}finally{writing.current=false;if(alive.current)setBusy(false);}
 }
 return <form className="workspace-form" onSubmit={submit}><h3>Редагувати документ</h3><p className="muted">Версія {original.revision}{dirty&&' · Незбережені зміни'}</p><label>Назва<input required maxLength={250} value={title} disabled={busy} onChange={e=>setTitle(e.target.value)}/></label><BodyEditor body={body} onChange={setBody} disabled={busy} rows={12}/>{error&&<p role="alert">{error}</p>}<div className="actions"><button className="primary" type="submit" disabled={busy||conflict||!dirty||!title.trim()}>{busy?'Збереження…':'Зберегти зміни'}</button><button type="button" disabled={busy} onClick={()=>{if(canDiscard(registry.get('edit'),()=>window.confirm('Скасувати незбережені зміни?')))onCancel();}}>Скасувати</button></div></form>;
}
