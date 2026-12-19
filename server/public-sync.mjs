import {createHash} from 'node:crypto';
import {combine,SyncError,diffSnapshots} from './sync.mjs';
import {validateSnapshot} from '../src/features/knowledge/validate.ts';
const fail=code=>{throw new SyncError(code)};
const id=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9_-]{0,159}$/.test(x);
const text=(x,max)=>typeof x==='string'&&x.trim().length>0&&x.length<=max;
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const fingerprint=s=>createHash('sha256').update(JSON.stringify(s)).digest('hex');
export const MAX_PUBLIC_AGE_MS=30*60*1000;
export function validatePublicSources(input){
 if(!Array.isArray(input)||input.length>20)fail('INVALID_PUBLIC_CONFIG');
 const keys=new Set(),docs=new Set(),topics=new Set(),slugs=new Set();
 return input.map(s=>{
  if(!exact(s,['key','visibility','approved','documentId','topic','category'])||s.visibility!=='public'||s.approved!==true||!id(s.key)||!text(s.documentId,200)||!/^[A-Za-z0-9_-]+$/.test(s.documentId)||!exact(s.topic,['id','slug','summary','keywords'])||!exact(s.category,['slug','title','description']))fail('INVALID_PUBLIC_CONFIG');
  const t=s.topic,c=s.category;
  if(!id(t.id)||!id(t.slug)||!id(c.slug)||!text(t.summary,5000)||!text(c.title,500)||!text(c.description,5000)||!Array.isArray(t.keywords)||t.keywords.length>100||!t.keywords.every(x=>text(x,1000))||keys.has(s.key)||docs.has(s.documentId)||topics.has(t.id)||slugs.has(t.slug))fail('INVALID_PUBLIC_CONFIG');
  keys.add(s.key);docs.add(s.documentId);topics.add(t.id);slugs.add(t.slug);
  return {key:s.key,visibility:'public',approved:true,documentId:s.documentId,topic:{id:t.id,slug:t.slug,summary:t.summary,keywords:[...t.keywords]},category:{slug:c.slug,title:c.title,description:c.description}};
 });
}
const blockedCodes=new Set(['AUTH_REQUIRED','ACCESS_UNCONFIRMED','INVALID_DOCUMENT','INVALID_SOURCE']);
const safeCodes=new Set([...blockedCodes,'TRANSIENT_FAILURE','SOURCE_TOO_LARGE','SOURCE_ERROR','UNSUPPORTED_FORMAT','UNSUPPORTED_ELEMENT','INCOMPLETE_DOCUMENT','EMPTY_DOCUMENT_REVIEW','SOURCE_CHANGED_DURING_READ','INCOMPLETE_SOURCE','INVALID_SNAPSHOT']);
function validateFor(source,snapshot){
 let value;try{value=validateSnapshot(snapshot);}catch{fail('INVALID_SNAPSHOT');}
 const c=value.categories[0],t=c?.topics[0];
 if(value.synthetic||value.categories.length!==1||c.topics.length!==1||value.glossary.length||c.slug!==source.category.slug||c.title!==source.category.title||c.description!==source.category.description||t.id!==source.topic.id||t.slug!==source.topic.slug||t.summary!==source.topic.summary||JSON.stringify(t.keywords)!==JSON.stringify(source.topic.keywords))fail('INVALID_SNAPSHOT');
 return value;
}
export function createPublicSync({loadSources,adapter,store,clock=()=>Date.now(),maxAgeMs=MAX_PUBLIC_AGE_MS}){
 if(!Number.isInteger(maxAgeMs)||maxAgeMs<1||maxAgeMs>MAX_PUBLIC_AGE_MS)fail('INVALID_PUBLIC_AGE');
 let running=null;const blocked=new Set();
 async function config(){return validatePublicSources(await loadSources());}
 function visible(entries,sources,now){
  return Object.fromEntries(sources.flatMap(s=>{
   const e=Object.hasOwn(entries,s.key)?entries[s.key]:null;
   if(!e||blocked.has(fingerprint(s))||e.binding!==fingerprint(s)||!Number.isFinite(e.checkedAt)||e.checkedAt>now||now-e.checkedAt>=maxAgeMs)return [];
   try{return [[s.key,{...e,snapshot:validateFor(s,e.snapshot)}]];}catch{return [];}
  }));
 }
 async function execute(){
  const sources=await config(),previous=await store.load(),before=combine(visible(previous.entries,sources,clock()));
  const retained=visible(previous.entries,sources,clock()),next=structuredClone(retained),statuses=[];let hold=false;
  for(const s of sources){
   const binding=fingerprint(s);
   try{
    const result=await adapter.read(s);
    if(result?.kind==='revoked'){
     blocked.add(binding);delete retained[s.key];delete next[s.key];statuses.push({key:s.key,status:'revoked'});continue;
    }
    if(result?.kind!=='snapshot'||result.complete!==true)fail('INCOMPLETE_SOURCE');
    const snapshot=validateFor(s,result.snapshot);
    next[s.key]={snapshot,binding,checkedAt:clock()};
    statuses.push({key:s.key,status:'validated'});
   }catch(e){
    hold=true;const code=e instanceof SyncError&&safeCodes.has(e.code)?e.code:'SOURCE_ERROR';
    if(blockedCodes.has(code)){blocked.add(binding);delete retained[s.key];delete next[s.key];}
    statuses.push({key:s.key,status:code});
   }
  }
  // A source previously quarantined may only become visible after a new successful full read and atomic commit.
  let entries=hold?retained:next;
  const current=await config(),currentBindings=new Set(current.map(fingerprint));
  entries=Object.fromEntries(Object.entries(entries).filter(([,e])=>currentBindings.has(e.binding)&&clock()-e.checkedAt<maxAgeMs));
  let after;try{after=combine(entries);}catch{hold=true;entries=visible(retained,current,clock());after=combine(entries);statuses.push({status:'MERGE_REJECTED'});}
  const report={at:new Date(clock()).toISOString(),state:hold?'held':'published',revision:after.revision,diff:diffSnapshots(before,after),sources:statuses};
  await store.save({version:1,entries,lastRun:report});
  if(!hold)for(const e of Object.values(entries))blocked.delete(e.binding);
  for(const b of blocked)if(!currentBindings.has(b))blocked.delete(b);
  return report;
 }
 return {run(){if(!running)running=execute().finally(()=>{running=null;});return running;},async snapshot(){const sources=await config(),state=await store.load();return combine(visible(state.entries,sources,clock()));}};
}
