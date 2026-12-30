import test from 'node:test';
import assert from 'node:assert/strict';
import {fxFromTickers,scenarios} from '../lib/trader/core/exit-model.js';

const at=1798635600000,fx={bid:1,ask:1,at};
const point={at,usd:0.00005,liq:12000,sellers:4,sells:10,volume:4000,fx};
const tick={market:'USDC-EUR',bid:'0.91',ask:'0.912',bidSize:'800',askSize:'500',
  open:'0.90',last:'0.91',timestamp:at};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} differs from ${b}`);
function unknown(rows){
  assert.deepEqual(rows.map(r=>r.budget),[10,25,50]);
  assert.ok(rows.every(r=>r.net===null&&r.flag&&r.pnl===undefined));
}

test('B3 requires a single plausible, fresh two-sided FX proxy',()=>{
  const valid={bid:0.91,ask:0.912,at};
  assert.deepEqual(fxFromTickers([tick],at+35000),valid);
  assert.deepEqual(fxFromTickers([tick],at-5000),valid);
  for(const t of [at+35001,at-5001,Infinity,undefined])assert.equal(fxFromTickers([tick],t),null);
  for(const ticks of [[],null,[tick,tick],[{...tick,market:'BTC-EUR'}],
    [{...tick,bid:0.92}],[{...tick,ask:0.93}],[{...tick,bid:0.1,ask:0.1}],
    [{...tick,bidSize:0}],[{...tick,ask:'junk'}]])assert.equal(fxFromTickers(ticks,at),null);
});

test('B3 prices independent legs with fixed and variable costs inside each budget',()=>{
  const snapshot=structuredClone(point),rows=scenarios(point,point);
  assert.deepEqual(point,snapshot);
  assert.deepEqual(rows.map(r=>r.budget),[10,25,50]);
  for(const r of rows){
    const dollars=point.liq/2,tokens=dollars/point.usd;
    const amountIn=(r.budget-0.05)*0.99;
    const bought=tokens*amountIn/(dollars+amountIn);
    const out=dollars*bought*0.99/(tokens+bought*0.99);
    close(r.net,out-0.05);
    close(r.fees,0.10+0.01*(r.budget-0.05+bought*point.usd));
    close(r.impact,r.budget-r.net-r.fees);
    close(r.pnl,r.net-r.budget);
    close(r.ret,r.pnl/r.budget);
    assert.equal(r.flag,'');
    assert.ok(r.impact>0&&r.net>0&&r.ret<0);
  }
  assert.ok(rows[2].buyImpact>rows[1].buyImpact&&rows[1].buyImpact>rows[0].buyImpact);
  assert.ok(rows[2].sellImpact>rows[1].sellImpact&&rows[1].sellImpact>rows[0].sellImpact);
});

test('B3 revalues the original units with later depth and FX, using ask then bid',()=>{
  const later=at+23*3600000;
  const entry={...point,fx:{...fx,bid:0.995,ask:1.002}};
  const exit={...point,at:later,usd:point.usd*3,liq:4000,fx:{at:later,bid:0.95,ask:0.954}};
  const [r]=scenarios(entry,exit);
  const buy=9.95/1.002*0.99, sell=buy*6000/(6000+buy)*3*0.99;
  close(r.net,0.95*sell*2000/(2000+sell)-0.05);
  close(r.buyImpact,buy/(6000+buy));
  close(r.sellImpact,sell/(2000+sell));
  assert.ok(r.ret>1);
  assert.ok(scenarios(point,{...point,fx:{...fx,bid:0.995}})[0].net<scenarios(point,point)[0].net);
  unknown(scenarios(exit,entry));
  unknown(scenarios(entry,{...exit,fx:entry.fx}));
});

test('B3 reports liquidity collapse and excessive size even on rising spot prices',()=>{
  const rows=scenarios(point,{...point,usd:point.usd*10,liq:0.04,volume:100});
  for(const r of rows){
    assert.ok(r.net<0&&r.net>=-0.05);
    assert.match(r.flag,/verkoopkosten/);
    assert.match(r.flag,/Prijsimpact/);
    assert.match(r.flag,/uurvolume/);
  }
  const thin=scenarios({...point,volume:200},point);
  assert.equal(thin[0].flag,'');
  assert.match(thin[1].flag,/uurvolume/);
  assert.match(scenarios({...point,liq:100},point)[0].flag,/Prijsimpact/);
});

test('B3 treats missing information on either leg as unknown, never a zero return',()=>{
  for(const patch of [{usd:NaN},{liq:0},{volume:Infinity},{sellers:0},{sellers:1.5},
    {sellers:11},{sells:0},{sells:3.5},{fx:null},{fx:{...fx,at:at-35001}},
    {fx:{...fx,bid:1.001}},{fx:{...fx,ask:2}},{at:null},{usd:'1'}]){
    const invalid={...point,...patch};
    unknown(scenarios(invalid,point));
    unknown(scenarios(point,invalid));
  }
  unknown(scenarios(null,null));
  unknown(scenarios({...point,usd:Number.MIN_VALUE},point));
  unknown(scenarios(point,{...point,usd:Number.MAX_VALUE}));
});
