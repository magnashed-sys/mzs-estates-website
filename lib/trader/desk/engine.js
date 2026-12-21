export const H=3600000, FEE=.0025, HALF=.0005, FLOOR=475, BUDGET=500;
export const symbols=['BTC','ETH'], extra=['XDC','PEPE','FLR','NEAR','AVAX','FIL','RENDER','RSR','PENGU','VET','FET','ZRX','INJ'];
export const hour=t=>Math.floor(t/H)*H;
const positive=x=>Number.isFinite(x)&&x>0;
const number=x=>(typeof x==='number'||typeof x==='string'&&x.trim()!=='')?Number(x):NaN;
export function candles(data,end){
  if(!Array.isArray(data)||!Number.isSafeInteger(end)||end%H)throw Error('Ongeldige uurgegevens');
  const list=data.map(r=>{
    if(!Array.isArray(r)||r.length!==6)throw Error('Onvolledig koersuur');
    return r.map(number)
  });
  if(list.some(x=>!Number.isSafeInteger(x[0])||x[0]%H||x[0]>end))throw Error('Uurgrens klopt niet');
  const rows=list.filter(x=>x[0]<end).sort((a,b)=>a[0]-b[0]);
  if(rows.length<745||rows.at(-1)[0]!==end-H)throw Error('Onvoldoende recente uurkoersen');
  rows.forEach(([t,o,h,l,c,v],i)=>{
    if(![t,o,h,l,c,v].every(positive)||h<Math.max(o,c)||l>Math.min(o,c)||(i&&t!==rows[i-1][0]+H))throw Error('Onderbreking of fout in uurgegevens');
  });
  return rows.slice(-745)
}
export function ticker(raw,sym,now){
  if(!Array.isArray(raw))throw Error('Onbekend koersformaat');
  const rows=raw.filter(r=>r?.market===sym+'-EUR');
  if(rows.length!==1)throw Error(sym+' ontbreekt of komt dubbel voor');
  const {bid,ask,bidSize,askSize,open,last,timestamp}=rows[0];
  const [b,a,bs,as,o,p,t]=[bid,ask,bidSize,askSize,open,last,timestamp].map(number);
  if(![b,a,bs,as,o,p,t].every(positive)||a<b)throw Error('Ongeldige bied- of laatprijs voor '+sym);
  if(!Number.isSafeInteger(t)||now-t>35000||t-now>5000)throw Error('Koerstijd ongeldig. Controleer de apparaatklok.');
  return {sym,b,a,bs,as,o,p,t,spread:2*(a-b)/(a+b)};
}
export function avg(r,n,i=r.length-1){
  if(i<n-1)return null;
  let v=0;for(let j=i-n+1;j<=i;j++)v+=r[j][4]; return v/n
}
export function trend(r,i=r.length-1){
  const fast=avg(r,8,i),slow=avg(r,24,i),prev=avg(r,8,i-1)-avg(r,24,i-1);
  return {fast,slow,up:fast>slow&&prev<=0,close:r[i][4],end:r[i][0]+H}
}
export function blank(){
 return {cash:BUDGET,pos:null,fees:0,halt:false,count:0,win:0}
}
export function entry(cash,price){
 const qty=Math.floor(Math.min(cash,BUDGET)/(1+2*FEE)/price*1e8)/1e8;
 const value=qty*price,fee=value*FEE;
 return {qty,price,fee,cost:value+fee,reserve:fee}
}
export function liquidation(pos,price){return pos.qty*price*(1-FEE)}
export function value(s,bid){return s.pos?s.cash+liquidation(s.pos,bid):s.cash}
export function propose(s,stats){
 if(s.pos){
   const {sym,price}=s.pos,x=stats[sym];
   if(s.halt||value(s,x.close*(1-HALF))<=FLOOR)return {side:'sell',sym,reason:'Proefgrens bereikt',stop:true};
   if(x.close<=price*.98)return {side:'sell',sym,reason:'Koersverlies van 2% of meer'};
   if(x.close>=price*1.04)return {side:'sell',sym,reason:'Koerswinst van 4% of meer'};
   if(x.down??(x.fast<=x.slow))return {side:'sell',sym,reason:x.exitText||'8-uursgemiddelde op of onder 24 uur'};
 }else if(!s.halt&&s.cash>FLOOR){
   for(const sym of symbols)if(stats[sym].up)return {side:'buy',sym,reason:stats[sym].entryText||'8-uursgemiddelde kruist omhoog'};
 }
 return null
}
// Pure position accounting. Only the journal can commit an approved live paper ticket.
export function account(s,order,price,at){
  if(!positive(price)||!symbols.includes(order.sym))throw Error('Onjuiste prijs of markt');
  if(order.side==='buy'){
    if(s.pos||s.halt||s.cash<=FLOOR)throw Error('Koop geblokkeerd');
    const e=entry(s.cash,price);
    if(!(e.qty>0)||e.cost+e.reserve>Math.min(BUDGET,s.cash)+1e-8)throw Error('Proefbudget overschreden');
    s.cash-=e.cost;s.fees+=e.fee;s.pos={...e,sym:order.sym,at};
    return e
  }
  if(order.side!=='sell'||s.pos?.sym!==order.sym)throw Error('Geen passende positie');
  const pos=s.pos,fee=pos.qty*price*FEE,net=liquidation(pos,price),profit=net-pos.cost;
  s.cash+=net;s.fees+=fee;s.count++;if(profit>0)s.win++;
  s.halt=!!(s.halt||order.stop||s.cash<=FLOOR);s.pos=null;
  return {qty:pos.qty,price,fee,net,profit,from:pos.at,entryPrice:pos.price,bothFees:fee+pos.fee}
}
export function risk(s,feed,order,now){
  if(!feed||!order||!s.running)return 'Geen actieve proef of koers';
  const h=hour(now);
  if(feed.end!==h||now-feed.at>35000||now<feed.at)return 'Koers verlopen';
  for(const sym of symbols){
    const q=feed.q[sym],x=feed.stats[sym];
    if(!q||!x||x.end!==h||q.sym!==sym||![q.a,q.b,q.bs,q.as,q.t,x.fast,x.slow,x.close].every(positive)||q.a<q.b||
       now-q.t>35000||q.t>now+5000||hour(q.t)!==h)return 'Gegevens ontbreken of zijn verlopen';
  }
  const check=propose(s,feed.stats);
  if(!check||check.sym!==order.sym||check.side!==order.side)return 'Signaal is gewijzigd';
  const q=feed.q[order.sym];
  if(2*(q.a-q.b)/(q.a+q.b)>.002)return 'Spread boven 0,20%';
  if(order.side==='buy'){
    const e=entry(s.cash,q.a);
    if(s.pos||s.halt||!(e.qty>0)||!(e.cost+e.reserve<=Math.min(BUDGET,s.cash)+1e-8))return 'Budget of positie blokkeert aankoop';
    if(q.as<e.qty)return 'Onvoldoende aanbod op de beste laatprijs';
    if(s.cash-e.cost+liquidation(e,q.b)<=FLOOR)return 'Proefgrens te dichtbij';
  }else if(!s.pos||s.pos.qty>q.bs)return 'Onvoldoende vraag op de beste biedprijs';
  return ''
}
export function replay(series,hours=720,measure=trend){
 const s=blank(),start=series.BTC.length-hours,steps=[],trades=[],curve=[BUDGET];
 if(start<25||series.BTC.length!==series.ETH.length)throw Error('Uurhistorie niet compleet');
 let peak=BUDGET,draw=0,drop=0;
 for(let i=start;i<series.BTC.length;i++){
   const t=series.BTC[i][0];
   if(series.ETH[i][0]!==t)throw Error('Uren van BTC en ETH verschillen');
   const stats={BTC:measure(series.BTC,i-1),ETH:measure(series.ETH,i-1)};
   const order=propose(s,stats);
   if(order){
     const result=account(s,order,series[order.sym][i][1]*(1+(order.side==='buy'?HALF:-HALF)),t);
     steps.push({t,...order,...result});
     if(order.side==='sell')trades.push(steps.at(-1))
   }
   const v=value(s,s.pos?series[s.pos.sym][i][4]*(1-HALF):0);
   if(v<=FLOOR)s.halt=true;
   curve.push(v);peak=Math.max(v,peak);
   if(1-v/peak>draw){draw=1-v/peak;drop=peak-v}
 }
 return {...s,steps,trades,curve,draw,drop,total:curve.at(-1),start:series.BTC[start][0],end:series.BTC.at(-1)[0]+H}
}
