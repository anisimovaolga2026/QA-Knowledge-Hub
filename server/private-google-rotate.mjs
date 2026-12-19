// Offline maintenance. No previous key in the regular worker or frontend.
import pg from 'pg';
import {privateConfig,readPrivateKey} from './private-google-config.mjs';
import {postgresConnectionConfig,acquirePrivateWorker,rotatePrivateStates} from './private-google-postgres.mjs';
let pool,guard,lost;
try{
 if(process.env.QAH_PRIVATE_GOOGLE_ROTATE_CONFIRM!=='YES'||process.env.QAH_PRIVATE_GOOGLE_STORE!=='postgres')throw Error('Explicit offline rotation required');
 const {config,key}=await privateConfig(),previousKey=readPrivateKey(process.env.QAH_PRIVATE_GOOGLE_PREVIOUS_KEY);
 if(previousKey.equals(key))throw Error('Distinct keys required');
 pool=new pg.Pool(postgresConnectionConfig({database:config.database,projectUrl:config.supabaseUrl,ca:config.database?.ca}));
 pool.on('error',()=>{console.error('Rotation database pool error');});
 guard=await acquirePrivateWorker(pool);
 lost=()=>{console.error('Rotation lost database singleton; retry offline with both keys');process.exit(1);};
 guard.once('error',lost);guard.once('end',lost);
 const n=await rotatePrivateStates({db:pool,key,previousKey});
 guard.removeListener('error',lost);guard.removeListener('end',lost);
 console.log('Private state rotation completed; rows rewritten: '+n);
}catch{console.error('Rotation incomplete or rejected; keep both keys and review offline configuration');process.exitCode=1;}
finally{if(guard){guard.removeListener('error',lost);guard.removeListener('end',lost);guard.release(true);}if(pool)await pool.end().catch(()=>{process.exitCode=1;});}
