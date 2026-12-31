import {stageOnly} from '../../app/buildInfo';
import {useEffect,useRef,useState} from 'react';
import type {FormEvent} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {useKnowledge} from '../knowledge/Content';
import {useDraftStatus} from './DraftGuard';
import {canDiscard} from './draftGuard';
import {learningTopicIds,PROGRESS,progressLabels,topicId,validProgress} from './learning';
import type {Note,NoteSummary,Progress} from './learning';
import {loadLearning,setBookmark,setProgress,readNote,saveNote,deleteNote} from './learningClient';
type Data=Awaited<ReturnType<typeof loadLearning>>;
type Editor={original:Note|null;title:string;body:string;topic:string|null};
const summary=(n:Note):NoteSummary=>({id:n.id,user_id:n.user_id,topic_id:n.topic_id,title:n.title,revision:n.revision,updated_at:n.updated_at});
export function LearningPanel({owner}:{owner:string}){
 const {topics,synthetic}=useKnowledge();const [params]=useSearchParams();const initial=params.get('topic');
 const [selected,setSelected]=useState(initial&&topicId(initial)?initial:'');const [data,setData]=useState<Data|null>(null);const [editor,setEditor]=useState<Editor|null>(null);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');const active=useRef<AbortController|null>(null);
 const dirty=!!editor&&(editor.title!==(editor.original?.title??'')||editor.body!==(editor.original?.body??'')||(!editor.original&&editor.topic!==null));
 const registry=useDraftStatus('learning',dirty,busy);
 async function run(action:(signal:AbortSignal)=>Promise<void>,isWrite=false){if(active.current)return;const c=new AbortController();active.current=c;setBusy(true);if(isWrite)registry.set('learning','busy');setMessage('');
  try{await action(c.signal);}catch{if(!c.signal.aborted)setMessage('Не вдалося виконати дію. Дані не підтверджено. Оновіть список перед повторною спробою. Якщо є чернетка, вона залишається на екрані.');}
  finally{if(active.current===c){active.current=null;setBusy(false);if(isWrite)registry.set('learning',dirty?'dirty':'clean');}}
 }
 const reload=(signal:AbortSignal)=>{setData(null);return loadLearning(owner,signal).then(v=>{signal.throwIfAborted();setData(v);});};
 useEffect(()=>{void run(reload);return()=>{active.current?.abort();active.current=null;};},[owner]);
 const byId=new Map(topics.map(t=>[t.id,t]));const available=synthetic&&!stageOnly?[]:topics;
 const ids=learningTopicIds(available.map(t=>t.id),data?[...data.bookmarks.map(b=>b.topic_id),...data.progress.map(p=>p.topic_id),...data.notes.flatMap(n=>n.topic_id?[n.topic_id]:[])]:[]);
 const effective=ids.includes(selected)?selected:'';
 const current=available.find(t=>t.id===effective);
 const marked=data?.bookmarks.find(b=>b.topic_id===effective);
 const progress=data?.progress.find(p=>p.topic_id===effective);
 const caption=(id:string)=>(!synthetic||stageOnly)&&byId.has(id)?byId.get(id)!.title:'Недоступна тема ('+id+')';
 function discard(){return canDiscard(busy?'busy':dirty?'dirty':'clean',()=>window.confirm('Відкинути незбережену нотатку?'));}
 function openNote(n:NoteSummary){if(!discard())return;void run(async signal=>{const v=await readNote(owner,n,signal);signal.throwIfAborted();setEditor({original:v,title:v.title,body:v.body,topic:v.topic_id});});}
 function create(){if(discard())setEditor({original:null,title:'',body:'',topic:current?.id??null});}
 function save(e:FormEvent){e.preventDefault();if(!editor||busy||!editor.title.trim())return;const snapshot=editor;void run(async signal=>{const n=await saveNote(owner,snapshot.title,snapshot.body,snapshot.topic,snapshot.original,signal);signal.throwIfAborted();setEditor({original:n,title:n.title,body:n.body,topic:n.topic_id});setData(d=>d?{...d,notes:[summary(n),...d.notes.filter(x=>x.id!==n.id)]}:d);setMessage('Нотатку збережено.');},true);}
 function remove(){if(!editor?.original||dirty||busy||!window.confirm('Остаточно видалити цю нотатку? Відновлення неможливе.'))return;const n=editor.original;void run(async signal=>{await deleteNote(owner,n,true,signal);signal.throwIfAborted();setEditor(null);setData(d=>d?{...d,notes:d.notes.filter(x=>x.id!==n.id)}:d);setMessage('Нотатку видалено.');},true);}
 return <section className="panel" aria-label="Навчання"><h2>Моє навчання</h2>
 <div className="actions"><button disabled={busy} onClick={()=>void run(reload)}>Оновити навчання</button><button disabled={busy||!data||data.notes.length>=200} onClick={create}>Нова нотатка</button></div>
 {busy&&<p role="status">Завантаження навчання…</p>}{message&&<p role="status">{message}</p>}
 {data&&<><div className="stats"><div><strong>{data.bookmarks.length}</strong><p>Закладки</p></div><div><strong>{available.filter(t=>data.progress.some(p=>p.topic_id===t.id&&p.status==='interview_ready')).length}/{available.length}</strong><p>Готові теми</p></div><div><strong>{data.notes.length}</strong><p>Нотатки</p></div></div>
 <label>Тема навчання<select disabled={busy} value={effective} onChange={e=>setSelected(e.target.value)}><option value="">Виберіть тему</option>{ids.map(id=><option key={id} value={id}>{caption(id)}</option>)}</select></label>
 {effective&&<div className="actions">{current&&<Link to={'/knowledge/topic/'+current.slug}>Відкрити тему</Link>}{(current||marked)&&<button disabled={busy||!marked&&data.bookmarks.length>=200} aria-pressed={!!marked} onClick={()=>void run(async signal=>{const b=await setBookmark(owner,effective,marked,signal);signal.throwIfAborted();setData(d=>d?{...d,bookmarks:[...d.bookmarks.filter(x=>x.topic_id!==effective),...(b?[b]:[])]}:d);},true)}>{marked?'Прибрати закладку':'Додати закладку'}</button>}
 {(current||progress)&&<label>Статус навчання<select disabled={busy||!progress&&data.progress.length>=200} value={progress?.status??'not_started'} onChange={e=>{const value=e.target.value as Progress;if(!validProgress(value))return;void run(async signal=>{const p=await setProgress(owner,effective,value,progress,signal);signal.throwIfAborted();setData(d=>d?{...d,progress:[...d.progress.filter(x=>x.topic_id!==effective),p]}:d);},true);}}>{PROGRESS.map(s=><option key={s} value={s}>{progressLabels[s]}</option>)}</select></label>}</div>}
 <h3>Мої закладки</h3>{data.bookmarks.length?<ul>{data.bookmarks.map(b=><li key={b.topic_id}><button disabled={busy} onClick={()=>setSelected(b.topic_id)}>{caption(b.topic_id)}</button></li>)}</ul>:<p className="muted">Закладок немає.</p>}
 <h3>Мій прогрес</h3>{data.progress.length?<ul>{data.progress.map(p=><li key={p.topic_id}><button disabled={busy} onClick={()=>setSelected(p.topic_id)}>{caption(p.topic_id)}</button> — {progressLabels[p.status]}</li>)}</ul>:<p className="muted">Прогрес ще не зафіксовано.</p>}
 <h3>Мої нотатки</h3>{data.notes.length?<ul>{data.notes.map(n=><li key={n.id}><button disabled={busy} onClick={()=>openNote(n)}>{n.title}</button> {n.topic_id&&<span className="muted">{caption(n.topic_id)}</span>}</li>)}</ul>:<p className="muted">Нотаток немає.</p>}
 </>}
 {editor&&<form className="workspace-form" onSubmit={save}><h3>{editor.original?'Редагування нотатки':'Нова нотатка'}</h3>
 {!editor.original?<label>Прив’язка нотатки<select disabled={busy} value={editor.topic??''} onChange={e=>setEditor({...editor,topic:e.target.value||null})}><option value="">Без теми</option>{available.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select></label>:<p className="muted">{editor.topic?caption(editor.topic):'Без теми'}</p>}
 <label>Назва нотатки<input required maxLength={250} disabled={busy} value={editor.title} onChange={e=>setEditor({...editor,title:e.target.value})}/></label>
 <label>Текст нотатки<textarea rows={6} maxLength={100000} disabled={busy} value={editor.body} onChange={e=>setEditor({...editor,body:e.target.value})}/></label>
 <div className="actions"><button className="primary" disabled={busy||!editor.title.trim()||!!editor.original&&!dirty} type="submit">Зберегти нотатку</button><button type="button" disabled={busy} onClick={()=>{if(discard())setEditor(null);}}>Закрити нотатку</button>{editor.original&&<button type="button" disabled={busy||dirty} onClick={remove}>Видалити нотатку</button>}</div></form>}
 </section>;
}
