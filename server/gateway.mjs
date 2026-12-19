// Local reference: one origin, explicit API routing, never serves source/runtime directories.
import {createServer,request} from 'node:http';
import {readFile,readdir,realpath,stat} from 'node:fs/promises';
import {resolve,join,extname} from 'node:path';
const MAX_REQUEST=8192,MAX_PUBLIC=20_000_000,MAX_PRIVATE=1_000_000;
const mime={'.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.webp':'image/webp','.ico':'image/x-icon','.jpg':'image/jpeg'};
const json=(res,status,error)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify({error}));};
const portOk=p=>Number.isInteger(p)&&p>=1&&p<=65535;
function originCheck(origin){
 const u=new URL(origin);if(u.protocol!=='http:'||!['localhost','127.0.0.1'].includes(u.hostname)||u.origin!==origin||!u.port)throw Error('Explicit loopback HTTP origin required');return u;
}
export async function safeFiles(dist){
 const root=await realpath(dist),index=join(root,'index.html'),assets=join(root,'assets');
 if(await realpath(index)!==index||await realpath(assets)!==assets)throw Error('Invalid dist');
 const html=await readFile(index);if(html.length>1000000)throw Error('Invalid index');
 const files=new Map();
 for(const entry of await readdir(assets,{withFileTypes:true})){
  if(!entry.isFile()||!/^[-a-zA-Z0-9_.]+$/.test(entry.name)||!Object.hasOwn(mime,extname(entry.name)))continue;
  const path=join(assets,entry.name);if(await realpath(path)!==path)continue;const info=await stat(path);if(info.size>20_000_000)throw Error('Asset too large');
  files.set('/assets/'+entry.name,{body:await readFile(path),type:mime[extname(entry.name)]});
 }
 if(!files.size)throw Error('Build required');return {html,files};
}
async function readInput(req){let n=0;const chunks=[];for await(const chunk of req){n+=chunk.length;if(n>MAX_REQUEST)throw Error('Request too large');chunks.push(chunk);}return Buffer.concat(chunks);}
function backend({port,path,method,headers,body,max}){
 return new Promise((resolve,reject)=>{
  const upstream=request({hostname:'127.0.0.1',port,path,method,headers},r=>{
   const chunks=[];let n=0;
   r.on('data',c=>{n+=c.length;if(n>max){r.destroy(Error('Response too large'));return;}chunks.push(c);});r.on('error',reject);
   r.on('end',()=>{const data=Buffer.concat(chunks);if(r.statusCode<200||r.statusCode>=600||(r.statusCode>=300&&r.statusCode<400)||!/^application\/json(?:;|$)/i.test(r.headers['content-type']??'')){reject(Error('Invalid upstream'));return;}
    try{JSON.parse(data.toString('utf8'));}catch{reject(Error('Invalid upstream JSON'));return;}
    resolve({status:r.statusCode,body:data});
   });
  });
  const timeout=setTimeout(()=>upstream.destroy(Error('Upstream timeout')),45000);upstream.on('close',()=>clearTimeout(timeout));upstream.on('error',reject);upstream.end(body);
 });
}
export async function createGateway({dist,origin,publicPort=8787,privatePort=8788}){
 const u=originCheck(origin);if(!portOk(publicPort)||!portOk(privatePort)||publicPort===privatePort||[publicPort,privatePort].includes(Number(u.port)))throw Error('Invalid gateway ports');
 const {html,files}=await safeFiles(resolve(dist));
 const server=createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('Cache-Control','no-store');
  if(req.headers.host!==u.host){json(res,421,'invalid_host');return;}
  const raw=req.url??'';
  if(!raw.startsWith('/')||raw.startsWith('//')||/[\\\x00-\x20]/.test(raw)){json(res,400,'invalid_path');return;}
  if(raw==='/api/public-content'||raw.startsWith('/api/private-google/')){
   const isPublic=raw==='/api/public-content';
   const privateRoute=/^\/api\/private-google\/(status|start|complete|picker|link|disconnect|links\/[0-9a-f-]{36})$/.exec(raw);
   if(!isPublic&&!privateRoute){json(res,404,'not_found');return;}
   const name=privateRoute?.[1];const methods=isPublic||name==='status'?['GET']:name?.startsWith('links/')?['GET','DELETE']:['POST'];
   if(!methods.includes(req.method)){json(res,405,'method_not_allowed');return;}
   if(!isPublic&&req.headers.origin&&req.headers.origin!==origin){json(res,403,'invalid_origin');return;}
   if(!isPublic&&(typeof req.headers.authorization!=='string'||!/^Bearer [A-Za-z0-9_.-]{1,16000}$/.test(req.headers.authorization))){json(res,401,'unauthorized');return;}
   if(req.headers['content-length']&&Number(req.headers['content-length'])>MAX_REQUEST){json(res,413,'too_large');return;}
   let body;try{body=await readInput(req);}catch{json(res,413,'too_large');return;}
   if(req.method!=='POST'&&body.length){json(res,400,'invalid_body');return;}
   const headers={Accept:'application/json',...(body.length?{'Content-Length':body.length}:{}),...(!isPublic?{Authorization:req.headers.authorization,...(req.headers.origin?{Origin:req.headers.origin}:{}),...(req.headers['content-type']?{'Content-Type':req.headers['content-type']}:{})}:{})};
   try{const result=await backend({port:isPublic?publicPort:privatePort,path:raw,method:req.method,headers,body,max:isPublic?MAX_PUBLIC:MAX_PRIVATE});res.writeHead(result.status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(result.body);}
   catch{json(res,503,'unavailable');}return;
  }
  if(!['GET','HEAD'].includes(req.method)){json(res,405,'method_not_allowed');return;}
  if(raw==='/'||raw==='/?'||raw.startsWith('/?')||raw==='/google-link'||raw.startsWith('/google-link?')){
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:html);return;
  }
  const asset=files.get(raw);
  if(asset){res.writeHead(200,{'Content-Type':asset.type,'Cache-Control':'public, max-age=3600'});res.end(req.method==='HEAD'?undefined:asset.body);return;}
  json(res,404,'not_found');
 });
 server.requestTimeout=30000;server.headersTimeout=10000;return server;
}
