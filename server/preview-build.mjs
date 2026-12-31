// Compile a deliberately guest-only SPA, then bind the exact served bytes to a manifest.
import {build} from 'vite';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {writeFile,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {safeFiles} from './gateway.mjs';
import {previewManifest} from './preview.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),dist=resolve(root,'dist');
process.chdir(root);
// Explicit values take priority over .env files. Never copy credentials into this build.
for(const key of Object.keys(process.env))if(key.startsWith('VITE_'))delete process.env[key];
Object.assign(process.env,{VITE_QAH_PREVIEW_ONLY:'true',VITE_QAH_STAGE_ONLY:'false',VITE_SUPABASE_URL:'',VITE_SUPABASE_PUBLISHABLE_KEY:'',VITE_DEMO_CONTENT:'false',VITE_PUBLIC_CONTENT_URL:'/api/public-content'});
await rm(resolve(dist,'preview-manifest.json'),{force:true});
const check=spawnSync(process.execPath,[resolve(root,'node_modules/typescript/bin/tsc'),'--noEmit'],{stdio:'inherit'});
if(check.status!==0)throw Error('Typecheck failed');
await build({mode:'production',envFile:false,plugins:[{name:'preview-no-demo',enforce:'pre',resolveId(id){if(id.endsWith('/tests/fixtures/public-demo.json'))return '\0preview-no-demo';},load(id){if(id==='\0preview-no-demo')return 'export default null';}}],build:{emptyOutDir:true}});
await writeFile(resolve(dist,'preview-manifest.json'),JSON.stringify(previewManifest(await safeFiles(dist))),{flag:'wx'});
console.log('Guest-only preview manifest created');
