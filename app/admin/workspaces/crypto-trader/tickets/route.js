import {requireEstateAdmin} from '../../../../../lib/security/estate-properties';
import {canOpenTrader} from '../access';
import {workspace} from '../../../../../lib/trader/server.js';
import {dataset} from '../../../../../lib/trader/public-data.js';
import {ticket} from '../../../../../lib/trader/core/monitor.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=45;
export async function POST(request){
 const fail=status=>Response.json({error:'Controleer je sessie en vernieuw het logboek.'},{status,headers:{'Cache-Control':'no-store'}});
 const url=new URL(request.url);
 if(!['https://www.mzsgroup.com','https://mzsgroup.com'].includes(url.origin)
   ||request.headers.get('origin')!==url.origin||url.search
   ||request.headers.get('x-trader-operation')!=='research'
   ||request.headers.get('content-type')?.split(';')[0]!=='application/json')return fail(403);
 const {db,user}=await requireEstateAdmin();
 if(!await canOpenTrader(db,user.id))return fail(404);
 try{
  if(Number(request.headers.get('content-length'))>2048)return fail(413);
  const raw=await request.text();
  if(raw.length>2048)return fail(413);
  const {op,index,rev,ticket:id,price,shownAt,approve}=JSON.parse(raw);
  if(!['review','decision'].includes(op)||typeof id!=='string')return fail(400);
  const {desk,store}=await workspace(user.id);
  return await ticket(desk,op,{index,rev,ticket:id,price,shownAt,approve},dataset,store);
 }catch{return fail(503)}
}
