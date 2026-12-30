import {discover} from './discovery.js';
import {due,track} from './follow.js';
import {H,hour,candles,symbols,ticker,risk} from '../desk/engine.js';
import * as journal from '../desk/journal.js';
import {models,compare} from '../desk/models.js';
import {listCoins,pools,registry} from './scout.js';
const json=(x,status=200)=>Response.json(x,{status,headers:{'cache-control':'private, no-store'}});
function parse(input,now){
 const end=hour(now),raw=input[0],series={},q={};
 for(const [i,k] of symbols.entries()){
  series[k]=candles(input[i+1],end);q[k]=ticker(raw,k,now);
  if(hour(q[k].t)!==end)throw Error('Koers hoort bij een ander uur')
 }
 return {raw,end,series,q,at:now}
}
export function measure(f,m){
 const stats={};
 for(const k of symbols)stats[k]=m.measure(f.series[k]);
 return {q:f.q,end:f.end,at:f.at,stats}
}
export const summary=(r)=>r?{revision:r.rev,end:r.end,recorded:r.at,observed:r.obs.at,strategies:r.state.sessions.length,coins:r.obs.coins.length,pools:r.obs.pools.length,last:r.kind,healthy:!r.obs.failure,partial:r.obs.partial||[],daily:r.obs.coins.filter(c=>c.q&&!c.day).map(c=>c.sym),follow:Object.fromEntries(Object.entries(r.obs.follow||{}).map(([k,v])=>[k,v.n]))}:null;
function visible(r){
 if(!r)return null;
 const {known,seen,...state}=r.state;
 return {rev:r.rev,end:r.end,at:r.at,kind:r.kind,state,obs:r.obs}
}
function initial(now){
 const sessions=models.map(m=>({...journal.create(),prefix:m.id,started:true,running:true}));
 return {started:now,known:[],seen:{},sessions,recent:[]}
}
function finish(state,obs,kind,now){
 const events=[];
 for(const [i,s] of state.sessions.entries()){
   for(const e of s.events)events.push({...e,model:models[i].id});
   s.events=[]
 }
 state.recent=[...state.recent,...events].slice(-70);
 return [{end:obs.end,at:now,kind,state,obs},events]
}
export function processMarket(old,mkt,rawMarkets,rawPools,now,task=null){
 const state=old?structuredClone(old.state):initial(now),obs=old?structuredClone(old.obs):{};
 if(old&&old.end>mkt.end)throw Error('Koersgegevens zijn ouder dan de database.');
 const partial=[];
 if(task){
  for(const k of symbols)if(!old?.obs?.bars?.[k]||old.obs.bars[k][0]!==mkt.series[k].at(-1)[0]||old.obs.bars[k][4]!==mkt.series[k].at(-1)[4])throw Error('Uurslot verschilt van de vastgelegde meting.');
 }
 if(!task){
   if(Array.isArray(rawMarkets)){
    try{
     const reg=registry(rawMarkets,old?.state.known?.length?old.state:null,now);
     if(old&&!old.state.known?.length){
       for(const c of old.obs.coins)if(c.first)reg.seen[c.sym]=c.first;
       reg.choices=[...new Set([...Object.keys(reg.seen),...reg.choices])].slice(0,15);
     }
     state.known=reg.known;state.seen=reg.seen;
     obs.coins=listCoins(reg,rawMarkets,mkt.raw,now,obs.coins);obs.coinAt=now;
    }catch{partial.push('Bitvavo-markten')}
   }else partial.push('Bitvavo-markten');
   obs.coins??=[];
   if(rawPools){
    try{const items=pools(rawPools,now);if(!items.length)throw Error();obs.pools=items.slice(0,20);obs.poolAt=now}catch{partial.push('Solana')}
   }else partial.push('Solana');
   obs.pools??=[];obs.partial=partial;
   obs.test=compare(mkt.series).map(({id,total,fees,draw,count,win,start,end})=>({id,total,fees,draw,count,win,start,end}));
   obs.bars=Object.fromEntries(symbols.map(k=>[k,mkt.series[k].at(-1)]));
   obs.at=now;obs.end=mkt.end;obs.q=mkt.q;obs.signals=[];
   obs.gap=old?Math.max(0,(mkt.end-old.end)/H-1):0;
   obs.failure='';
 }
 for(const [i,m] of models.entries()){
  const s=state.sessions[i],f=measure(mkt,m);
  if(task){
    if(task.index===i){
      if(!s.pending||s.pending.id!==task.ticket||s.pending.end!==mkt.end)throw Error('Ticket niet meer geldig.');
      journal.decide(s,f,task.ticket,task.price,task.approve,now,task.shownAt);
    }
  }else{
    obs.signals.push(f.stats);
    if(!old)journal.event(s,'Proef gestart','€500 fictief. Goedkeuring per ticket vereist.');
    journal.process(s,f,now);
  }
 }
 return finish(state,obs,task?'decision':'hour',now)
}
export async function record(store,old,body,task=null){
 const stamp=Date.now();
 if(!task&&old&&old.end===hour(stamp)&&!old.obs.failure&&(!old.obs.partial?.length||stamp-old.obs.at<180000))return old;
 const {raw,markets,solana,daily}=body;
 const now=Date.now(),mkt=parse(raw,now);
 const [row,events]=processMarket(old,mkt,markets,solana,now,task);
 if(!task){
   const batches=due(old,mkt.end);
   const follow=track(old?.obs?.follow,batches,body.follow,now);
   row.obs.follow=follow.totals;
   if(follow.failed.length)row.obs.partial.push('Vervolgmeting Solana');
   if(old?.end===mkt.end&&hour(old.obs.poolAt)===mkt.end){
     row.obs.pools=old.obs.pools;row.obs.poolAt=old.obs.poolAt;
     row.obs.partial=row.obs.partial.filter(x=>x!=='Solana')
   }
   // Research cannot issue a ticket or block a normal hour on a bad sample.
   try{
     row.obs.discovery=discover(old?.obs.discovery,{batch:batches[1],follow:follow.totals,
       pools:row.obs.pools,poolAt:row.obs.poolAt,raw:mkt.raw,now});
     delete row.obs.discoveryError;
   }catch{row.obs.discoveryError='Onderzoek B2/B3 kon dit uur niet worden verwerkt.'}
 }
 if(!task)await Promise.all(row.obs.coins.filter(c=>!c.day&&c.q).slice(0,8).map(async c=>{
   try{
    const bars=daily?.[c.sym];if(!Array.isArray(bars)||!bars.length)return;
    const ts=bars.map(a=>Number(a[0]));
    const first=Math.min(...ts);
    if(Number.isSafeInteger(first)&&first>0&&first<=now&&ts.length<120)c.day=first
   }catch{}
 }));
 if(hour(Date.now())!==row.end)throw Error('Uur gewisseld. Opnieuw laden.');
 return store(old,row,events)
}

