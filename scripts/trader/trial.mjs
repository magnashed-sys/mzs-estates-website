const markets='BTC ETH XDC PEPE FLR NEAR AVAX FIL RENDER RSR PENGU VET FET ZRX INJ GEN STRN ANTS CLEAR XTEN'.split(' ');
const ID='CT20-20261220-224832',START=1797806912000,END=START+30*86400000,Q=900000;
const finite=Number.isFinite,integer=Number.isSafeInteger;
const ok=x=>{if(!x)throw new Error('Invalid snapshot')};
const num=x=>{ok(finite(x)&&x>=0);return x};
const count=x=>{ok(integer(x)&&x>=0);return x};
const flag=x=>{ok(typeof x==='boolean');return x};
const same=(x,y)=>Math.abs(x-y)<0.00001;
const price=x=>{ok(num(x)>0);return x};
const ret=x=>{ok(finite(x)&&x>=.02);return x};
export function cleanTrial(d,now=Date.now()){
 const {id,start,end,rev,checked,asof,closed,position:p,markets:all,trades,log,cash,value}=d;
 ok(id===ID&&start===START&&end===END&&count(rev)<10000);
 ok(integer(checked)&&checked>=START&&checked<=now+120000);
 ok(asof===Math.floor(Math.min(checked,END)/Q)*Q && flag(closed)===(checked>=END));
 ok(Object.keys(all).length===20&&Array.isArray(trades)&&trades.length<=3000&&Array.isArray(log)&&log.length===rev+1);
 ok(num(cash)>=0&&num(value)>=0&&num(d.maxdd)<=1);
 const clean={id,start,end,rev,checked,asof,closed,cash,value,floor:flag(d.floor),maxdd:d.maxdd,markets:{},position:null,trades:[]};
 for(const k of markets){
   const m=all[k],row=clean.markets[k]={};
   for(const name of ['signals','qualified','errors','examples','n','missing'])row[name]=count(m[name]);
   ok(m.qualified<=m.signals&&integer(m.through)&&m.through<=asof);
   ok(m.observed==null||integer(m.observed)&&m.observed<=m.through);
   row.observed=m.observed??null;row.price=m.price==null?null:price(m.price);
   ok(m.examples?finite(m.expected):m.expected===null);
   row.expected=m.expected;row.lastSignal=flag(m.lastSignal);row.eligible=flag(m.eligible);
   ok(!row.eligible||m.examples>=8&&m.expected>=.02)
 }
 let balance=500,prev=START;
 for(const t of trades){
   const {k,start:a,end:b,net,gross,entry,exit,qty,fees,execution,why}=t;
   ok(markets.includes(k)&&integer(a)&&integer(b)&&prev<=a&&a<=b&&b<=asof);
   ok(['stop','doel','patroon','24 uur','datagat','proefgrens','eindwaardering'].includes(why));
   ok(finite(net)&&finite(gross)&&finite(execution)&&execution>=-1e-7);
   ok(same(gross-num(fees)-execution,net)&&same((price(exit)-price(entry))*price(qty)-fees,net));
   balance+=net;ok(same(balance,t.balance));prev=b;
   clean.trades.push({k,start:a,end:b,entry,exit,qty,net,gross,fees,execution,why,expected:ret(t.expected),balance})
 }
 if(p){
   ok(!closed&&markets.includes(p.k)&&integer(p.t)&&prev<=p.t&&p.t<=checked&&p.t<END);
   ok(same(cash+price(p.spent),balance)&&value>=cash&&same(price(p.buy)*price(p.q)*1.0025,p.spent));
   clean.position={k:p.k,t:p.t,spent:p.spent,buy:p.buy,q:p.q,expected:ret(p.expected)}
 }else ok(same(balance,cash)&&same(cash,value));
 let last=0;
 clean.curve=log.map(row=>{
   const [stamp,bar,received,worth]=row;
   ok(integer(stamp)&&stamp>=START&&stamp>=last&&stamp<=checked&&integer(bar)&&bar<=asof&&count(received)<=20);
   last=stamp;return [Math.min(stamp,END),num(worth)]
 });
 ok(last===checked&&same(clean.curve.at(-1)[1],value));
 return clean
}

import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';

// Pure conversion of the confirmed journal. No API credentials, writes or network.
const data=cleanTrial(JSON.parse(readFileSync(process.argv[2],'utf8')));
const payload=gzipSync(JSON.stringify(data)).toString('base64');
const digest=createHash('sha256').update(payload).digest('hex');
console.log(JSON.stringify({rev:data.rev,payload,digest}));
