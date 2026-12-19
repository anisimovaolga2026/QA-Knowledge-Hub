import {createServer} from 'node:http';
import {readFile,realpath} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,relative,isAbsolute} from 'node:path';
import {createSyncEngine,fileStore,localAdapter} from './sync.mjs';
// Reference local runner only; never exposed to public internet. Production auth and database adapter pending.
const dir=process.env.QAH_SYNC_DIR;if(!dir)throw Error('Set QAH_SYNC_DIR to a private directory outside the repository');
const root=await realpath(resolve(dir)),repo=fileURLToPath(new URL('..',import.meta.url));const rel=relative(repo,root);if(!rel||(!rel.startsWith('..'+(process.platform==='win32'?'\\':'/'))&&!isAbsolute(rel)))throw Error('Runtime files must be outside repository');
const sources=JSON.parse(await readFile(resolve(root,'sources.json'),'utf8'));const demo=process.env.QAH_SYNC_DEMO==='true';if(!demo)throw Error('Reference runtime is restricted to synthetic data');
const engine=createSyncEngine({sources,adapter:localAdapter(resolve(root,'input')),store:fileStore(resolve(root,'state.json'),{allowSynthetic:true}),allowSynthetic:true});
const report=()=>engine.run().catch(()=>{console.error('Sync failed; previous state retained');});await report();const timer=setInterval(report,15*60*1000);
const server=createServer(async(req,res)=>{res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');try{if(req.method==='GET'&&req.url==='/api/public-content'){// Never serve synthetic as production. This route is for local validation only.
 res.end(JSON.stringify(await engine.snapshot()));}else if(req.method==='GET'&&req.url==='/health'){res.end(JSON.stringify({status:'local-demo'}));}else{res.statusCode=404;res.end('{}');}}catch{res.statusCode=503;res.end('{"error":"unavailable"}');}});server.listen(8787,'127.0.0.1');for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{clearInterval(timer);server.close();});
