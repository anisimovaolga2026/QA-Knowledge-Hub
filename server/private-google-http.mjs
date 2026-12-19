import {createServer} from 'node:http';
import {PrivateError} from './private-google.mjs';
const fail=c=>{throw new PrivateError(c)};
export function supabaseOwnerVerifier({url,publishableKey,fetcher=fetch}){
 const u=new URL(url);if(u.protocol!=='https:'||!/^([a-z0-9]{20})\.supabase\.co$/.test(u.hostname)||u.port||u.pathname!=='/'||u.search||u.hash||u.username||u.password||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey))fail('INVALID_CONFIG');
 return async token=>{if(typeof token!=='string'||token.length>16000||!/^[A-Za-z0-9_.-]+$/.test(token))fail('UNAUTHORIZED');
  let r;try{r=await fetcher(u.origin+'/auth/v1/user',{method:'GET',headers:{apikey:publishableKey,Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(10000)});}catch{fail('UNAUTHORIZED');}
  if(!r.ok)fail('UNAUTHORIZED');let user;try{user=await r.json();}catch{fail('UNAUTHORIZED');}
  if(user?.is_anonymous===true||typeof user?.id!=='string'||!user.email_confirmed_at)fail('UNAUTHORIZED');return user.id;
 };
}
async function input(req){if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))fail('INVALID_INPUT');let size=0;const chunks=[];for await(const c of req){size+=c.length;if(size>8192)fail('INVALID_INPUT');chunks.push(c);}try{const v=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!v||typeof v!=='object'||Array.isArray(v))fail('INVALID_INPUT');return v;}catch{fail('INVALID_INPUT');}}
const codes={UNAUTHORIZED:401,INVALID_STATE:400,INVALID_INPUT:400,INVALID_SOURCE:400,NOT_FOUND:404,ALREADY_CONNECTED:409,ALREADY_LINKED:409,TOO_MANY_LINKS:409,TOO_MANY_REQUESTS:429,RECONNECT_REQUIRED:409,PICKER_NOT_CONFIGURED:503,ACCESS_DENIED:403,SOURCE_CHANGED:409,PRIVATE_STATE_CONFLICT:409,PRIVATE_STORAGE_UNAVAILABLE:503,UNSUPPORTED_FORMAT:422,SOURCE_TOO_LARGE:422,INVALID_DOCUMENT:422};
export function privateGoogleHttp({service,verifyOwner,origin}){
 return createServer(async(req,res)=>{res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  try{if(req.headers.origin&&req.headers.origin!==origin)fail('UNAUTHORIZED');const auth=req.headers.authorization;if(typeof auth!=='string'||!auth.startsWith('Bearer '))fail('UNAUTHORIZED');const owner=await verifyOwner(auth.slice(7));let result;
   if(req.method==='GET'&&req.url==='/api/private-google/status')result=await service.status(owner);
   else if(req.method==='POST'&&req.url==='/api/private-google/start')result=await service.start(owner);
   else if(req.method==='POST'&&req.url==='/api/private-google/complete'){const v=await input(req);if(Object.keys(v).length!==2||!Object.hasOwn(v,'state')||!Object.hasOwn(v,'code'))fail('INVALID_INPUT');result=await service.complete(owner,v);}
   else if(req.method==='POST'&&req.url==='/api/private-google/picker')result=await service.picker(owner);
   else if(req.method==='POST'&&req.url==='/api/private-google/link'){const v=await input(req);if(Object.keys(v).length!==1||!Object.hasOwn(v,'documentId'))fail('INVALID_INPUT');result=await service.link(owner,v.documentId);}
   else if(req.method==='POST'&&req.url==='/api/private-google/disconnect')result=await service.disconnect(owner);
   else {const match=/^\/api\/private-google\/links\/([0-9a-f-]{36})$/.exec(req.url??'');if(!match)fail('NOT_FOUND');if(req.method==='GET')result=await service.read(owner,match[1]);else if(req.method==='DELETE')result=await service.unlink(owner,match[1]);else fail('NOT_FOUND');}
   res.end(JSON.stringify(result));
  }catch(e){const code=e instanceof PrivateError&&Object.hasOwn(codes,e.code)?e.code:'UNAVAILABLE';res.statusCode=codes[code]??503;res.end(JSON.stringify({error:code}));}
 });
}
