export type DraftStatus='clean'|'dirty'|'busy';
export function draftStatus(dirty:boolean,busy:boolean):DraftStatus{return busy?'busy':dirty?'dirty':'clean';}
export function documentDirty(title:string,body:string,original:{title:string;body:string}={title:'',body:''}){return title!==original.title||body!==original.body;}
export function folderDirty(name:string,originalName=''){return name!==originalName;}
export function canDiscard(status:DraftStatus,confirm:()=>boolean):boolean{return status==='clean'||(status==='dirty'&&confirm());}
export function createDraftRegistry(){
 const entries=new Map<string,DraftStatus>();const listeners=new Set<()=>void>();
 let snapshot:DraftStatus='clean';
 function publish(){
  const values=[...entries.values()],next=values.includes('busy')?'busy':values.includes('dirty')?'dirty':'clean';
  if(snapshot!==next){snapshot=next;for(const listener of listeners)listener();}
 }
 return {
  getSnapshot:()=>snapshot,
  get:(key:string):DraftStatus=>entries.get(key)??'clean',
  set:(key:string,status:DraftStatus)=>{entries.set(key,status);publish();},
  remove:(key:string)=>{entries.delete(key);publish();},
  subscribe:(listener:()=>void)=>{listeners.add(listener);return()=>{listeners.delete(listener);};}
 };
}
export type DraftRegistry=ReturnType<typeof createDraftRegistry>;
export function warnBeforeUnload(event:{preventDefault:()=>void;returnValue:string},status:DraftStatus){
 if(status==='clean')return;
 event.preventDefault();event.returnValue='';
}
// Preserve the currently verified identity only when the SDK revalidates the exact same owner.
export function preserveVerifiedOwner(verifiedId:string|undefined,sessionId:string):boolean{return verifiedId!==undefined&&verifiedId===sessionId;}
