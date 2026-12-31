// Keep sessions tab-local. Only the SDK's temporary PKCE verifier slots and
// index are shared across same-origin tabs so a normal email-link click works.
type StoragePort = Pick<Storage,'getItem'|'setItem'|'removeItem'|'key'|'length'>;
const verifierLifetime = 60 * 60 * 1000;
export function authStorage(session:StoragePort,shared:StoragePort,storageKey:string,now=Date.now){
 const prefix=storageKey+'-';
 const isVerifier=(key:string)=>{
  if(!key.startsWith(prefix))return false;
  const suffix=key.slice(prefix.length);
  return suffix==='code-verifier'||suffix==='flows-code-verifier'||/^flow-[a-zA-Z0-9_-]{8,64}-code-verifier$/.test(suffix);
 };
 const read=(key:string):string|null=>{
  const raw=shared.getItem(key);
  if(raw===null)return null;
  try{
   const item=JSON.parse(raw);
   if(typeof item?.value==='string'&&typeof item.expires==='number'&&Number.isFinite(item.expires)&&item.expires>now())return item.value;
  }catch{/* invalid storage is not an auth proof */}
  shared.removeItem(key);
  return null;
 };
 // Sweep expired slots, including those left outside the SDK's flow index.
 const keys=Array.from({length:shared.length},(_,i)=>shared.key(i));
 for(const key of keys)if(key&&isVerifier(key))read(key);
 return {
  getItem(key:string){return isVerifier(key)?read(key):session.getItem(key);},
  setItem(key:string,value:string){if(isVerifier(key))shared.setItem(key,JSON.stringify({value,expires:now()+verifierLifetime}));else session.setItem(key,value);},
  removeItem(key:string){if(isVerifier(key))shared.removeItem(key);else session.removeItem(key);}
 };
}
