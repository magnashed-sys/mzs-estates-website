import {gunzipSync} from 'node:zlib';
import {notFound} from 'next/navigation';
import {requireEstateAdmin} from '../../../../../../lib/security/estate-properties';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const types = new Map([['html','text/html'],['js','text/javascript'],['css','text/css'],['json','application/json']]);
export async function GET(_req: Request,ctx:{params:Promise<{asset:string}>}){
 const {asset}=await ctx.params;
 if(!/^[a-z0-9-]+\.(js|css|json|html)$/.test(asset)) notFound();
 const {db,user}=await requireEstateAdmin();
 const {data,error}=await db.from('mzs_trader_files').select('payload')
   .eq('owner_id',user.id).eq('name',asset).maybeSingle();
 if(error||!data?.payload) notFound();
 const body=gunzipSync(Buffer.from(data.payload,'base64'),{maxOutputLength:8388608}).toString('utf8');
 return new Response(body,{headers:{
   'Content-Type':types.get(asset.split('.')[1])+'; charset=utf-8',
   'X-Content-Type-Options':'nosniff','X-Frame-Options':'SAMEORIGIN',
   'Cache-Control':'private, no-store, max-age=0','Referrer-Policy':'no-referrer',
   'Cross-Origin-Resource-Policy':'same-origin','X-Robots-Tag':'noindex, nofollow',
   'Content-Security-Policy':"default-src 'none'; script-src 'self'; connect-src 'self' https://api.bitvavo.com https://api.geckoterminal.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'self'; form-action 'none'"
 }});
}
