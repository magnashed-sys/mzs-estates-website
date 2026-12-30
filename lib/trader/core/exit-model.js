import {ticker} from '../desk/engine.js';

// B3 is a stress test, never an order or evidence of executable liquidity.
// Research assumptions per leg, independent of the BTC/ETH and €500 trials.
const budgets=[10,25,50], fee=0.01, fixed=0.05;
const positive=x=>Number.isFinite(x)&&x>0;
const count=x=>Number.isSafeInteger(x)&&x>0;

// USDC is a proxy for one USD. Reject stale, crossed, unusually wide or
// implausible prices; never silently substitute parity or a previous quote.
function usableFX(fx,at){
  return count(at)&&count(fx?.at)&&at-fx.at<=35000&&fx.at-at<=5000&&
    positive(fx.bid)&&positive(fx.ask)&&fx.bid>=0.5&&fx.ask<=2&&
    fx.ask>=fx.bid&&2*(fx.ask-fx.bid)/(fx.ask+fx.bid)<=0.01;
}
export function fxFromTickers(raw,now){
  try{
    const {b,a,t}=ticker(raw,'USDC',now);
    const fx={bid:b,ask:a,at:t};
    return usableFX(fx,now)?fx:null;
  }catch{return null}
}

function unavailable(p){
  if(!p||!count(p.at))return 'Meetmoment ontbreekt';
  if(!positive(p.usd)||!positive(p.liq))return 'Prijs of liquiditeit ontbreekt';
  if(!positive(p.volume)||!count(p.sells)||!count(p.sellers)||p.sellers>p.sells)
    return 'Verkoopactiviteit niet bevestigd';
  if(!usableFX(p.fx,p.at))return 'Geen bruikbare USDC/EUR-koers';
  return '';
}

function simulate(entry,exit,budget){
  // Two independent, balanced constant-product snapshots. For an input
  // worth x USD after fees, output at spot is worth x*R/(R+x), where R is
  // half the reported USD liquidity. Do not add our own buy to exit depth.
  const ask=entry.fx.ask,bid=exit.fx.bid;
  const grossIn=(budget-fixed)/ask, buyIn=grossIn*(1-fee);
  const buyReserve=entry.liq/2, sellReserve=exit.liq/2;
  const buyImpact=buyIn/(buyReserve+buyIn);
  const qty=buyIn*(buyReserve/(buyReserve+buyIn))/entry.usd;
  const grossSale=qty*exit.usd, sellIn=grossSale*(1-fee);
  const sellImpact=sellIn/(sellReserve+sellIn);
  const proceeds=sellIn*(sellReserve/(sellReserve+sellIn))*bid;
  // Direct costs and impact are valued in EUR at each leg, not revalued
  // at the exit. The FX spread is reflected in net via ask then bid.
  const fees=2*fixed+fee*((budget-fixed)+grossSale*bid);
  const impact=buyIn*buyImpact*ask+sellIn*sellImpact*bid;
  const net=proceeds-fixed,pnl=net-budget,ret=pnl/budget;
  if(![qty,grossSale,proceeds,buyImpact,sellImpact].every(positive)||
     ![fees,impact,proceeds].every(x=>Number.isFinite(x)&&x*100<=Number.MAX_SAFE_INTEGER))
    return {budget,net:null,flag:'Buiten rekenbereik'};
  const warnings=[];
  if(net<=0)warnings.push('Opbrengst dekt verkoopkosten niet');
  if(Math.max(buyImpact,sellImpact)>0.05)warnings.push('Prijsimpact > 5%');
  if(grossIn>entry.volume*0.1||grossSale>exit.volume*0.1)warnings.push('Omvang > 10% van uurvolume');
  return {budget,net,pnl,ret,fees,impact,buyImpact,sellImpact,flag:warnings.join(' · ')};
}

export function scenarios(entry,exit){
  const flag=unavailable(entry)||unavailable(exit)||
    (exit.at<entry.at?'Verkoop ligt vóór aankoop':'');
  return budgets.map(budget=>flag?{budget,net:null,flag}:simulate(entry,exit,budget));
}
