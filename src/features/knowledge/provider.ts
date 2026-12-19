import {validateSnapshot} from './validate.ts';
import type {Snapshot} from './model.ts';
export async function fetchPublicSnapshot(endpoint:string,signal?:AbortSignal,fetcher:typeof fetch=fetch):Promise<Snapshot>{
 const deadline=AbortSignal.timeout(15000);const combined=signal?AbortSignal.any([signal,deadline]):deadline;
 const response=await fetcher(endpoint,{signal:combined,credentials:'omit',cache:'no-store',redirect:'error',headers:{Accept:'application/json'}});
 if(!response.ok)throw new Error(`Content endpoint returned ${response.status}`);
 const contentType=response.headers.get('content-type')??'';
 if(!contentType.toLowerCase().includes('application/json'))throw new Error('Expected JSON response');
 const raw=await response.text();if(raw.length>20_000_000)throw new Error('Snapshot exceeds size limit');
 const data=validateSnapshot(JSON.parse(raw));if(data.synthetic)throw new Error('Synthetic snapshot is not a published revision');return data;
}
