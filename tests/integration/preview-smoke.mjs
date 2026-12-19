// Requires npm run build:preview first. Local only; no credentials, provider calls, or deployment.
import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {createServer} from 'node:http';import {once} from 'node:events';
const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=probe.address().port;await new Promise(r=>probe.close(r));
const origin='http://127.0.0.1:'+port;
const child=spawn(process.execPath,['--experimental-strip-types','server/preview-runtime.mjs'],{cwd:new URL('../../',import.meta.url),env:{PATH:process.env.PATH,PORT:String(port),QAH_PREVIEW_CONFIRM:'YES',QAH_PREVIEW_ORIGIN:origin},stdio:'ignore'});
const exited=once(child,'exit');
try{
 let health;
 for(let i=0;i<40;i++){try{health=await fetch(origin+'/health',{signal:AbortSignal.timeout(1000)});break;}catch{await new Promise(r=>setTimeout(r,100));}}
 assert.equal(health?.status,200);assert.deepEqual(await health.json(),{status:'ready',mode:'guest-preview'});
 const index=await fetch(origin+'/');assert.equal(index.status,200);assert.equal(index.headers.get('x-robots-tag'),'noindex, nofollow');const html=await index.text();const path=html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];assert.ok(path);
 const asset=await fetch(origin+path);assert.equal(asset.status,200);const js=await asset.text();assert.ok(js.includes('Попередній перегляд'));assert.doesNotMatch(js,/FORBIDDEN_SENTINEL|forbidden-fixture\.supabase\.co|public-demo/);
 for(const p of ['/api/private-google/status','/google-link','/preview-manifest.json','/.env','/server/preview-runtime.mjs'])assert.equal((await fetch(origin+p)).status,404,p);
 assert.equal((await fetch(origin+'/api/public-content')).status,503);
 console.log('PASS compiled preview HTTP smoke: health, SPA, JS, no synthetic demo or secret sentinels, no private API, unavailable content 503');
}finally{child.kill('SIGTERM');await exited;}
