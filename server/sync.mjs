import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,rename,unlink,realpath} from 'node:fs/promises';
import {resolve,dirname,join,relative,isAbsolute} from 'node:path';
import {validateSnapshot} from '../src/features/knowledge/validate.ts';
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const safeId = x => typeof x==='string' && /^[a-z0-9][a-z0-9_-]{0,159}$/.test(x);
export class SyncError extends Error {constructor(code){super(code);this.code=code;}}
const fail=code=>{throw new SyncError(code)};
const empty=()=>({schemaVersion:1,visibility:'public',revision:'empty',synthetic:false,categories:[],glossary:[]});
export function validateSources(sources){
 if(!Array.isArray(sources)||sources.length>100)fail('INVALID_SOURCES');
 const seen=new Set();for(const s of sources){if(!s||!safeId(s.key)||seen.has(s.key)||s.visibility!=='public'||s.approved!==true)fail('UNAPPROVED_SOURCE');seen.add(s.key)}return sources;
}
function checked(snapshot,allowSynthetic){const x=validateSnapshot(snapshot);if(x.synthetic!==allowSynthetic)fail('WRONG_ENVIRONMENT');return x;}
export function combine(entries,allowSynthetic=false){
 const categories=new Map(),glossary=[];for(const e of Object.values(entries)){const s=checked(e.snapshot,allowSynthetic);for(const c of s.categories){const prev=categories.get(c.slug);if(prev){if(prev.title!==c.title||prev.description!==c.description)fail('CATEGORY_CONFLICT');prev.topics.push(...c.topics)}else categories.set(c.slug,structuredClone(c));}glossary.push(...s.glossary)}
 const x={...empty(),synthetic:allowSynthetic,categories:[...categories.values()],glossary};x.revision=hash(x);return validateSnapshot(x);
}
export function diffSnapshots(a,b){const flatten=x=>new Map(x.categories.flatMap(c=>c.topics.map(t=>[t.id,{category:c.slug,topic:t}])));const old=flatten(a),next=flatten(b);const d={added:0,changed:0,movedOrRenamed:0,removed:0,unchanged:0};for(const [id,n] of next){const o=old.get(id);if(!o)d.added++;else if(o.category!==n.category||o.topic.slug!==n.topic.slug||o.topic.title!==n.topic.title)d.movedOrRenamed++;else if(hash(o)!==hash(n))d.changed++;else d.unchanged++;}for(const id of old.keys())if(!next.has(id))d.removed++;return d;}
// Local reference storage. One writer; atomic same-filesystem rename. No public history of removed bodies.
export function fileStore(path,{allowSynthetic=false}={}){const target=resolve(path);return {async load(){try{const data=JSON.parse(await readFile(target,'utf8'));if(data.version!==1||!data.entries||typeof data.entries!=='object'||Array.isArray(data.entries))fail('INVALID_STATE');for(const [k,v] of Object.entries(data.entries)){if(!safeId(k)||!v||!v.snapshot)fail('INVALID_STATE')}combine(data.entries,allowSynthetic);return data;}catch(e){if(e.code==='ENOENT')return {version:1,entries:{},lastRun:null};throw e;}},async save(data){combine(data.entries,allowSynthetic);await mkdir(dirname(target),{recursive:true,mode:0o700});const temp=`${target}.${process.pid}.${crypto.randomUUID()}.tmp`;try{await writeFile(temp,JSON.stringify(data),{mode:0o600,flag:'wx'});await rename(temp,target);}finally{await unlink(temp).catch(()=>{});}}};}
export function createSyncEngine({sources,adapter,store,allowSynthetic=false,clock=()=>new Date()}){
 validateSources(sources);let running=null;
 async function execute(){const previous=await store.load();const before=combine(previous.entries,allowSynthetic);const allowed=new Set(sources.map(s=>s.key));const safe=Object.fromEntries(Object.entries(previous.entries).filter(([k])=>allowed.has(k)));const next=structuredClone(safe),statuses=[];let hold=false;
 for(const s of sources){try{const result=await adapter.read(s);if(result?.kind==='revoked'){delete safe[s.key];delete next[s.key];statuses.push({key:s.key,status:'revoked'});continue;}if(result?.kind!=='snapshot'||result.complete!==true)fail('INCOMPLETE_SOURCE');const snapshot=checked(result.snapshot,allowSynthetic);next[s.key]={snapshot};statuses.push({key:s.key,status:'validated'});}catch(e){hold=true;statuses.push({key:s.key,status:e instanceof SyncError?e.code:'SOURCE_ERROR'});}}
 // All source changes are a single release. Explicit revocations/removal from allowlist apply even if another source fails.
 let entries=hold?safe:next;let after;try{after=combine(entries,allowSynthetic);}catch{entries=safe;after=combine(entries,allowSynthetic);hold=true;statuses.push({status:'MERGE_REJECTED'});}
 const report={at:clock().toISOString(),state:hold?'held':'published',revision:after.revision,diff:diffSnapshots(before,after),sources:statuses};await store.save({version:1,entries,lastRun:report});return report;}
 return {run(){if(running)return running;running=execute().finally(()=>{running=null});return running;},async snapshot(){return combine((await store.load()).entries,allowSynthetic);},async status(){return (await store.load()).lastRun;}};
}
export function localAdapter(root){return {async read(source){if(!safeId(source.key))fail('INVALID_SOURCE');const base=await realpath(root);const file=await realpath(join(base,`${source.key}.json`)).catch(()=>fail('SOURCE_UNAVAILABLE'));const rel=relative(base,file);if(rel.startsWith('..')||isAbsolute(rel))fail('INVALID_SOURCE');return JSON.parse(await readFile(file,'utf8'));}};}
