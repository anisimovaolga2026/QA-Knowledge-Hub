// Native authenticated pilot with real public Sheet API, not the stage fixtures.
import {build} from 'vite';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {productionConfig,productionHeaders} from './production-config.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),dist=resolve(root,'dist');
const config=productionConfig(process.env);
process.chdir(root);
for(const key of Object.keys(process.env))if(key.startsWith('VITE_'))delete process.env[key];
Object.assign(process.env,config);
const check=spawnSync(process.execPath,[resolve(root,'node_modules/typescript/bin/tsc'),'--noEmit'],{stdio:'inherit'});
if(check.status!==0)throw Error('Typecheck failed');
await build({mode:'production',envFile:false,plugins:[{name:'production-no-demo',enforce:'pre',resolveId(id){if(id.endsWith('/tests/fixtures/public-demo.json'))return '\0production-no-demo';},load(id){if(id==='\0production-no-demo')return 'export default null';}}],build:{outDir:dist,emptyOutDir:true}});
await writeFile(resolve(dist,'_headers'),productionHeaders());
console.log('Native production pilot assets built; not deployed.');
