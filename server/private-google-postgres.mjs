// Server-only durable OAuth metadata, never imported by the browser.
import {randomBytes,randomUUID,createCipheriv,createDecipheriv} from 'node:crypto';
import {PrivateError} from './private-google.mjs';
const fail=code=>{throw new PrivateError(code);};
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const ownerId=o=>{if(!uuid(o))fail('UNAUTHORIZED');return o.toLowerCase();};
const role='qah_private_google_worker';
const table='qah_private_google.owner_state';
const max=1_000_000;
const checked=d=>{
 if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).some(k=>!['refresh','links'].includes(k))||
 !(d.refresh===null||(typeof d.refresh==='string'&&d.refresh.length>0&&d.refresh.length<=10000))||
 !Array.isArray(d.links)||d.links.length>100||(!d.refresh&&d.links.length)||
 d.links.some(x=>!x||Object.keys(x).some(k=>!['id','documentId','title'].includes(k))||!uuid(x.id)||typeof x.documentId!=='string'||!/^[-A-Za-z0-9_]{1,200}$/.test(x.documentId)||
 (x.title!==undefined&&(typeof x.title!=='string'||x.title.length>250)))||
 new Set(d.links.map(x=>x.id.toLowerCase())).size!==d.links.length||new Set(d.links.map(x=>x.documentId)).size!==d.links.length)fail('INVALID_PRIVATE_STATE');
 return d;
};
// AAD covers owner AND unique revision. No ciphertext can be copied to another
// owner or revision without failing authentication. The random revision avoids ABA on existing rows.
export function postgresOwnerStore({db,key,previousKey}){
 if(!Buffer.isBuffer(key)||key.length!==32)fail('INVALID_ENCRYPTION_KEY');
 if(previousKey!==undefined&&(!Buffer.isBuffer(previousKey)||previousKey.length!==32||previousKey.equals(key)))fail('INVALID_ENCRYPTION_KEY');
 if(typeof db?.query!=='function')fail('INVALID_CONFIG');
 const tokens=new WeakMap();
 const aad=(o,v)=>Buffer.from('qah-private-google-pg-v1:'+o+':'+v);
 const query=async(sql,params)=>{try{return await db.query(sql,params);}catch{fail('PRIVATE_STORAGE_UNAVAILABLE');}};
 function encrypt(o,v,d){
  const data=Buffer.from(JSON.stringify(checked(d)));
  if(data.length+28>max)fail('INVALID_PRIVATE_STATE');
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(aad(o,v));
  const body=Buffer.concat([cipher.update(data),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),body]);
 }
 function decryptWith(o,v,raw,readKey){
  try{
   if(!uuid(v)||!(raw instanceof Uint8Array)||raw.length<29||raw.length>max)fail('INVALID_PRIVATE_STATE');
   raw=Buffer.from(raw);const decipher=createDecipheriv('aes-256-gcm',readKey,raw.subarray(0,12));
   decipher.setAAD(aad(o,v));decipher.setAuthTag(raw.subarray(12,28));
   return checked(JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)),decipher.final()]).toString('utf8')));
  }catch{fail('INVALID_PRIVATE_STATE');}
 }
 function decrypt(o,v,raw){try{return decryptWith(o,v,raw,key);}catch(e){if(!previousKey)throw e;return decryptWith(o,v,raw,previousKey);}}
 function revision(o,d){
  const t=tokens.get(d);if(!t||t.owner!==o)fail('PRIVATE_STATE_CONFLICT');return t.version;
 }
 return {
  async load(owner){
   const o=ownerId(owner),r=await query('select revision, payload from '+table+' where owner_id = $1',[o]);
   const row=r.rows[0],d=row?decrypt(o,row.revision,row.payload):{refresh:null,links:[]};
   tokens.set(d,{owner:o,version:row?.revision??null});return d;
  },
  async save(owner,data){
   const o=ownerId(owner),old=revision(o,data),v=randomUUID(),body=encrypt(o,v,data);
   const r=old===null?await query('insert into '+table+' (owner_id, revision, payload) values ($1,$2,$3) on conflict (owner_id) do nothing returning revision',[o,v,body]):
     await query('update '+table+' set revision=$2,payload=$3,updated_at=now() where owner_id=$1 and revision=$4 returning revision',[o,v,body,old]);
   if(r.rows.length!==1||r.rows[0].revision!==v)fail('PRIVATE_STATE_CONFLICT');
   tokens.set(data,{owner:o,version:v});
  },
  async remove(owner,data){
   const o=ownerId(owner),old=revision(o,data);
   if(old===null){const r=await query('select revision from '+table+' where owner_id=$1',[o]);if(r.rows.length)fail('PRIVATE_STATE_CONFLICT');return;}
   const r=await query('delete from '+table+' where owner_id=$1 and revision=$2 returning revision',[o,old]);
   if(r.rows.length!==1||r.rows[0].revision!==old)fail('PRIVATE_STATE_CONFLICT');
   tokens.delete(data);
  }
 };
}
export function postgresConnectionConfig({database,projectUrl,ca}){
 let u;try{u=new URL(projectUrl);}catch{fail('INVALID_CONFIG');}
 const ref=/^([a-z0-9]{20})\.supabase\.co$/.exec(u.hostname)?.[1];
 const host=database?.host, user=database?.user;
 const direct=host==='db.'+ref+'.supabase.co'&&user===role;
 const pooled=typeof host==='string'&&/^[a-z0-9-]+\.pooler\.supabase\.com$/.test(host)&&user===role+'.'+ref;
 if(!ref||u.protocol!=='https:'||u.port||u.pathname!=='/'||u.username||u.password||u.search||u.hash||
 !(direct||pooled)||database.port!==5432||database.database!=='postgres'||typeof database.password!=='string'||!database.password||typeof ca!=='string'||!ca.includes('-----BEGIN CERTIFICATE-----'))fail('INVALID_CONFIG');
 return {host,user,port:5432,database:'postgres',password:database.password,ssl:{ca,rejectUnauthorized:true},max:4,connectionTimeoutMillis:5000,query_timeout:10000,statement_timeout:8000,idleTimeoutMillis:10000,application_name:'qah-private-google'};
}
// Session-scoped singleton for the OAuth side effects + process-local PKCE.
// Session pooler or direct connection ONLY; transaction pooler is not suitable.
export async function acquirePrivateWorker(pool){
 const client=await pool.connect();
 try{
  const {rows}=await client.query("select current_user as role, pg_try_advisory_lock(714023, 74001) as acquired");
  if(rows[0]?.role!==role||rows[0]?.acquired!==true)fail('PRIVATE_WORKER_UNAVAILABLE');
  await client.query('select revision from '+table+' limit 0');
  return client;
 }catch{client.release(true);fail('PRIVATE_WORKER_UNAVAILABLE');}
}

// Offline maintenance only, with the singleton held and the normal worker stopped.
// Resumable if interrupted: both keys can read rows until all have been rewritten.
export async function rotatePrivateStates({db,key,previousKey}){
 if(!previousKey)fail('INVALID_ENCRYPTION_KEY');
 const store=postgresOwnerStore({db,key,previousKey});
 let after=null,count=0;
 while(true){
  let rows;try{({rows}=await db.query('select owner_id from '+table+' where ($1::uuid is null or owner_id>$1) order by owner_id limit 100',[after]));}catch{fail('PRIVATE_STORAGE_UNAVAILABLE');}
  if(!rows.length)return count;
  for(const row of rows){const d=await store.load(row.owner_id);if(d.refresh===null)fail('PRIVATE_STATE_CONFLICT');await store.save(row.owner_id,d);after=row.owner_id;count++;}
 }
}
