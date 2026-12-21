import {hour} from './desk/engine.js';
import {due,requests} from './core/follow.js';
import {record,summary} from './core/monitor.js';

const bit='https://api.bitvavo.com/v2/';
const sol='https://api.geckoterminal.com/api/v2/networks/solana/';
async function read(url){
 const r=await fetch(url,{headers:{Accept:'application/json'},cache:'no-store',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(11500)});
 if(!r.ok)throw Error('Source unavailable');
 return r.json();
}
export async function dataset(){
 const candles=await Promise.all(['BTC','ETH'].map(k=>read(bit+k+'-EUR/candles?interval=1h&limit=780')));
 const tickers=await read(bit+'ticker/24h');
 return [tickers.filter(t=>t.market?.endsWith('-EUR')),...candles];
}
async function follow(desk,end){
 const out={};
 await Promise.all(Object.entries(requests(due(desk,end))).map(async ([h,ids])=>{
   if(ids.length<=20&&ids.every(a=>/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a)))
    out[h]=await read(sol+'pools/multi/'+ids.join(',')).catch(()=>null);
 }));
 return out;
}
export async function observe({desk,store}){
 const end=hour(Date.now()),prev=summary(desk);
 if(prev.end===end&&prev.healthy&&!prev.partial.length)return prev;
 const daily={};
 const [markets,solana,tracked]=await Promise.all([
  read(bit+'markets'),read(sol+'new_pools?include=base_token%2Cquote_token&page=1').catch(()=>null),
  follow(desk,end),...prev.daily.filter(k=>/^[A-Z0-9]{1,18}$/.test(k)).slice(0,8).map(async k=>{
    daily[k]=await read(bit+k+'-EUR/candles?interval=1d&limit=120').catch(()=>null);
  })
 ]);
 const raw=await dataset();
 if(hour(Date.now())!==end||!Array.isArray(markets))throw Error('Invalid hour');
 const checked=summary(await record(store,desk,{raw,markets,solana,daily,follow:tracked}));
 if(checked.end!==end||checked.strategies!==3||!checked.healthy)throw Error('Unconfirmed hour');
 return checked;
}
