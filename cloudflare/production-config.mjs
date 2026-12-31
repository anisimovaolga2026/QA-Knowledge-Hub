// Approved QA Hub backend only. No private Google OAuth or elevated keys.
import {TEST_REF,TEST_URL,stageHeaders} from './stage-config.mjs';
export function productionConfig(env){
 if(env.QAH_PRODUCTION_CONFIRM!=='YES'||env.QAH_PRODUCTION_PROJECT_REF!==TEST_REF)throw Error('Explicit QA Hub production confirmation required');
 const key=env.QAH_PRODUCTION_PUBLISHABLE_KEY;
 if(typeof key!=='string'||!/^sb_publishable_[a-zA-Z0-9_-]{10,200}$/.test(key))throw Error('Publishable key required');
 if(Object.keys(env).some(k=>/^(?:QAH_PRIVATE_|SUPABASE_(?:SERVICE_ROLE|SECRET))/.test(k)&&env[k]))throw Error('Private or elevated configuration forbidden');
 return {VITE_QAH_PREVIEW_ONLY:'false',VITE_QAH_STAGE_ONLY:'false',VITE_QAH_EMAIL_STAGE:'false',VITE_QAH_NATIVE_PRODUCTION:'true',VITE_SUPABASE_URL:TEST_URL,VITE_SUPABASE_PUBLISHABLE_KEY:key,VITE_DEMO_CONTENT:'false',VITE_PUBLIC_CONTENT_URL:'/api/public-content'};
}
export const productionHeaders=stageHeaders; // noindex/no-store retained for pilot
