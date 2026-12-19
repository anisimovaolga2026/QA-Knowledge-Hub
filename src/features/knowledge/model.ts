export type RichRun={kind:'text';text:string;marks:('bold'|'italic'|'underline'|'strike'|'code')[];url:string|null}|{kind:'image';alt:string;data:string};
export type RichItem={depth:number;label:string;runs:RichRun[]};
export type Block =
  | {type:'paragraph'|'heading'|'formula';text:string}
  | {type:'code';text:string;language:string}
  | {type:'list';items:string[];ordered:boolean}
  | {type:'table';headers:string[];rows:string[][]}
  | {type:'link';text:string;url:string}
  | {type:'image';url:string;alt:string}
  | {type:'rich-paragraph';level:number;runs:RichRun[]}
  | {type:'rich-list';items:RichItem[]}
  | {type:'rich-table';rows:RichRun[][][]}
  | {type:'question';prompt:string;answer:string};
export type Topic={id:string;slug:string;title:string;summary:string;blocks:Block[];keywords:string[]};
export type Category={slug:string;title:string;description:string;topics:Topic[]};
export type GlossaryEntry={term:string;definition:string;topic:string};
export type Snapshot={schemaVersion:1;visibility:'public';revision:string;synthetic:boolean;categories:Category[];glossary:GlossaryEntry[]};
export type IndexedTopic=Topic & {category:string;categoryTitle:string};
export const emptySnapshot:Snapshot={schemaVersion:1,visibility:'public',revision:'empty',synthetic:false,categories:[],glossary:[]};
export function indexTopics(data:Snapshot):IndexedTopic[]{return data.categories.flatMap(c=>c.topics.map(t=>({...t,category:c.slug,categoryTitle:c.title})));}
export function normalize(s:string){return s.normalize('NFKC').toLocaleLowerCase('uk').replace(/[’‘ʼ]/g,"'").trim();}
export function runText(runs:RichRun[]){return runs.map(r=>r.kind==='text'?r.text:r.alt).join('');}
export function blockText(b:Block):string{switch(b.type){case 'rich-paragraph':return runText(b.runs);case 'rich-list':return b.items.map(i=>runText(i.runs)).join(' ');case 'rich-table':return b.rows.flat().map(runText).join(' ');case 'list':return b.items.join(' ');case 'table':return [...b.headers,...b.rows.flat()].join(' ');case 'question':return `${b.prompt} ${b.answer}`;case 'image':return b.alt;default:return b.text;}}
export function search(data:Snapshot,q:string){const words=normalize(q).split(/\s+/).filter(Boolean);return words.length?indexTopics(data).filter(t=>{const hay=normalize([t.title,t.summary,...t.blocks.map(blockText),t.categoryTitle,...t.keywords].join(' '));return words.every(w=>hay.includes(w));}):[];}
