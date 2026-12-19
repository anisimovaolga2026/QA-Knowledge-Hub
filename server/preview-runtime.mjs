import {fileURLToPath} from 'node:url';
import {previewConfig,previewEngine,previewContent,createPreviewServer} from './preview.mjs';
try{
 const cfg=previewConfig(process.env),content=previewContent(previewEngine(process.env,cfg));
 const server=await createPreviewServer({dist:fileURLToPath(new URL('../dist',import.meta.url)),origin:cfg.origin,content});
 server.on('error',()=>{console.error('Preview listener failed');process.exitCode=1;});
 server.listen(cfg.port,cfg.host,()=>console.log('Guest-only preview listening'));
 const shutdown=()=>{content.stop();server.close(()=>process.exit(0));setTimeout(()=>process.exit(0),5000).unref();};
 for(const signal of ['SIGTERM','SIGINT'])process.once(signal,shutdown);
}catch{console.error('Preview start rejected: review guest-only config and build manifest');process.exitCode=1;}
