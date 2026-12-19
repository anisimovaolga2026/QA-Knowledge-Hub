import {googleDocumentId,pickerInput} from './googlePrivateModel';
type Builder={setAppId(x:string):Builder;setDeveloperKey(x:string):Builder;setOAuthToken(x:string):Builder;setOrigin(x:string):Builder;addView(x:unknown):Builder;setCallback(x:(event:unknown)=>void):Builder;build():{setVisible(x:boolean):void}};
type PickerApi={PickerBuilder:new()=>Builder;DocsView:new()=>{setMimeTypes(x:string):unknown};Action:{PICKED:string;CANCEL:string}};
type GoogleWindow=Window & {gapi?:{load:(name:string,options:{callback:()=>void;onerror:()=>void;timeout:number;ontimeout:()=>void})=>void};google?:{picker?:PickerApi}};
let loading:Promise<PickerApi>|undefined;
export function loadGooglePicker():Promise<PickerApi>{
 if(loading)return loading;
 const w=window as GoogleWindow;
 loading=new Promise<PickerApi>((resolve,reject)=>{
  let script:HTMLScriptElement|undefined;const fail=()=>{clearTimeout(timer);script?.remove();reject(Error('PICKER_UNAVAILABLE'));};
  const timer=setTimeout(fail,15000);
  function ready(){if(!w.gapi){fail();return;}w.gapi.load('picker',{callback:()=>{clearTimeout(timer);const picker=w.google?.picker;picker?resolve(picker):fail();},onerror:fail,timeout:10000,ontimeout:fail});}
  if(w.gapi){ready();return;}script=document.createElement('script');script.src='https://apis.google.com/js/api.js';script.async=true;script.onload=ready;script.onerror=fail;document.head.append(script);
 }).catch(e=>{loading=undefined;throw e;});return loading;
}
export function pickGoogleDoc(api:PickerApi,raw:unknown,signal:AbortSignal):Promise<string|null>{
 const input=pickerInput(raw);signal.throwIfAborted();
 return new Promise((resolve,reject)=>{
  let picker:ReturnType<Builder['build']>|undefined,finished=false;
  function finish(id:string|null,error?:Error){if(finished)return;finished=true;signal.removeEventListener('abort',abort);picker?.setVisible(false);error?reject(error):resolve(id);}
  function abort(){finish(null,Error('ABORTED'));}
  function callback(rawEvent:unknown){if(!rawEvent||typeof rawEvent!=='object')return;const event=rawEvent as {action?:string;docs?:{id?:unknown;mimeType?:unknown}[]};if(event.action===api.Action.CANCEL){finish(null);return;}
   if(event.action===api.Action.PICKED){const d=event.docs?.[0];if(event.docs?.length!==1||!googleDocumentId(d?.id)||d.mimeType!==undefined&&d.mimeType!=='application/vnd.google-apps.document'){finish(null,Error('INVALID_SELECTION'));return;}finish(d.id);}
  }
  try{const view=new api.DocsView();view.setMimeTypes('application/vnd.google-apps.document');picker=new api.PickerBuilder().setAppId(input.appId).setDeveloperKey(input.developerKey).setOAuthToken(input.accessToken).setOrigin(location.origin).addView(view).setCallback(callback).build();signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();else picker.setVisible(true);}catch{finish(null,Error('PICKER_UNAVAILABLE'));}
 });
}