export async function ticket(prior, op, task, getRaw, store){
 try {
  if(!['review','decision'].includes(op))return json({error:'Ongeldige actie'},400);
  if(!Number.isInteger(task.index)||!models[task.index]||task.rev!==prior?.rev||!prior)return json({error:'Ververs de proef.'},409);
  const state=prior.state.sessions[task.index],pending=state.pending;
  if(!pending||pending.id!==task.ticket||pending.end!==hour(Date.now()))return json({error:'Ticket verlopen.'},409);
  if(op==='review'){
    const raw=await getRaw(),at=Date.now(),f=measure(parse(raw,at),models[task.index]);
    if(pending.end!==f.end||symbols.some(k=>prior.obs.bars[k][4]!==candles(raw[symbols.indexOf(k)+1],f.end).at(-1)[4]))return json({error:'Uurslot gewijzigd'},409);
    const veto=risk(state,f,pending,at);
    if(veto)return json({error:veto},409);
    return json(journal.evidence(state,f,pending))
  }
  if(typeof task.approve!=='boolean'||task.approve&&(!Number.isFinite(task.price)||!Number.isSafeInteger(task.shownAt)))return json({error:'Onvolledig besluit.'},400);
  if(!task.approve){
    const state=structuredClone(prior.state);
    journal.decide(state.sessions[task.index],null,task.ticket,0,false,Date.now());
    return json(visible(await store(prior,...finish(state,prior.obs,'decision',Date.now()))))
  }
  return json(visible(await record(store,prior,{raw:await getRaw()},task)))
 }catch{return json({error:'De controle is niet bevestigd. Ververs en controleer het logboek.'},503)}
}
