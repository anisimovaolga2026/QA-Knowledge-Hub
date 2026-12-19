// These helpers never authorize a user; the SDK and verified server identity do.
export function authRedirect(href:string):string {
 const u=new URL(href);
 if(u.protocol!=='https:'&&!(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))throw Error('UNSAFE_AUTH_ORIGIN');
 return u.origin+u.pathname;
}
export type AuthCallback={kind:'none'}|{kind:'code';code:string;flowId?:string}|{kind:'error'};
export function parseAuthCallback(href:string):AuthCallback {
 const u=new URL(href),q=u.searchParams,h=new URLSearchParams(u.hash.slice(1));
 if(q.has('error')||q.has('error_code')||q.has('error_description')||h.has('error')||h.has('error_code')||h.has('access_token')||h.has('refresh_token'))return {kind:'error'};
 if(!q.has('code'))return {kind:'none'};
 const codes=q.getAll('code'),flows=q.getAll('sb_flow_id');
 if(codes.length!==1||!codes[0]||codes[0].length>2048||flows.length>1||flows.some(f=>!f||f.length>256))return {kind:'error'};
 return {kind:'code',code:codes[0],...(flows.length?{flowId:flows[0]}:{})};
}
export function validNewPassword(password:string,confirmation:string):boolean {
 return password.length>=12&&password.length<=128&&password===confirmation;
}
export function recoveryRequired(owner:string,marker:string|null):boolean {return marker!==null&&marker===owner;}
export function callbackOutcome(redirectType:string|null,owner:string|undefined):'recovery'|'confirmed'|'error' {
 if(!owner)return 'error';
 return redirectType==='recovery'?'recovery':redirectType===null||redirectType===''?'confirmed':'error';
}
