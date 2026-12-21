import {timingSafeEqual} from 'node:crypto';
import {workspace} from '../../../../lib/trader/server.js';
import {observe} from '../../../../lib/trader/public-data.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
export async function GET(request){
 const secret=process.env.CRON_SECRET;
 const actual=Buffer.from(request.headers.get('authorization')||''),expected=Buffer.from('Bearer '+secret);
 const reply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
 if(!secret||actual.length!==expected.length||!timingSafeEqual(actual,expected))return reply(401,{ok:false});
 try{
  const {revision,end,partial}=await observe(await workspace());
  return reply(200,{revision,end,partial});
 }catch{return reply(503,{ok:false})}
}
