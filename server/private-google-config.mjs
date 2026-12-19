import {readFile,realpath,stat} from 'node:fs/promises';
import {resolve,relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
export function readPrivateKey(text){
 if(typeof text!=='string'||! /^[A-Za-z0-9_-]{43}$/.test(text))throw Error('Server-only encryption key required');
 const key=Buffer.from(text,'base64url');if(key.length!==32||key.toString('base64url')!==text)throw Error('Server-only encryption key required');return key;
}
export async function privateConfig(){
if(process.env.QAH_PRIVATE_GOOGLE_CONFIRM!=='YES'||!process.env.QAH_PRIVATE_GOOGLE_DIR)throw Error('Explicit private Google configuration required');
const root=await realpath(resolve(process.env.QAH_PRIVATE_GOOGLE_DIR)),repo=await realpath(fileURLToPath(new URL('..',import.meta.url)));
const inside=(a,b)=>{const r=relative(a,b);return !r||(!r.startsWith('..'+sep)&&r!=='..'&&!isAbsolute(r));};
if(inside(repo,root)||inside(root,repo))throw Error('Private directory must be separate from repository');
if(process.platform==='win32'||((await stat(root)).mode&0o077))throw Error('Private POSIX directory mode 0700 required');
const configPath=resolve(root,'private-google-config.json');if(await realpath(configPath)!==configPath)throw Error('Invalid config path');
const st=await stat(configPath);if(!st.isFile()||st.size>100000||st.mode&0o077)throw Error('Private config mode 0600 required');
let config;try{config=JSON.parse(await readFile(configPath,'utf8'));}catch{throw Error('Invalid private config');}
const key=readPrivateKey(process.env.QAH_PRIVATE_GOOGLE_KEY);
return {root,config,key};

}
