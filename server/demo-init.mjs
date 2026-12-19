import {mkdir,writeFile,readFile,realpath} from 'node:fs/promises';
import {resolve,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
const dir=process.env.QAH_SYNC_DIR;if(!dir)throw Error('Set QAH_SYNC_DIR to a new directory outside the repository');
const root=resolve(dir),repo=fileURLToPath(new URL('..',import.meta.url));const outside=p=>{const r=relative(repo,p);return r.startsWith('..'+(process.platform==='win32'?'\\':'/'))||isAbsolute(r)};if(!outside(root))throw Error('Use directory outside repository');await mkdir(root,{recursive:true,mode:0o700});if(!outside(await realpath(root)))throw Error('Invalid directory');
await mkdir(resolve(root,'input'),{mode:0o700});const fixture=JSON.parse(await readFile(new URL('../tests/fixtures/public-demo.json',import.meta.url),'utf8'));await writeFile(resolve(root,'sources.json'),JSON.stringify([{key:'synthetic',visibility:'public',approved:true}],null,2),{mode:0o600,flag:'wx'});await writeFile(resolve(root,'input/synthetic.json'),JSON.stringify({kind:'snapshot',complete:true,snapshot:fixture},null,2),{mode:0o600,flag:'wx'});console.log('Synthetic source initialized; no real data imported.');
