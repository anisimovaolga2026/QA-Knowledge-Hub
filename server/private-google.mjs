import {parseGoogle,hydrateGoogleImages} from './google-rich.mjs';
// Dedicated private OAuth module. No imports into the public snapshot pipeline.
import {randomBytes,randomUUID,createHash,createCipheriv,createDecipheriv} from 'node:crypto';
import {readFile,writeFile,rename,unlink} from 'node:fs/promises';
import {join} from 'node:path';
const SCOPE='https://www.googleapis.com/auth/drive.file';
const TOKEN='https://oauth2.googleapis.com/token',REVOKE='https://oauth2.googleapis.com/revoke';
const fail=code=>{throw new PrivateError(code)};
export class PrivateError extends Error{constructor(code){super(code);this.code=code;}}
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const docId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(x);
const string=(s,max=10000)=>typeof s==='string'&&s.length>0&&s.length<=max;
const initial=()=>({refresh:null,links:[]});
const checkedOwner=o=>{if(!uuid(o))fail('UNAUTHORIZED');return o.toLowerCase();};
export function encryptedOwnerStore({root,key}){
 if(!Buffer.isBuffer(key)||key.length!==32)fail('INVALID_ENCRYPTION_KEY');
 function path(owner){return join(root,checkedOwner(owner)+'.enc');}
 function aad(owner){return Buffer.from('qah-private-google-v1:'+checkedOwner(owner));}
 return {
  async load(owner){let raw;try{raw=await readFile(path(owner));}catch(e){if(e.code==='ENOENT')return initial();throw e;}
   if(raw.length<29||raw.length>1_000_000)fail('INVALID_PRIVATE_STATE');
   try{const decipher=createDecipheriv('aes-256-gcm',key,raw.subarray(0,12));decipher.setAAD(aad(owner));decipher.setAuthTag(raw.subarray(12,28));const data=JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)),decipher.final()]).toString('utf8'));
    if(!data||!(data.refresh===null||string(data.refresh))||!Array.isArray(data.links)||data.links.length>100||data.links.some(x=>!uuid(x.id)||!docId(x.documentId)))fail('INVALID_PRIVATE_STATE');
    return data;
   }catch{fail('INVALID_PRIVATE_STATE');}
  },
  async save(owner,data){const target=path(owner),temp=target+'.'+randomUUID()+'.tmp',iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(aad(owner));const body=Buffer.concat([cipher.update(JSON.stringify(data),'utf8'),cipher.final()]);try{await writeFile(temp,Buffer.concat([iv,cipher.getAuthTag(),body]),{flag:'wx',mode:0o600});await rename(temp,target);}finally{await unlink(temp).catch(()=>{});}},
  async remove(owner){await unlink(path(owner)).catch(e=>{if(e.code!=='ENOENT')throw e;});}
 };
}
async function jsonResponse(r,max=2_000_000){let size=0;const chunks=[];if(!r.body)fail('UPSTREAM_ERROR');const reader=r.body.getReader();try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();fail('SOURCE_TOO_LARGE');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{fail('UPSTREAM_ERROR');}}
export function googleUserOAuth({clientId,clientSecret,redirectUri,fetcher=fetch}){
 if(!string(clientId,512)||!string(clientSecret,512)||!string(redirectUri,2048))fail('INVALID_CONFIG');
 const u=new URL(redirectUri);if((u.protocol!=='https:'&&!(u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname)))||u.username||u.password||u.search||u.hash)fail('INVALID_CONFIG');
 const request=async(url,options)=>{try{return await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(15000)});}catch{fail('UPSTREAM_ERROR');}};
 async function exchange(params){
  const r=await request(TOKEN,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,...params})});
  if(!r.ok)fail(r.status===400||r.status===401?'RECONNECT_REQUIRED':'UPSTREAM_ERROR');
  const d=await jsonResponse(r,100000);
  if(!string(d.access_token)||d.token_type?.toLowerCase()!=='bearer'||(d.scope!==undefined&&d.scope!==SCOPE)||!Number.isInteger(d.expires_in)||d.expires_in<1||d.expires_in>3600||d.refresh_token!==undefined&&!string(d.refresh_token))fail('INVALID_TOKEN');
  return d;
 }
 return {
  authorization(state,verifier){const p=new URLSearchParams({client_id:clientId,redirect_uri:redirectUri,response_type:'code',scope:SCOPE,access_type:'offline',prompt:'consent select_account',state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'});return 'https://accounts.google.com/o/oauth2/v2/auth?'+p;},
  async complete(code,verifier){const d=await exchange({code,code_verifier:verifier,redirect_uri:redirectUri,grant_type:'authorization_code'});if(d.scope!==SCOPE||!d.refresh_token)fail('INVALID_TOKEN');return d.refresh_token;},
  async refresh(refresh){return exchange({refresh_token:refresh,grant_type:'refresh_token'});},
  async revoke(refresh){const r=await request(REVOKE,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token:refresh})});if(!r.ok)fail('REVOCATION_UNCONFIRMED');},
  async read(documentId,token){
   if(!docId(documentId))fail('INVALID_SOURCE');const id=encodeURIComponent(documentId);
   async function get(url){const r=await request(url,{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'}});if(r.status===401)fail('RECONNECT_REQUIRED');if(r.status===403||r.status===404)fail('ACCESS_DENIED');if(!r.ok)fail('UPSTREAM_ERROR');return jsonResponse(r);}
   const metaUrl='https://www.googleapis.com/drive/v3/files/'+id+'?fields=id,mimeType,ownedByMe,trashed,version,driveId';
   const check=m=>{if(m.id!==documentId||m.mimeType!=='application/vnd.google-apps.document'||m.ownedByMe!==true||m.trashed!==false||m.driveId!==undefined||!string(m.version,200))fail('ACCESS_DENIED');};
   const before=await get(metaUrl);check(before);
   const doc=await get('https://docs.googleapis.com/v1/documents/'+id+'?includeTabsContent=true&suggestionsViewMode=PREVIEW_WITHOUT_SUGGESTIONS');
   if(doc.documentId!==documentId||!string(doc.title,250)||!Array.isArray(doc.tabs)||!doc.tabs.length)fail('INVALID_DOCUMENT');
   let images,imageError;try{images=await hydrateGoogleImages(doc,fetcher,fail);}catch(e){imageError=e;}
   const after=await get(metaUrl);check(after);if(before.version!==after.version)fail('SOURCE_CHANGED');if(imageError)throw imageError;
   const result=parseGoogle(doc,{fail:c=>fail(c==='INCOMPLETE_DOCUMENT'?'UNSUPPORTED_FORMAT':c),images});
   const payload={title:doc.title,body:result.plain,readOnly:true,...(result.rich?{blocks:result.blocks}:{})};if(Buffer.byteLength(JSON.stringify(payload))>990000)fail('SOURCE_TOO_LARGE');return payload;
  }
 };
}
export function createPrivateGoogleService({oauth,store,pickerConfig=null,clock=()=>Date.now()}){
 if(pickerConfig!==null&&(!/^\d{1,30}$/.test(pickerConfig.appId??'')||!/^[-A-Za-z0-9_]{10,200}$/.test(pickerConfig.developerKey??'')))fail('INVALID_CONFIG');
 const pending=new Map(),locks=new Map();
 const lock=(owner,fn)=>{owner=checkedOwner(owner);const prior=locks.get(owner)||Promise.resolve();const current=prior.catch(()=>{}).then(()=>fn(owner));locks.set(owner,current);return current.finally(()=>{if(locks.get(owner)===current)locks.delete(owner);});};
 function prune(){for(const [state,p] of pending)if(p.expires<=clock())pending.delete(state);}
 async function read(owner,data,id){if(!data.refresh)fail('RECONNECT_REQUIRED');const response=await oauth.refresh(data.refresh);if(response.refresh_token){data.refresh=response.refresh_token;await store.save(owner,data);}return oauth.read(id,response.access_token);}
 return {
  start(owner){return lock(owner,async owner=>{prune();if((await store.load(owner)).refresh)fail('ALREADY_CONNECTED');for(const [state,p] of pending)if(p.owner===owner)pending.delete(state);if(pending.size>=1000)fail('TOO_MANY_REQUESTS');const state=randomBytes(32).toString('base64url'),verifier=randomBytes(48).toString('base64url');pending.set(state,{owner,verifier,expires:clock()+600000});return {url:oauth.authorization(state,verifier)};});},
  complete(owner,{state,code}){return lock(owner,async owner=>{prune();const p=pending.get(state);if(!p||p.owner!==owner||!string(code,2048))fail('INVALID_STATE');pending.delete(state);const data=await store.load(owner);if(data.refresh)fail('ALREADY_CONNECTED');const refresh=await oauth.complete(code,p.verifier);data.refresh=refresh;data.links=[];await store.save(owner,data);return {connected:true};});},
  status(owner){return lock(owner,async owner=>{const d=await store.load(owner);return {connected:!!d.refresh,links:d.links.map(l=>({id:l.id,...(typeof l.title==='string'?{title:l.title}:{})}))};});},
  picker(owner){return lock(owner,async owner=>{if(!pickerConfig)fail('PICKER_NOT_CONFIGURED');const d=await store.load(owner);if(!d.refresh)fail('RECONNECT_REQUIRED');const response=await oauth.refresh(d.refresh);if(response.refresh_token){d.refresh=response.refresh_token;await store.save(owner,d);}return {accessToken:response.access_token,expiresIn:response.expires_in,appId:pickerConfig.appId,developerKey:pickerConfig.developerKey};});},
  link(owner,documentId){return lock(owner,async owner=>{if(!docId(documentId))fail('INVALID_SOURCE');const d=await store.load(owner);if(d.links.length>=100)fail('TOO_MANY_LINKS');if(d.links.some(x=>x.documentId===documentId))fail('ALREADY_LINKED');const result=await read(owner,d,documentId);const id=randomUUID();d.links.push({id,documentId,title:result.title});await store.save(owner,d);return {id,...result};});},
  read(owner,id){return lock(owner,async owner=>{const d=await store.load(owner),link=d.links.find(x=>x.id===id);if(!link)fail('NOT_FOUND');return {id,...await read(owner,d,link.documentId)};});},
  unlink(owner,id){return lock(owner,async owner=>{const d=await store.load(owner);if(!d.links.some(x=>x.id===id))fail('NOT_FOUND');d.links=d.links.filter(x=>x.id!==id);await store.save(owner,d);return {unlinked:true};});},
  disconnect(owner){return lock(owner,async owner=>{for(const [state,p] of pending)if(p.owner===owner)pending.delete(state);const d=await store.load(owner);let revoked=!d.refresh;try{if(d.refresh){await oauth.revoke(d.refresh);revoked=true;}}catch{/* local disconnect still proceeds */}await store.remove(owner,d);return {disconnected:true,revocationConfirmed:revoked};});}
 };
}
