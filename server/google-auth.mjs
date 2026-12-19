import {createPrivateKey,sign} from 'node:crypto';
import {SyncError} from './sync.mjs';
const TOKEN_URL='https://oauth2.googleapis.com/token';
export const PUBLIC_SCOPES=Object.freeze(['https://www.googleapis.com/auth/documents.readonly','https://www.googleapis.com/auth/drive.metadata.readonly']);
const fail=code=>{throw new SyncError(code)};
const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
// Only a dedicated service account, never user impersonation or a user-supplied endpoint.
export function createGoogleTokenProvider({credentials,fetcher=fetch,clock=()=>Date.now()}){
 if(credentials?.type!=='service_account'||typeof credentials.client_email!=='string'||!/^[-a-z0-9.]+@[-a-z0-9.]+\.gserviceaccount\.com$/i.test(credentials.client_email)||credentials.token_uri!==TOKEN_URL||typeof credentials.private_key!=='string')fail('INVALID_GOOGLE_CREDENTIALS');
 let key;try{key=createPrivateKey(credentials.private_key);if(key.asymmetricKeyType!=='rsa'||(key.asymmetricKeyDetails?.modulusLength??0)<2048)fail('INVALID_GOOGLE_CREDENTIALS');}catch{fail('INVALID_GOOGLE_CREDENTIALS');}
 let cached=null,inflight=null,generation=0;
 async function request(){
  const started=clock(),epoch=Math.floor(started/1000);
  const head=encode({alg:'RS256',typ:'JWT'}),claims=encode({iss:credentials.client_email,scope:PUBLIC_SCOPES.join(' '),aud:TOKEN_URL,iat:epoch,exp:epoch+3600});
  const assertion=head+'.'+claims+'.'+sign('RSA-SHA256',Buffer.from(head+'.'+claims),key).toString('base64url');
  let r;try{r=await fetcher(TOKEN_URL,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion}),redirect:'error',signal:AbortSignal.timeout(15000)});}catch{fail('TRANSIENT_FAILURE');}
  if(r.status===429||r.status>=500)fail('TRANSIENT_FAILURE');
  if(!r.ok)fail('AUTH_REQUIRED');
  let data;try{const raw=await r.text();if(raw.length>100000)fail('AUTH_REQUIRED');data=JSON.parse(raw);}catch{fail('AUTH_REQUIRED');}
  if(typeof data.access_token!=='string'||!data.access_token||data.access_token.length>10000||typeof data.token_type!=='string'||data.token_type.toLowerCase()!=='bearer'||!Number.isInteger(data.expires_in)||data.expires_in<1||data.expires_in>3600)fail('AUTH_REQUIRED');
  return {token:data.access_token,expires:started+data.expires_in*1000};
 }
 return {async tokenFor(){if(cached&&clock()<cached.expires-60000)return cached.token;if(!inflight){const version=generation;inflight=request().then(x=>{if(version!==generation)fail('AUTH_REQUIRED');cached=x;return x.token;}).finally(()=>{inflight=null;});}return inflight;},invalidate(){generation++;cached=null;}};
}
