import 'server-only';
import {createClient} from '@supabase/supabase-js';
import {connect} from './storage.js';

export function workspace(owner){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
 if(process.env.VERCEL_ENV!=='production'||url!=='https://ptrnjzmcehrhbsfxntgw.supabase.co')throw Error('Not production');
 return connect(createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY,{
   auth:{persistSession:false,autoRefreshToken:false},
   global:{fetch:(url,options)=>fetch(url,{...options,cache:'no-store'})}
 }),owner);
}
