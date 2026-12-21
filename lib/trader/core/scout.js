import {H,FEE,ticker} from '../desk/engine.js';
export const seed=['GEN','STRN','ANTS','CLEAR','XTEN'];
const valid=s=>typeof s==='string'&&/^[A-Z0-9]{1,18}$/.test(s);
export function registry(markets,previous,at){
 const all=markets.filter(m=>m.quote==='EUR'&&m.market===m.base+'-EUR'&&valid(m.base));
 if(all.length<50||!['BTC','ETH'].every(k=>all.some(m=>m.base===k&&m.status==='trading')))throw Error('Marktenlijst niet compleet');
 const known=new Set(previous?.known||[]);
 if(known.size&&all.length<known.size*0.75)throw Error('Marktenlijst onvolledig');
 const seen={...previous?.seen};
 for(const m of all){
   if(previous&&!known.has(m.base))seen[m.base]=at;
   known.add(m.base)
 }
 const choices=[...new Set([...Object.keys(seen).sort((a,b)=>seen[b]-seen[a]).filter(k=>at-seen[k]<30*24*H),...seed])].slice(0,15);
 return {known:[...known],seen,choices}
}
function n(x){return typeof x==='number'||typeof x==='string'&&x.trim()?Number(x):NaN}
export function depth(book,sym,dec,now,budget=500){
 const t=Math.floor(n(book?.timestamp)/1e6);
 if(!Number.isFinite(t)||book.market!==sym+'-EUR'||now-t>35000||t-now>5000||!Number.isInteger(dec)||dec<0||dec>12)throw Error('Ongeldige orderboektijd');
 const ladder=(arr,side)=>{
   if(!Array.isArray(arr)||!arr.length)throw Error('Lege zijde');
   return arr.map((r,i)=>{
    if(!Array.isArray(r)||r.length!==2||!r.every(x=>Number.isFinite(n(x))&&n(x)>0)||i>0&&side*(n(r[0])-n(arr[i-1][0]))<=0)throw Error('Onjuist prijsniveau');
    return r.map(n)
   })
 };
 const sells=ladder(book.asks,1),buys=ladder(book.bids,-1);
 if(sells[0][0]<buys[0][0])throw Error('Gekruist boek');
 const run=(rows,amount,byCash=false)=>{
   let left=amount,qty=0,cost=0;
   for(const [p,size] of rows){
    const take=Math.min(size,byCash?left/p:left);
    qty+=take;cost+=take*p;left=Math.max(0,left-(byCash?take*p:take));
    if(left<=amount*1e-10)break;
   }
   return {qty,cost,left,full:left<=amount*1e-9}
 };
 const target=budget/(1+FEE),buy=run(sells,target,true);
 const q=Math.floor(buy.qty*10**dec)/10**dec;
 if(!buy.full||q<=0)return {t,why:'Te weinig aanbod',available:buy.cost};
 const entry=run(sells,q),sale=run(buys,q);
 if(!sale.full)return {t,why:'Te weinig vraag',available:sale.cost};
 const rem=budget-entry.cost*(1+FEE),after=rem+sale.cost*(1-FEE);
 return {t,qty:q,avgBuy:entry.cost/q,avgSell:sale.cost/q,bid:buys[0][0],ask:sells[0][0],net:after,loss:budget-after,fees:(entry.cost+sale.cost)*FEE}
}
export function listCoins(reg,markets,raw,now,old){
 return reg.choices.map(sym=>{
  const m=markets.find(x=>x.market===sym+'-EUR');
  const prev=old?.find(x=>x.sym===sym);
  const obj={sym,first:reg.seen[sym]||null,day:prev?.day||null,initial:prev?.initial||null,dec:m?.quantityDecimals,category:m?.feeCategory,status:m?.status||'onbekend'};
  if(m?.status==='trading')try{
    const q=ticker(raw,sym,now),v=n(raw.find(r=>r.market===sym+'-EUR')?.volumeQuote);
    obj.q=q;obj.volume=Number.isFinite(v)&&v>=0?v:null;
    obj.initial??=q.p;obj.change=q.p/obj.initial
  }catch{}
  return obj
 })
}
const addr=s=>typeof s==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
const clean=s=>String(s||'').replace(/[^a-zA-Z0-9_+.-]/g,'').slice(0,18);
export function pools(payload,now){
 const data=payload?.data;if(!Array.isArray(data))throw Error('Geen poolgegevens');
 const seen=new Set(),res=[];
 for(const p of data.slice(0,30)){
  const a=p.attributes,ts=Date.parse(a?.pool_created_at),id=a?.address,mint=p.relationships?.base_token?.data?.id?.replace(/^solana_/,'');
  if(!addr(id)||!addr(mint)||seen.has(id)||!Number.isFinite(ts)||ts>now+5000||now-ts>24*H)continue;
  seen.add(id);
  const toNum=x=>Number.isFinite(n(x))&&n(x)>=0?n(x):null;
  const name=clean(a.name?.split('/')[0])||mint.slice(0,6);
  const usd=toNum(a.base_token_price_usd),liq=toNum(a.reserve_in_usd),volume=toNum(a.volume_usd?.h1),tx=a.transactions?.h1;
  const buys=toNum(tx?.buys),sells=toNum(tx?.sells),sellers=toNum(tx?.sellers);
  res.push({id,mint,name,ts,usd,liq,volume,buys,sells,sellers,dex:clean(p.relationships?.dex?.data?.id),why:!liq||!usd||sells==null||volume==null?'Gegevens ontbreken':!sells?'Geen verkopen gezien':liq<10000?'Liquiditeit onder $10.000':sellers==null||sellers<3?'Weinig verkopers':'Tokencontrole ontbreekt'})
 }
 return res
}
