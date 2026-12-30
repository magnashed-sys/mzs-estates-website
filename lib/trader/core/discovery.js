import {H,hour} from '../desk/engine.js';
import {fxFromTickers,scenarios} from './exit-model.js';

// B2 and B3 share only the public scanner observations. No tickets, positions,
// account data or trial budget are inputs to this research.
const limits={liquidity:1000,volume:100,sellers:3,retained:0.8};
const horizons=[24,168];
const positive=n=>Number.isFinite(n)&&n>0;
const count=n=>Number.isSafeInteger(n)&&n>=0;
const identity=({id,mint,name,ts})=>({id,mint,name,ts});
const point=(p,at,fx)=>({at,usd:p.usd,liq:p.liq,volume:p.volume,sells:p.sells,sellers:p.sellers,fx});
const unavailable=(reason)=>({status:'unknown',reason});
const rejected=(reason)=>({status:'rejected',reason});

export function screen(p){
  if(!positive(p?.usd)||!positive(p.liq)||!Number.isFinite(p.volume)||p.volume<0||
    !count(p.sellers)||!count(p.sells)||p.sellers>p.sells)return unavailable('Onvolledige marktgegevens');
  if(p.liq<limits.liquidity)return rejected('Liquiditeit onder $1.000');
  if(p.sellers<limits.sellers)return rejected('Minder dan 3 verkopers');
  if(p.volume<limits.volume)return rejected('Uurvolume onder $100');
  return {status:'screened',reason:'Wacht op de uurmeting'};
}

function assess(pool,batch,follow,fx){
  const first=point(pool,batch.at,null);
  const result={...identity(pool),first,...screen(first)};
  if(result.status!=='screened')return result;
  const match=follow.latest.find(p=>p.id===pool.id&&p.mint===pool.mint);
  if(!match||match.why||match.ts!==pool.ts)return {...result,...unavailable(match?.why||'Geen geldige vervolgmeting')};
  const entry=point(match,follow.at,fx);
  const check=screen(entry);
  const row={...result,entry};
  if(check.status!=='screened')return {...row,...check};
  if(entry.liq<first.liq*limits.retained)return {...row,...rejected('Liquiditeit meer dan 20% gedaald')};
  if(entry.usd<=first.usd)return {...row,...rejected('Geen koersgroei')};
  return {...row,status:'confirmed',reason:'Groei bevestigd',direct:scenarios(entry,entry)};
}

function initial(at){
  return {version:1,since:at,limits,totals:{seen:0,screened:0,confirmed:0,unknown:0,missed:0},
    active:[],recent:[],exits:Object.fromEntries(horizons.map(h=>[h,{due:0,unknown:0,
      sizes:[10,25,50].map(budget=>({budget,priced:0,wins:0,flags:0,pnl:0})),recent:[]}]))};
}

// Match a confirmed observation to the original pool cohort, never to a
// ticker symbol. A missing hourly run cannot generate a late paper exit.
function resolve(d,study,h,follow,fx,now){
  const out=d.exits[h],target=study.start+h*H;
  const f=follow?.[h];
  const timely=target===hour(now)&&f?.end===target&&f.from===study.from&&
    Math.abs(f.at-study.from-h*H)<=H/2;
  const match=timely&&f.latest.find(p=>p.id===study.id&&p.mint===study.mint);
  const reason=!timely?'Meetmoment gemist':!match?'Pool ontbreekt':match.why||
    (match.ts!==study.ts?'Afwijkende identiteit':'');
  const exit=reason?null:point(match,f.at,fx);
  const rows=reason?[10,25,50].map(budget=>({budget,net:null,flag:reason})):scenarios(study.entry,exit);
  out.due++;
  if(rows.every(r=>r.net===null))out.unknown++;
  rows.forEach((r,i)=>{
    if(r.net===null)return;
    const s=out.sizes[i];
    s.priced++;s.wins+=Number(r.pnl>0);s.flags+=Number(!!r.flag);s.pnl+=r.pnl;
  });
  out.recent=[{...identity(study),from:study.from,entry:study.entry,exit,target,rows},...out.recent].slice(0,24);
}

export function discover(previous,{batch,follow,pools,poolAt,raw,now}){
  const end=hour(now);
  if(previous?.end>end)return previous;
  const same=previous?.end===end;
  const recoverStart=same&&!previous.preview.length&&hour(poolAt)===end;
  const recoverGrowth=same&&previous.last.missing&&follow?.[1]?.end===end;
  const recoverExit=same&&previous.waiting?.some(w=>follow?.[w.h]?.end===end);
  if(same&&!recoverStart&&!recoverGrowth&&!recoverExit)return previous;
  const d=previous?structuredClone(previous):initial(now);
  const fx=fxFromTickers(raw,now);
  d.at=now;d.end=end;d.fx=fx;
  if(!same||recoverStart){
    d.preview=hour(poolAt)===end?pools.slice(0,20).map(p=>{
      const first=point(p,poolAt,fx),check=screen(p);
      return {...identity(p),first,...check,...(check.status==='screened'?{direct:scenarios(first,first)}:{})};
    }):[];
  }
  // A failed data request may be retried in the same hour. Hold only the
  // due samples (max 20 per horizon) and never re-price a completed batch.
  const pending=d.waiting||[];
  d.waiting=[];
  if(!same){
    for(const study of d.active){
      for(const h of horizons){
        const target=study.start+h*H;
        if(target<=end&&(!previous||target>previous.end))pending.push({study,h});
      }
    }
    d.active=d.active.filter(item=>item.start+168*H>end);
  }
  for(const {study,h} of pending){
    if(study.start+h*H===end&&follow?.[h]?.end!==end)d.waiting.push({study,h});
    else resolve(d,study,h,follow,fx,now);
  }
  if(same&&!recoverGrowth)return d;
  const f=follow?.[1];
  const valid=batch&&f?.end===end&&f.at===now&&f.from===batch.at&&
    hour(batch.at)===end-H&&Math.abs(now-batch.at-H)<=H/2;
  if(same&&valid)d.totals.missed--;
  if(previous&&!same)d.totals.missed+=Math.max(0,(end-previous.end)/H-1);
  if(!valid&&!same)d.totals.missed++;
  d.last={at:now,from:batch?.at??null,missing:!valid,rows:[]};
  if(valid){
    for(const p of batch.list.slice(0,20)){
      const r=assess(p,batch,f,fx);
      d.last.rows.push(r);
      d.totals.seen++;
      if(screen(p).status==='screened')d.totals.screened++;
      if(r.status==='unknown')d.totals.unknown++;
      if(r.status==='confirmed'){
        d.totals.confirmed++;
        d.active.push({...identity(p),start:end-H,from:batch.at,entry:r.entry});
        d.recent.unshift(r);
      }
    }
    d.recent=d.recent.slice(0,24);
  }
  return d;
}
