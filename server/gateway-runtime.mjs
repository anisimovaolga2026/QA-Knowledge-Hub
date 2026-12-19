import {fileURLToPath} from 'node:url';
import {createGateway} from './gateway.mjs';
const origin=process.env.QAH_LOCAL_ORIGIN??'http://127.0.0.1:4180';
if(process.env.QAH_LOCAL_GATEWAY_CONFIRM!=='YES')throw Error('Explicit local gateway confirmation required');
const server=await createGateway({origin,dist:fileURLToPath(new URL('../dist',import.meta.url))});
const u=new URL(origin);
server.listen(Number(u.port),'127.0.0.1',()=>console.log('QA Knowledge Hub local gateway listening at '+origin));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close());
