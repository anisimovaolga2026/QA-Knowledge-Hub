import {createServer} from 'node:http';
export function publicHttp(engine){
 return createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('X-Content-Type-Options','nosniff');
  try{
   if(req.method==='GET'&&req.url==='/api/public-content'){const payload=JSON.stringify(await engine.snapshot());if(Buffer.byteLength(payload)>20_000_000)throw Error('Snapshot too large');res.end(payload);}
   else if(req.method==='GET'&&req.url==='/health'){res.end('{"status":"running"}');}
   else{res.statusCode=404;res.end('{}');}
  }catch{res.statusCode=503;res.end('{"error":"unavailable"}');}
 });
}
