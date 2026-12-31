// Reviewed staging boundary: never use a production project, never handle a secret key.
export const TEST_REF='kvtsvhnlctajkbzzgvdz';
export const TEST_URL='https://'+TEST_REF+'.supabase.co';
export function stageConfig(env){
 if(env.QAH_STAGE_CONFIRM!=='YES'||env.QAH_STAGE_PROJECT_REF!==TEST_REF)throw Error('Explicit dedicated test project confirmation required');
 const key=env.QAH_STAGE_PUBLISHABLE_KEY;
 if(typeof key!=='string'||!/^sb_publishable_[a-zA-Z0-9_-]{10,200}$/.test(key))throw Error('Publishable key required');
 if(Object.keys(env).some(k=>/^(?:QAH_PRIVATE_|SUPABASE_(?:SERVICE_ROLE|SECRET))/.test(k)&&env[k]))throw Error('Private or elevated configuration forbidden');
 return {VITE_QAH_PREVIEW_ONLY:'false',VITE_QAH_STAGE_ONLY:'true',VITE_QAH_EMAIL_STAGE:env.QAH_STAGE_EMAIL_E2E==='YES'?'true':'false',VITE_SUPABASE_URL:TEST_URL,VITE_SUPABASE_PUBLISHABLE_KEY:key,VITE_DEMO_CONTENT:'false',VITE_PUBLIC_CONTENT_URL:'/api/public-content'};
}
export function stageHeaders(){
 return `/*
  Cache-Control: no-store
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: no-referrer
  X-Robots-Tag: noindex, nofollow
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' ${TEST_URL}; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'
  Strict-Transport-Security: max-age=31536000
`;
}
