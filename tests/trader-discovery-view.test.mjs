import test from 'node:test';
import assert from 'node:assert/strict';
import {createDiscoveryView} from '../lib/trader/ui/discovery-view.js';
import {discover} from '../lib/trader/core/discovery.js';
import {H,hour} from '../lib/trader/desk/engine.js';

const {discoveryView,studyDialog}=createDiscoveryView({
 date:t=>new Date(t).toISOString(),money:x=>Number.isFinite(x)?'€'+x.toFixed(2):'–',
 pct:x=>Number.isFinite(x)?(100*x).toFixed(2)+'%':'–',hour
});
const at=hour(Date.now())+180000;
const pool={name:'TEST & <pool>',mint:'A'.repeat(42),id:'B'.repeat(42),ts:at-6000,
 usd:2,liq:8000,sells:10,sellers:5,volume:1500};
const data=(h,liq)=>{const now=at+h*H;return {
  batch:h===1?{at,list:[pool]}:null,pools:[pool],poolAt:now,now,
  raw:[{market:'USDC-EUR',ask:1,bid:1,bidSize:100,askSize:100,open:1,last:1,timestamp:now}],
  follow:{[h]:{from:at,at:now,end:hour(now),latest:[{...pool,usd:2+h,liq}]}}
}};
test('The private scanner supports pre-release snapshots and distinguishes start filters from growth',()=>{
 const prior={state:{poolSamples:{a:{list:[pool]}}},obs:{}};
 assert.match(discoveryView(null,'last','direct'),/eerste uurvergelijking/);
 const html=discoveryView(prior,'last','direct');
 assert.match(html,/Startmetingen/);
 assert.match(html,/100.00%/);
 assert.doesNotMatch(html,/Groei bevestigd/);
});
test('Scanner views and details disclose assumptions, display all three amounts and never create tickets',()=>{
 const start=discover(null,data(1,8500));
 const day=discover(start,data(24,0.01));
 const week=discover(day,{...data(168,12000),raw:[]});
 const remote={obs:{discovery:week}};
 const saved=JSON.stringify(remote);
 for(const choice of ['last','confirmed','preview']){
  for(const h of ['direct','24','168']){
   const html=discoveryView(remote,choice,h);
   assert.match(html,/B2 · Bevestigde groei/);
   assert.match(html,/B3 · Verkoopbaarheid/);
   assert.doesNotMatch(html,/data-decide|data-review|<pool>/);
   assert.match(html,/TEST &#38; &#60;pool&#62;/);
  }
 }
 const dialog=key=>{let body;studyDialog(remote,key,(_,html)=>{body=html});return body};
 assert.match(dialog('rules'),/80%/);
 assert.match(dialog('rules'),/USDC/);
 for(const key of ['confirmed:0','preview:0','24:0','168:0']){
  const body=dialog(key);
  assert.match(body,/€10.*€25.*€50/);
  assert.match(body,/Prijsimpact/);
 }
 assert.match(dialog('24:0'),/verkoopkosten/);
 assert.match(dialog('168:0'),/Geen bruikbare USDC/);
 assert.equal(JSON.stringify(remote),saved);
});
