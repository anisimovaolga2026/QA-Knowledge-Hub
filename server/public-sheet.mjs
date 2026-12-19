import {createHash} from 'node:crypto';
import {validateSnapshot} from '../src/features/knowledge/validate.ts';
import {publicMarkdown} from './sheet-markdown.mjs';
export const HEADER=['id','category_slug','category_title','category_description','title','summary','body','keywords'];
export const MARKDOWN_HEADER=[...HEADER,'body_format'];
const LIMIT=2_000_000;
export function publicationUrl(raw){
 const u=new URL(raw??'');
 if(u.origin!=='https://docs.google.com'||u.username||u.password||u.hash||!/^\/spreadsheets\/d\/e\/[A-Za-z0-9_-]{10,200}\/pub$/.test(u.pathname)||u.searchParams.size!==3||u.searchParams.getAll('gid').length!==1||!/^\d{1,12}$/.test(u.searchParams.get('gid')??'')||u.searchParams.get('single')!=='true'||u.searchParams.get('output')!=='csv')throw Error('Invalid published sheet URL');
 return u.href;
}
export function parseCsv(input){
 if(typeof input!=='string'||Buffer.byteLength(input)>LIMIT||input.includes('\0'))throw Error('Invalid CSV');
 const s=input.replace(/^\uFEFF/,''),rows=[];let row=[],field='',quoted=false,closed=false,started=false;
 const push=()=>{row.push(field);field='';closed=false;started=false;};
 const end=()=>{push();rows.push(row);row=[];if(rows.length>1001)throw Error('Too many rows');};
 for(let i=0;i<s.length;i++){
  const ch=s[i];
  if(quoted){if(ch==='"'){if(s[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=ch;continue;}
  if(ch===','){push();continue;}
  if(ch==='\r'||ch==='\n'){if(ch==='\r'&&s[i+1]==='\n')i++;end();continue;}
  if(closed)throw Error('Unexpected character after quote');
  if(ch==='"'){if(started)throw Error('Unexpected quote');quoted=true;started=true;}else{field+=ch;started=true;}
 }
 if(quoted)throw Error('Unclosed quote');
 if(started||closed||row.length||field)end();
 return rows;
}
export function sheetSnapshot(csv){
 const [header,...rows]=parseCsv(csv);
 const formatted=JSON.stringify(header)===JSON.stringify(MARKDOWN_HEADER);
 if(!formatted&&JSON.stringify(header)!==JSON.stringify(HEADER))throw Error('Invalid header');
 const categories=new Map();
 for(const r of rows){
  if(r.every(v=>!v.trim()))continue;
  if(r.length!==header.length)throw Error('Invalid row');
  const [id,slug,title,description,topicTitle,summary,body,keywords,mode='']=r;
  if(!['','plain','markdown'].includes(mode))throw Error('Invalid body format');
  if(!body.trim())throw Error('Empty body');
  const category=categories.get(slug)??{slug,title,description,topics:[]};
  if(category.title!==title||category.description!==description)throw Error('Inconsistent category');
  category.topics.push({id,slug:id,title:topicTitle,summary,blocks:mode==='markdown'?publicMarkdown(body):body.split(/\r?\n\s*\r?\n/).filter(x=>x.trim()).map(text=>({type:'paragraph',text})),keywords:keywords.split(';').map(x=>x.trim()).filter(Boolean)});
  categories.set(slug,category);
 }
 return validateSnapshot({schemaVersion:1,visibility:'public',synthetic:false,revision:createHash('sha256').update(csv).digest('hex'),categories:[...categories.values()],glossary:[]});
}
async function download(url,fetcher){
 const signal=AbortSignal.timeout(15000);
 for(let n=0;n<4;n++){
  const response=await fetcher(url,{redirect:'manual',signal,cache:'no-store',headers:{Accept:'text/csv','Cache-Control':'no-cache'}});
  if([301,302,303,307,308].includes(response.status)){
   const location=response.headers.get('location');await response.body?.cancel();
   const next=new URL(location??'',url);
   if(next.protocol!=='https:'||next.port||next.username||next.password||!/^doc-[a-z0-9-]+-sheets\.googleusercontent\.com$/.test(next.hostname))throw Error('Unsafe redirect');
   url=next.href;continue;
  }
  if(!response.ok||!/^text\/csv(?:;|$)/i.test(response.headers.get('content-type')??'')){await response.body?.cancel();throw Error('CSV unavailable');}
  let size=0;const chunks=[];for await(const chunk of response.body){size+=chunk.length;if(size>LIMIT)throw Error('CSV too large');chunks.push(chunk);}
  return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));
 }
 throw Error('Too many redirects');
}
export function createSheetEngine(raw,{fetcher=fetch,clock=()=>Date.now()}={}){
 const url=publicationUrl(raw);let value=null,checkedAt=null,running=null;
 async function execute(){try{value=sheetSnapshot(await download(url,fetcher));checkedAt=clock();}catch{value=null;checkedAt=null;throw Error('Sheet unavailable');}}
 return {run(){if(!running)running=execute().finally(()=>{running=null;});return running;},async snapshot(){if(!value||checkedAt===null||clock()<checkedAt||clock()-checkedAt>=30*60*1000)throw Error('Sheet unavailable');return structuredClone(value);}};
}
