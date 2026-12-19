import {useRef,useState} from 'react';
import {blocks,inline,decodeBody,encodeBody,escapePlain,insertFormat,FORMAT_HEADER,BODY_LIMIT} from './format';
import type {FormatAction} from './format';
function InlineText({text}:{text:string}){return <>{inline(text).map((s,i)=>s.kind==='bold'?<strong key={i}>{s.text}</strong>:s.kind==='italic'?<em key={i}>{s.text}</em>:s.kind==='code'?<code key={i}>{s.text}</code>:<span key={i}>{s.text}</span>)}</>;}
export function FormattedBody({body,allowFormatting=true}:{body:string;allowFormatting?:boolean}){
 const decoded=allowFormatting?decodeBody(body):{format:'plain',text:body};
 if(!decoded.text)return <p className="muted">Документ порожній.</p>;
 if(decoded.format==='plain')return <div className="document-body">{decoded.text}</div>;
 return <div className="article formatted-body">{blocks(decoded.text).map((b,i)=>{
  if(b.kind==='heading'){const Heading=b.level===2?'h2':b.level===3?'h3':'h4';return <Heading key={i}><InlineText text={b.text}/></Heading>;}
  if(b.kind==='paragraph')return <p key={i}><InlineText text={b.text}/></p>;
  if(b.kind==='code')return <pre key={i}><code>{b.text}</code></pre>;
  if(b.kind==='list'){const items=b.items.map((item,j)=><li key={j}><InlineText text={item}/></li>);return b.ordered?<ol key={i} start={b.start}>{items}</ol>:<ul key={i}>{items}</ul>;}
  return <div key={i} className="table-scroll"><table><thead><tr>{b.header.map((c,j)=><th key={j} scope="col"><InlineText text={c}/></th>)}</tr></thead><tbody>{b.rows.map((r,j)=><tr key={j}>{r.map((c,k)=><td key={k}><InlineText text={c}/></td>)}</tr>)}</tbody></table></div>;
 })}</div>;
}
const actions:readonly [FormatAction,string][]=[['heading','Заголовок'],['bold','Жирний'],['italic','Курсив'],['list','Список'],['ordered','Нумерація'],['code','Код'],['table','Таблиця']];
export function BodyEditor({body,onChange,disabled=false,rows=8}:{body:string;onChange:(body:string)=>void;disabled?:boolean;rows?:number}){
 const {format,text}=decodeBody(body);const field=useRef<HTMLTextAreaElement>(null);const [preview,setPreview]=useState(false);const [error,setError]=useState('');
 function change(next:string){try{onChange(encodeBody(format,next));setError('');}catch{setError('Перевищено обмеження довжини або недопустимий формат.');}}
 function enable(){try{onChange(encodeBody('markdown',escapePlain(text)));setError('');}catch{setError('Документ завеликий для перетворення без втрати тексту.');}}
 function apply(action:FormatAction){const el=field.current;if(!el)return;try{const next=insertFormat(text,el.selectionStart,el.selectionEnd,action);onChange(encodeBody('markdown',next.text));setError('');requestAnimationFrame(()=>{el.focus();el.setSelectionRange(next.caret,next.caret);});}catch{setError('Недостатньо місця для форматування.');}}
 return <div className="body-editor"><div className="actions" role="group" aria-label="Формат документа">{format==='plain'?<button type="button" disabled={disabled} onClick={enable}>Увімкнути форматування</button>:<><span className="muted small">Markdown (базовий формат)</span><button type="button" aria-pressed={preview} onClick={()=>setPreview(p=>!p)}>{preview?'Повернутись до редагування':'Попередній перегляд'}</button></>}</div>{format==='markdown'&&!preview&&<div className="actions" role="group" aria-label="Форматування тексту">{actions.map(([a,label])=><button key={a} type="button" disabled={disabled} onClick={()=>apply(a)}>{label}</button>)}</div>}{preview&&format==='markdown'?<section aria-label="Попередній перегляд" className="format-preview"><FormattedBody body={body}/></section>:<label>Текст<textarea ref={field} rows={rows} maxLength={BODY_LIMIT-(format==='markdown'?FORMAT_HEADER.length:0)} disabled={disabled} value={text} onChange={e=>change(e.target.value)}/></label>}{error&&<p role="alert">{error}</p>}</div>;
}
