import test from 'node:test';
import assert from 'node:assert/strict';
import {productionConfig,productionHeaders} from '../cloudflare/production-config.mjs';
import {TEST_REF,TEST_URL} from '../cloudflare/stage-config.mjs';
const env={QAH_PRODUCTION_CONFIRM:'YES',QAH_PRODUCTION_PROJECT_REF:TEST_REF,QAH_PRODUCTION_PUBLISHABLE_KEY:'sb_publishable_synthetic_key_only'};
test('production is native auth, not preview or stage, and uses live public API',()=>{
 const v=productionConfig({...env,VITE_DEMO_CONTENT:'true',VITE_SUPABASE_URL:'https://wrong.example'});
 assert.deepEqual([v.VITE_QAH_PREVIEW_ONLY,v.VITE_QAH_STAGE_ONLY,v.VITE_QAH_NATIVE_PRODUCTION,v.VITE_DEMO_CONTENT],['false','false','true','false']);
 assert.equal(v.VITE_SUPABASE_URL,TEST_URL);
 assert.equal(v.VITE_PUBLIC_CONTENT_URL,'/api/public-content');
});
test('production rejects wrong project, no approval, secrets and elevated config',()=>{
 for(const patch of [{QAH_PRODUCTION_CONFIRM:''},{QAH_PRODUCTION_PROJECT_REF:'unrelated'},{QAH_PRODUCTION_PUBLISHABLE_KEY:'sb_secret_test'},{SUPABASE_SERVICE_ROLE_KEY:'test'},{QAH_PRIVATE_GOOGLE_KEY:'test'}])assert.throws(()=>productionConfig({...env,...patch}));
});
test('pilot CSP permits only exact Supabase origin and denies indexing/framing',()=>{
 const headers=productionHeaders();
 assert.ok(headers.includes("connect-src 'self' "+TEST_URL+";"));
 assert.match(headers,/X-Robots-Tag: noindex, nofollow/);
 assert.match(headers,/frame-ancestors 'none'/);
});
