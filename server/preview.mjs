// Free-tier preview: one HTTP process behind HTTPS edge; no account or private OAuth endpoints.
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {readFile,realpath,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {safeFiles} from './gateway.mjs';
import {createPublicSync,validatePublicSources} from './public-sync.mjs';
import {validateSnapshot} from '../src/features/knowledge/validate.ts';
import {googleAdapter} from './google.mjs';
import {createGoogleTokenProvider} from './google-auth.mjs';
import {createSheetEngine,publicationUrl} from './public-sheet.mjs';
export const REFRESH_MS=15*60*1000;
const sha=b=>createHash('sha256').update(b).digest('hex');
export function previewManifest({html,files}){return {mode:'guest-only-v1',index:sha(html),assets:[...files.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([path,file])=>[path,sha(file.body)])};}
export async function previewAssets(dist){
 const root=await realpath(dist),marker=join(root,'preview-manifest.json');if(await realpath(marker)!==marker)throw Error('Preview manifest required');
 const st=await stat(marker);if(!st.isFile()||st.size>1000000)throw Error('Preview manifest invalid');
 const built=await safeFiles(root),manifest=JSON.parse(await readFile(marker,'utf8'));
 if(JSON.stringify(manifest)!==JSON.stringify(previewManifest(built)))throw Error('Preview build does not match manifest');
 return built;
}
export function previewConfig(env){
 if(env.QAH_PREVIEW_CONFIRM!=='YES')throw Error('Explicit guest-only preview confirmation required');
 const origin=env.QAH_PREVIEW_ORIGIN,u=new URL(origin??'');
 const local=u.protocol==='http:'&&u.hostname==='127.0.0.1'&&!!u.port;
 const hosted=u.protocol==='https:'&&/^[a-z0-9][a-z0-9-]*\.onrender\.com$/.test(u.hostname)&&!u.port;
 if((!local&&!hosted)||u.origin!==origin||u.username||u.password)throw Error('Invalid preview origin');
 const port=Number(env.PORT??(local?u.port:10000));
 if(!Number.isInteger(port)||port<1024||port>65535||[18012,18013,19099].includes(port)||(local&&port!==Number(u.port)))throw Error('Invalid port');
 // No optional private configuration, native auth or real user data in preview runtime.
 if(['QAH_PRIVATE_GOOGLE_KEY','QAH_PRIVATE_GOOGLE_PREVIOUS_KEY','QAH_PRIVATE_GOOGLE_ROTATE_CONFIRM','QAH_PRIVATE_GOOGLE_STORE','QAH_PRIVATE_GOOGLE_DIR','QAH_PRIVATE_GOOGLE_CONFIRM','VITE_SUPABASE_URL','VITE_SUPABASE_PUBLISHABLE_KEY','SUPABASE_SERVICE_ROLE_KEY','SUPABASE_SECRET_KEY'].some(k=>env[k]))throw Error('Private or Auth configuration forbidden in preview');
 const mode=env.QAH_PREVIEW_CONTENT??'disabled';if(!['disabled','google','sheet'].includes(mode))throw Error('Invalid preview content mode');
 if(mode!=='google'&&(env.QAH_PREVIEW_PUBLIC_SOURCES||env.QAH_PREVIEW_GOOGLE_CREDENTIALS))throw Error('Unexpected Google configuration');
 if(mode==='sheet')publicationUrl(env.QAH_PREVIEW_SHEET_URL);else if(env.QAH_PREVIEW_SHEET_URL)throw Error('Unexpected sheet configuration');
 return {origin,port,host:local?'127.0.0.1':'0.0.0.0',mode};
}
export function previewEngine(env,config,{fetcher=fetch,clock=()=>Date.now()}={}){
 if(config.mode==='disabled')return null;
 if(config.mode==='sheet')return createSheetEngine(env.QAH_PREVIEW_SHEET_URL,{fetcher,clock});
 if(!env.QAH_PREVIEW_PUBLIC_SOURCES||!env.QAH_PREVIEW_GOOGLE_CREDENTIALS||env.QAH_PREVIEW_PUBLIC_SOURCES.length>100000||env.QAH_PREVIEW_GOOGLE_CREDENTIALS.length>100000)throw Error('Explicit Google configuration required');
 const sources=validatePublicSources(JSON.parse(env.QAH_PREVIEW_PUBLIC_SOURCES));if(!sources.length||sources.length>5)throw Error('Preview requires one to five approved sources');
 const tokens=createGoogleTokenProvider({credentials:JSON.parse(env.QAH_PREVIEW_GOOGLE_CREDENTIALS),fetcher,clock});
 const google=googleAdapter({tokenFor:tokens.tokenFor,fetcher});const adapter={async read(source){try{return await google.read(source);}catch(e){if(e?.code==='AUTH_REQUIRED')tokens.invalidate();throw e;}}};
 let state={version:1,entries:{},lastRun:null};const store={async load(){return structuredClone(state);},async save(next){state=structuredClone(next);}};
 return createPublicSync({loadSources:async()=>structuredClone(sources),adapter,store,clock});
}
// Requests trigger bounded refresh; no idle keepalive, cron, or paid disk. Cold start has no previous snapshot.
export function previewContent(engine,{clock=()=>Date.now(),interval=REFRESH_MS}={}){
 let task=null,lastAttempt=null,stopped=false;
 function kick(){if(stopped||!engine||task||lastAttempt!==null&&clock()-lastAttempt>=0&&clock()-lastAttempt<interval)return;
  lastAttempt=clock();task=Promise.resolve().then(()=>engine.run()).catch(()=>{}).finally(()=>{task=null;});}
 return {async snapshot(){if(!engine||stopped)throw Error('Content unavailable');kick();const value=validateSnapshot(await engine.snapshot());if(value.synthetic||!value.categories.some(c=>c.topics.length))throw Error('Content unavailable');return value;},stop(){stopped=true;},kick};
}
const csp="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'";
export async function createPreviewServer({dist,origin,content}){
 const {html,files}=await previewAssets(dist),u=new URL(origin);
 const server=createServer(async(req,res)=>{
  const raw=req.url??'',method=req.method;
  const send=(status,type,body,cache='no-store')=>{res.writeHead(status,{'Content-Type':type,'Cache-Control':cache});res.end(method==='HEAD'?undefined:body);};
  const json=(status,value)=>send(status,'application/json; charset=utf-8',JSON.stringify(value));
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Robots-Tag','noindex, nofollow');res.setHeader('Content-Security-Policy',csp);res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  if(u.protocol==='https:')res.setHeader('Strict-Transport-Security','max-age=31536000');
  if(req.headers.host!==u.host){json(421,{error:'invalid_host'});return;}
  if(!raw.startsWith('/')||raw.startsWith('//')||/[\\\x00-\x20]/.test(raw)){json(400,{error:'invalid_path'});return;}
  if(!['GET','HEAD'].includes(method)){json(405,{error:'method_not_allowed'});return;}
  if(req.headers['transfer-encoding']||Number(req.headers['content-length']??0)!==0){json(400,{error:'invalid_body'});return;}
  if(raw==='/health'){json(200,{status:'ready',mode:'guest-preview'});return;}
  if(raw==='/robots.txt'){send(200,'text/plain; charset=utf-8','User-agent: *\nDisallow: /\n');return;}
  if(raw==='/api/public-content'){
   if(method!=='GET'){json(405,{error:'method_not_allowed'});return;}
   try{const value=validateSnapshot(await content.snapshot());if(value.synthetic)throw Error();const payload=JSON.stringify(value);if(Buffer.byteLength(payload)>20_000_000)throw Error();send(200,'application/json; charset=utf-8',payload);}catch{res.setHeader('Retry-After','15');json(503,{error:'content_unavailable'});}return;
  }
  if(raw==='/'){send(200,'text/html; charset=utf-8',html);return;}
  const asset=files.get(raw);if(asset){send(200,asset.type,asset.body,'public, max-age=3600');return;}
  json(404,{error:'not_found'});
 });server.requestTimeout=30000;server.headersTimeout=10000;return server;
}
