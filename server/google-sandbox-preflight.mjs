// Explicit live read-only probe. No secret values, titles, IDs, or body are printed.
// Only one independently designated synthetic public document; no state is written.
import {readFile,realpath,stat} from 'node:fs/promises';
import {resolve,relative,isAbsolute,sep,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createGoogleTokenProvider} from './google-auth.mjs';
import {googleAdapter} from './google.mjs';
import {validatePublicSources} from './public-sync.mjs';
import {validateSnapshot} from '../src/features/knowledge/validate.ts';
import {googleUserOAuth,createPrivateGoogleService} from './private-google.mjs';
import {supabaseOwnerVerifier} from './private-google-http.mjs';
async function directory(path,repo){if(!path)throw Error('Missing directory');const root=await realpath(resolve(path));const inside=(a,b)=>{const r=relative(a,b);return !r||(!r.startsWith('..'+sep)&&r!=='..'&&!isAbsolute(r));};if(inside(repo,root)||inside(root,repo)||process.platform==='win32'||(await stat(root)).mode&0o077)throw Error('Invalid private directory');return root;}
async function config(root,name){const p=join(root,name);if(await realpath(p)!==p)throw Error('Invalid path');const st=await stat(p);if(!st.isFile()||st.mode&0o077||st.size>1000000)throw Error('Invalid private file');return JSON.parse(await readFile(p,'utf8'));}
async function main(){
 if(process.env.QAH_SANDBOX_PREFLIGHT_CONFIRM!=='YES')throw Error('Explicit sandbox confirmation required');
 const repo=await realpath(fileURLToPath(new URL('..',import.meta.url)));
 const pub=await directory(process.env.QAH_PUBLIC_SYNC_DIR,repo),priv=await directory(process.env.QAH_PRIVATE_GOOGLE_DIR,repo);
 if(pub===priv)throw Error('Separate runtime directories required');
 const sources=validatePublicSources(await config(pub,'sources.json')),fixtureId=process.env.QAH_SYNTHETIC_DOC_ID;
 if(sources.length!==1||!fixtureId||sources[0].documentId!==fixtureId)throw Error('Single explicit synthetic source required');
 const tokens=createGoogleTokenProvider({credentials:await config(pub,'service-account.json')});
 const cfg=await config(priv,'private-google-config.json');const origin=process.env.QAH_LOCAL_ORIGIN??'http://127.0.0.1:4180';
 if(cfg.redirectUri!==origin+'/google-link'||!cfg.picker)throw Error('Picker/callback config mismatch');
 const key=process.env.QAH_PRIVATE_GOOGLE_KEY;if(!/^[A-Za-z0-9_-]{43}$/.test(key??'')||Buffer.from(key,'base64url').length!==32)throw Error('Invalid encryption key');
 const oauth=googleUserOAuth(cfg);supabaseOwnerVerifier({url:cfg.supabaseUrl,publishableKey:cfg.supabasePublishableKey});
 createPrivateGoogleService({oauth,store:{},pickerConfig:cfg.picker});
 console.log('PASS: local config shape, key formats, dedicated synthetic source and callback match (not remote authorization)');
 if(process.env.QAH_SANDBOX_LIVE_READ!=='YES'){console.log('SKIP: real public Google read not authorized');return;}
 const adapter=googleAdapter({tokenFor:tokens.tokenFor});
 const result=await adapter.read(sources[0]);if(result.kind!=='snapshot'||result.complete!==true)throw Error('Not a complete snapshot');
 validateSnapshot(result.snapshot);console.log('PASS: real Google token, Drive metadata checks and Docs snapshot validation; no state written');
 console.log('PENDING: actual private consent, Picker and two-user permission test; run through local gateway');
}
main().catch(()=>{console.error('FAIL: sandbox preflight blocked or invalid configuration; no credential details logged');process.exitCode=1;});
