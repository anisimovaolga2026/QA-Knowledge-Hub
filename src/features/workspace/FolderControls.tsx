import {useDraftStatus} from './DraftGuard';
import {canDiscard,folderDirty} from './draftGuard';
import {useRef,useState,useEffect} from 'react';
import type {FormEvent} from 'react';
import type {Folder} from './folders';
import {createFolder,renameFolder} from './client';
export function FolderControls({owner,items,disabled,onChanged}:{owner:string;items:Folder[];disabled:boolean;onChanged:()=>void}){
 const [name,setName]=useState('');const [editing,setEditing]=useState<Folder|null>(null);const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');const writing=useRef(false);const alive=useRef(false);
 const dirty=folderDirty(name,editing?.name??'');const registry=useDraftStatus('folder',dirty,busy);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();if(disabled||writing.current)return;writing.current=true;setBusy(true);setMessage('');try{if(editing)await renameFolder(owner,editing,name);else await createFolder(owner,name);if(alive.current){setName('');setEditing(null);setMessage('Папку збережено.');onChanged();}}catch{if(alive.current)setMessage('Не вдалося підтвердити зміну папки. Оновіть список перед повторною спробою.');}finally{writing.current=false;if(alive.current)setBusy(false);}}
 return <section className="panel"><h2>Мої папки</h2><ul>{items.map(f=><li key={f.id}>{f.name} <button disabled={disabled||busy} onClick={()=>{if(!canDiscard(registry.get('folder'),()=>window.confirm('Скасувати незбережену назву папки?')))return;setEditing(f);setName(f.name);setMessage('');}}>Перейменувати</button></li>)}</ul><form className="workspace-form" onSubmit={submit}><label>{editing?'Нова назва папки':'Назва нової папки'}<input required maxLength={250} value={name} onChange={e=>setName(e.target.value)} disabled={disabled||busy}/></label><div className="actions"><button type="submit" disabled={disabled||busy||!name.trim()}>{editing?'Зберегти назву':'Створити папку'}</button>{editing&&<button type="button" disabled={busy||disabled} onClick={()=>{if(canDiscard(registry.get('folder'),()=>window.confirm('Скасувати незбережену назву папки?'))){setEditing(null);setName('');}}}>Скасувати</button>}</div></form>{message&&<p role="status">{message}</p>}</section>;
}
