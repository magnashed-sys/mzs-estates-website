import test from 'node:test';
import assert from 'node:assert/strict';
import {discover,screen} from '../lib/trader/core/discovery.js';
import {track} from '../lib/trader/core/follow.js';
import {H,hour} from '../lib/trader/desk/engine.js';

const start=Date.UTC(2026,11,30,12,3);
const p={id:'A'.repeat(42),mint:'C'.repeat(44),name:'X',ts:start-30000,usd:1,volume:100,sells:3,sellers:3,liq:5000};
const batch={at:start,list:[p]};
function data(h,price,patch={}){
 const now=start+h*H;
 const item={attributes:{address:p.id,pool_created_at:new Date(p.ts).toISOString(),base_token_price_usd:price,
   transactions:{h1:{sellers:4,sells:12}},reserve_in_usd:4000,volume_usd:{h1:2000},...patch},
   relationships:{base_token:{data:{id:'solana_'+p.mint}}}};
 const {totals:follow}=track(null,{[h]:batch},{[h]:{data:[item]}},now);
 return {batch:h===1?batch:null,follow,pools:[p],poolAt:now,now,
  raw:[{market:'USDC-EUR',timestamp:now,open:1,last:1,bid:0.999,ask:1,bidSize:100,askSize:100}]};
}
test('B2 needs fresh growth, activity and retained liquidity in the identical pool',()=>{
 const f=patch=>discover(null,data(1,1.5,patch)).last.rows[0];
 for(const patch of [{sellers:2},{volume:99},{liq:999},{sellers:null},{sellers:6}]){
  assert.notEqual(screen({...p,...patch}).status,'screened');
 }
 assert.equal(f({}).status,'confirmed');
 assert.equal(f({reserve_in_usd:3999}).status,'rejected');
 assert.equal(f({transactions:{h1:{sellers:2,sells:6}}}).status,'rejected');
 assert.equal(f({transactions:{h1:{sells:6}}}).status,'unknown');
 assert.equal(f({pool_created_at:new Date(start).toISOString()}).status,'unknown');
 assert.equal(f({address:'D'.repeat(44)}).status,'unknown');
 assert.equal(discover(null,data(1,1)).totals.confirmed,0);
 const input=data(1,2);input.follow[1].latest[0].mint='D'.repeat(44);
 assert.equal(discover(null,input).totals.confirmed,0);
});
test('B3 prices only post-confirmation returns and forwards no fictional trades into missed windows',()=>{
 const first=discover(null,data(1,2));
 assert.equal(discover(first,data(1,3)),first);
 assert.equal(first.active.length,1);
 assert.equal(first.preview[0].direct.length,3);
 const day=discover(first,data(24,1.5));
 assert.equal(day.exits[24].due,1);
 assert.equal(day.exits[24].recent[0].entry.usd,2);
 assert.ok(day.exits[24].sizes.every(x=>x.priced===1&&x.pnl<0&&x.wins===0));
 const week=discover(day,data(168,3));
 assert.ok(week.exits[168].sizes.every(x=>x.priced===1&&x.pnl>0&&x.wins===1));
 assert.equal(week.active.length,0);
 assert.deepEqual(week.exits[24],day.exits[24]);
 const skipped=discover(first,data(169,50));
 for(const h of [24,168]){
  assert.equal(skipped.exits[h].unknown,1);
  assert.ok(skipped.exits[h].sizes.every(s=>s.priced===0));
 }
 assert.equal(first.exits[24].due,0);
 assert.equal(first.end,hour(start)+H);
});
test('Absent FX, missing sells and conflicting data remain unpriced, not losses',()=>{
 const first=discover(null,data(1,2));
 for(const input of [data(24,3,{transactions:{h1:{sells:0,sellers:0}}}),
    {...data(24,3),raw:[]},data(24,3,{reserve_in_usd:0})]){
   const day=discover(first,input);
   assert.equal(day.exits[24].unknown,1);
   assert.ok(day.exits[24].recent[0].rows.every(r=>r.net===null&&r.flag));
 }
 const missing=discover(null,{...data(1,2),raw:[]});
 assert.equal(missing.totals.confirmed,1);
 assert.ok(missing.recent[0].direct.every(r=>r.net===null));
 assert.equal(discover(missing,data(24,2)).exits[24].unknown,1);
});
test('In-hour retry recovers only failed groups, then expires unfilled observations without late pricing',()=>{
 const first=data(1,2);
 const failed=discover(null,{...first,follow:{},pools:[]});
 assert.equal(failed.totals.missed,1);
 const recovered=discover(failed,first);
 assert.equal(recovered.totals.missed,0);
 assert.equal(recovered.totals.confirmed,1);
 assert.equal(recovered.preview.length,1);
 const day=data(24,4);
 const delayed=discover(recovered,{...day,follow:{}});
 assert.equal(delayed.waiting.length,1);
 assert.equal(delayed.exits[24].due,0);
 const complete=discover(delayed,day);
 assert.equal(complete.waiting.length,0);
 assert.equal(complete.exits[24].sizes[0].wins,1);
 assert.equal(discover(complete,day).exits[24].due,1);
 const lost=discover(delayed,data(25,10));
 assert.equal(lost.exits[24].unknown,1);
 assert.equal(lost.exits[24].due,1);
 assert.equal(lost.waiting.length,0);
 const week=discover(complete,{...data(168,4),follow:{}});
 assert.equal(week.active.length,0);
 assert.equal(week.waiting.length,1);
 assert.equal(discover(week,data(168,4)).exits[168].sizes[0].wins,1);
});
