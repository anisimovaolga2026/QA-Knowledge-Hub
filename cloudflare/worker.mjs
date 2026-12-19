import {createHash} from 'node:crypto';
import {createSheetEngine,publicationUrl} from '../server/public-sheet.mjs';
export const REFRESH_MS=120000;
const AGE=REFRESH_MS;
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Permissions-Policy':'camera=(), microphone=(), geolocation=()','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'Strict-Transport-Security':'max-age=31536000'};
function json(status,value,extra={}){return new Response(JSON.stringify(value),{status,headers:{...headers,...extra}});}
export function guestWorker({fetcher=fetch,clock=()=>Date.now(),cache=()=>globalThis.caches?.default}={}){
 return {async fetch(request,env,ctx){
  const u=new URL(request.url),path=u.pathname;
  if(!['GET','HEAD'].includes(request.method))return json(405,{error:'method_not_allowed'},{Allow:'GET, HEAD'});
  if(u.search||request.body!==null||request.headers.has('transfer-encoding')||Number(request.headers.get('content-length')??0)!==0)return json(400,{error:'invalid_request'});
  if(path==='/health')return new Response(request.method==='HEAD'?null:JSON.stringify({status:'ready',mode:'guest-preview'}),{headers});
  if(path==='/robots.txt')return new Response(request.method==='HEAD'?null:'User-agent: *\nDisallow: /\n',{headers:{...headers,'Content-Type':'text/plain; charset=utf-8'}});
  if(path!=='/api/public-content')return json(404,{error:'not_found'});
  if(request.method!=='GET')return json(405,{error:'method_not_allowed'},{Allow:'GET'});
  try{
   if(env.QAH_PREVIEW_CONFIRM!=='YES')throw Error('Disabled');
   if(Object.keys(env).some(k=>/^(?:QAH_PRIVATE_|VITE_SUPABASE_|SUPABASE_(?:SERVICE_ROLE|SECRET))/.test(k)&&env[k]))throw Error('Private config');
   const source=publicationUrl(env.QAH_PREVIEW_SHEET_URL);
   const key=new Request(new URL('/_qah-internal-cache/v2-'+createHash('sha256').update(source).digest('hex'),u.origin));
   const store=cache();
   let hit;try{hit=await store?.match(key);}catch{}
   const now=clock(),rawStamp=hit?.headers.get('x-qah-checked-at'),stamp=rawStamp===null||rawStamp===undefined||rawStamp===''?NaN:Number(rawStamp);
   if(hit?.ok&&Number.isFinite(stamp)&&stamp<=now&&now-stamp<AGE){
    const body=await hit.text();return new Response(body,{headers:{...headers,'X-QAH-Content-Checked-At':new Date(stamp).toISOString()}});
   }
   const engine=createSheetEngine(source,{fetcher,clock});
   await engine.run();
   const snapshot=await engine.snapshot();
   if(snapshot.synthetic||!snapshot.categories.some(c=>c.topics.length))throw Error('Empty');
   const body=JSON.stringify(snapshot),checkedAt=clock();
   if(store){
    const saved=new Response(body,{headers:{'content-type':'application/json; charset=utf-8','cache-control':'public, max-age='+Math.floor(AGE/1000),'x-qah-checked-at':String(checkedAt)}});
    // A cache miss is authoritative only for its data center; no stale-on-error.
    try{const put=store.put(key,saved).catch(()=>{});if(ctx?.waitUntil)ctx.waitUntil(put);else await put;}catch{}
   }
   return new Response(body,{headers:{...headers,'X-QAH-Content-Checked-At':new Date(checkedAt).toISOString()}});
  }catch{return json(503,{error:'content_unavailable'},{'Retry-After':'15'});}
 }};
}
export default guestWorker();
