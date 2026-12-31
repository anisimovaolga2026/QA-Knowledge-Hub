import test from 'node:test';
import assert from 'node:assert/strict';
import {authStorage} from '../src/features/workspace/authStorage.ts';
import {createClient} from '@supabase/supabase-js';
function memory(){
 const m=new Map();
 return {get length(){return m.size},key(i){return [...m.keys()][i]??null},getItem(k){return m.get(k)??null},setItem(k,v){m.set(k,v)},removeItem(k){m.delete(k)}};
}
const key='sb-project-auth-token',slot=key+'-flow-abcdefgh-code-verifier',index=key+'-flows-code-verifier',legacy=key+'-code-verifier';
test('new tab shares PKCE slot/index/fallback but never sessions or recovery marker',()=>{
 const shared=memory(),one=authStorage(memory(),shared,key),two=authStorage(memory(),shared,key);
 for(const k of [slot,index,legacy]){one.setItem(k,'synthetic');assert.equal(two.getItem(k),'synthetic');}
 for(const k of [key,key+'-user','qah:recovery-owner',key+'-flow-short-code-verifier','other-code-verifier']){one.setItem(k,'private');assert.equal(two.getItem(k),null);assert.equal(shared.getItem(k),null);}
 two.removeItem(slot);assert.equal(one.getItem(slot),null);
});
test('expiry and corrupt values fail closed; unrelated storage preserved',()=>{
 let t=100;const shared=memory(),one=authStorage(memory(),shared,key,()=>t);
 one.setItem(slot,'synthetic');shared.setItem('unrelated','keep');t+=3600000;
 assert.equal(one.getItem(slot),null);assert.equal(shared.getItem(slot),null);
 shared.setItem(legacy,'malformed');authStorage(memory(),shared,key,()=>t);assert.equal(shared.getItem(legacy),null);assert.equal(shared.getItem('unrelated'),'keep');
});
test('different flow slots do not overwrite each other',()=>{
 const shared=memory(),one=authStorage(memory(),shared,key),two=authStorage(memory(),shared,key);
 const b=key+'-flow-ijklmnop-code-verifier';one.setItem(slot,'a');two.setItem(b,'b');two.removeItem(b);assert.equal(one.getItem(slot),'a');
});
test('SDK real recovery initiation and PKCE exchange across two independent session stores',async()=>{
 const shared=memory(),a=memory(),b=memory();let challenge,redirect,used=false,exchanges=0;
 const user={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',aud:'authenticated',role:'authenticated',email:'synthetic@example.invalid',app_metadata:{},user_metadata:{},created_at:'2026-01-01T00:00:00Z'};
 const mock=async(input,init)=>{
  const u=new URL(typeof input==='string'?input:input.url);
  const body=init?.body?JSON.parse(init.body):{};
  if(u.pathname.endsWith('/recover')){challenge=body.code_challenge;redirect=u.searchParams.get('redirect_to');return Response.json({});}
  if(u.pathname.endsWith('/token')&&u.searchParams.get('grant_type')==='pkce'){
   exchanges++;assert.equal(body.auth_code,'synthetic-single-use-code');
   const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body.code_verifier));
   assert.equal(Buffer.from(digest).toString('base64url'),challenge);
   if(used)return Response.json({code:'flow_state_not_found',msg:'used'},{status:400});
   used=true;return Response.json({access_token:'synthetic-access',refresh_token:'synthetic-refresh',token_type:'bearer',expires_in:3600,user});
  }
  if(u.pathname.endsWith('/logout'))return new Response(null,{status:204});
  throw Error('Unexpected request '+u.pathname);
 };
 const make=storage=>createClient('https://project.supabase.co','synthetic-key',{auth:{storageKey:key,storage,flowType:'pkce',persistSession:true,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:mock}});
 const first=make(authStorage(a,shared,key)),second=make(authStorage(b,shared,key));
 try{
  assert.equal((await first.auth.resetPasswordForEmail(user.email,{redirectTo:'https://app.example.invalid/'})).error,null);
  assert.equal(redirect,'https://app.example.invalid/');
  // SDK defaults to the legacy fixed verifier unless experimental flow IDs are enabled.
  assert.equal(a.getItem(key),null);
  let event;const sub=second.auth.onAuthStateChange((e)=>{if(e==='PASSWORD_RECOVERY')event=e;}).data.subscription;
  const result=await second.auth.exchangeCodeForSession('synthetic-single-use-code');sub.unsubscribe();
  assert.equal(result.error,null);assert.equal(result.data.user.id,user.id);assert.equal(event,'PASSWORD_RECOVERY');
  assert.equal(a.getItem(key),null);assert.equal(shared.getItem(key),null);assert.ok(b.getItem(key));
  assert.equal(shared.getItem(legacy),null);
  const replay=await first.auth.exchangeCodeForSession('synthetic-single-use-code');assert.ok(replay.error);assert.equal(exchanges,1);
 }finally{await first.auth.stopAutoRefresh();await second.auth.stopAutoRefresh();}
});
