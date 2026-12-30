import {H,hour} from '../desk/engine.js';
export const horizons=[1,24,168];
const address=s=>typeof s==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
// Keep the first valid sample in each hour for seven days.
export function samples(old,end){
 const byHour={...old.state.poolSamples};
 for(const time of Object.keys(byHour))if(Number(time)<end-168*H)delete byHour[time];
 const at=old.obs.poolAt;
 if(at && hour(at)===old.end && !byHour[old.end]){
   const list=old.obs.pools.filter(p=>address(p.id)&&address(p.mint)).slice(0,20);
   if(list.length)byHour[old.end]={at,list};
 }
 return byHour;
}
export function due(old,end){
 const batches={},past=samples(old,end);
 for(const h of horizons)if(past[end-h*H])batches[h]=past[end-h*H];
 return batches;
}
export function requests(batches){
 return Object.fromEntries(Object.entries(batches).map(([h,b])=>[h,b.list.map(p=>p.id)]))
}
function classify(p,rows){
 const matches=rows.filter(r=>r?.attributes?.address===p.id);
 const a=matches[0]?.attributes;
 const missing=why=>({name:p.name,id:p.id,mint:p.mint,why});
 if(!p.usd||!Number.isFinite(p.usd)||p.usd<=0)return missing('Geen startkoers');
 if(matches.length!==1)return missing(matches.length?'Tegenstrijdige bron':'Pool ontbreekt');
 if(matches[0]?.relationships?.base_token?.data?.id!=='solana_'+p.mint||Date.parse(a.pool_created_at)!==p.ts)return missing('Afwijkende identiteit');
 const px=Number(a.base_token_price_usd),ratio=px/p.usd;
 if(!Number.isFinite(ratio)||ratio<=0)return missing('Geen geldige koers');
 const sells=Number(a.transactions?.h1?.sells),vol=Number(a.volume_usd?.h1),liquidity=Number(a.reserve_in_usd);
 if(!Number.isSafeInteger(sells)||sells<=0||!(vol>0&&Number.isFinite(vol)))return missing('Geen bevestigde verkoop in 1u');
 if(!(liquidity>0&&Number.isFinite(liquidity)))return missing('Geen bevestigde liquiditeit');
 const raw=a.transactions?.h1?.sellers;
 const sellers=(typeof raw==='number'||typeof raw==='string'&&raw.trim())?Number(raw):null;
 return {name:p.name,id:p.id,mint:p.mint,ratio,liquidity,sells,ts:p.ts,usd:px,liq:liquidity,volume:vol,
   sellers:Number.isSafeInteger(sellers)&&sellers>=0?sellers:null}
}
export function track(prev,batches,responses,now){
 const totals=structuredClone(prev||{}),end=hour(now),failed=[];
 for(const h of horizons){
  const b=batches[h],existing=totals[h];
  if(!b||existing?.end===end)continue;
  const rows=responses?.[h]?.data;
  if(!Array.isArray(rows)){failed.push(h);continue}
  const t=existing||{n:0,missing:0,up:0,flat:0,down:0,x2:0,x10:0,x100:0};
  const latest=b.list.map(p=>Math.abs(now-b.at-h*H)>H/2?{name:p.name,id:p.id,mint:p.mint,why:'Buiten meetvenster'}:classify(p,rows));
  for(const {ratio} of latest){
    t.n++;
    if(!ratio){t.missing++;continue}
    t[ratio>1?'up':ratio<1?'down':'flat']++;
    for(const x of [2,10,100])if(ratio>=x)t['x'+x]++
  }
  totals[h]={...t,latest,at:now,from:b.at,end}
 }
 return {totals,failed}
}
