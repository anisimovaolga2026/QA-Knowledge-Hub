import {privateConfig} from './private-google-config.mjs';
import {encryptedOwnerStore,googleUserOAuth,createPrivateGoogleService} from './private-google.mjs';
import {postgresOwnerStore,postgresConnectionConfig,acquirePrivateWorker} from './private-google-postgres.mjs';
import pg from 'pg';
import {supabaseOwnerVerifier,privateGoogleHttp} from './private-google-http.mjs';
const {root,config,key}=await privateConfig();
const origin=new URL(config.redirectUri).origin;
const oauth=googleUserOAuth(config),verifyOwner=supabaseOwnerVerifier({url:config.supabaseUrl,publishableKey:config.supabasePublishableKey});
const mode=process.env.QAH_PRIVATE_GOOGLE_STORE??'file';
if(!['file','postgres'].includes(mode)||mode==='file'&&config.database!==undefined)throw Error('Invalid private store configuration');
if(process.env.QAH_PRIVATE_GOOGLE_PREVIOUS_KEY)throw Error('Previous key allowed only in offline rotation');
let pool,guard,store,lost;
try{
 if(mode==='postgres'){
  pool=new pg.Pool(postgresConnectionConfig({database:config.database,projectUrl:config.supabaseUrl,ca:config.database?.ca}));
  pool.on('error',()=>{console.error('Private database pool error');});
  guard=await acquirePrivateWorker(pool);
  lost=()=>{console.error('Private worker lost database singleton; stopping');process.exit(1);};
  guard.once('error',lost);guard.once('end',lost);
  store=postgresOwnerStore({db:pool,key});
 }else store=encryptedOwnerStore({root,key});
}catch{if(guard)guard.release(true);if(pool)await pool.end().catch(()=>{});console.error('Private storage startup failed');process.exit(1);}
const service=createPrivateGoogleService({oauth,store,pickerConfig:config.picker??null});
const server=privateGoogleHttp({service,verifyOwner,origin});
server.on('error',()=>{console.error('Private listener failed');process.exit(1);});
server.listen(8788,'127.0.0.1');
let closing=false;
for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>{if(closing)return;closing=true;server.close(async()=>{if(guard){guard.removeListener('end',lost);guard.removeListener('error',lost);guard.release(true);}if(pool)await pool.end();process.exit(0);});setTimeout(()=>process.exit(1),10000).unref();});
