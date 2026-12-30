import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync,gunzipSync} from 'node:zlib';
import {processMarket,record,ticket} from '../lib/trader/core/monitor.js';
import {due,track} from '../lib/trader/core/follow.js';
import {H,hour,ticker} from '../lib/trader/desk/engine.js';
import {connect} from '../lib/trader/storage.js';

const now=Date.UTC(2026,11,30,13,3),end=hour(now);
const markets=['BTC','ETH','USDC',...Array.from({length:50},(_,i)=>'M'+i)]
  .map(base=>({base,market:base+'-EUR',quote:'EUR',status:'trading'}));
function market(at){
  const bars=price=>Array.from({length:745},(_,i)=>{
    // The last BTC close crosses the moving averages and produces a real paper ticket.
    const close=at===now&&price===100&&i===744?102:price;
    return [hour(at)-(745-i)*H,price,close,price,close,12];
  });
  const series={BTC:bars(100),ETH:bars(50)};
  const raw=[['BTC',series.BTC.at(-1)[4]],['ETH',50],['USDC',0.92]].map(([sym,bid])=>({
    market:sym+'-EUR',bid,ask:bid*1.0001,open:bid,last:bid,bidSize:5000,askSize:5000,timestamp:at
  }));
  return {end:hour(at),at,series,raw,q:{BTC:ticker(raw,'BTC',at),ETH:ticker(raw,'ETH',at)}};
}
function pool(address,mint,created,price){
  return {data:[{
    attributes:{name:'SAMPLE / SOL',address:address.repeat(40),pool_created_at:new Date(created).toISOString(),
      base_token_price_usd:String(price),reserve_in_usd:'18000',volume_usd:{h1:'4500'},
      transactions:{h1:{buys:82,sells:43,sellers:22}}},
    relationships:{base_token:{data:{id:'solana_'+mint.repeat(40)}},dex:{data:{id:'pumpswap'}}}
  }]};
}
const pack=x=>gzipSync(JSON.stringify(x)).toString('base64');
const unpack=x=>JSON.parse(gunzipSync(Buffer.from(x,'base64')));
function database(){
  const first=now-H;
  const [desk,events]=processMarket(null,market(first),markets,pool('A','B',first-30000,1),first);
  desk.rev=1;
  const files={desk:pack(desk),archive:pack([{revision:1,closed:desk.end,events}]),
    proef30:pack({rev:137,cash:500,position:null,trades:[],markets:{BTC:{signals:7}}})};
  let rev=1;
  return {files,async rpc(name,p){
    if(name==='mzs_trader_snapshot')return {data:{owner:'test',rev,desk:files.desk,archive:files.archive}};
    assert.equal(name,'mzs_trader_advance');
    assert.deepEqual(Object.keys(p).sort(),['archive_body','desk_body','person','prior']);
    assert.equal(p.person,'test');
    assert.equal(p.prior,rev);
    files.desk=p.desk_body;
    files.archive=p.archive_body;
    return {data:++rev};
  }};
}

test('B2/B3 survives hourly storage, duplicate jobs and ticket decisions without changing trial or strategy accounting',async t=>{
  t.mock.method(Date,'now',()=>now);
  const db=database(),trial=db.files.proef30;
  const {desk,store}=await connect(db,'test');
  const m=market(now),raw=[m.raw,m.series.BTC,m.series.ETH];
  const solana=pool('C','D',now-30000,0.5),follow={1:pool('A','B',now-H-30000,1.25)};
  const body={raw,markets,solana,follow};
  const [ordinary,events]=processMarket(desk,m,markets,solana,now);
  const expected=track(desk.obs.follow,due(desk,end),follow,now).totals;
  const measured=await record(store,desk,body);
  assert.deepEqual(measured.obs.partial,[]);
  assert.deepEqual(measured.obs.follow,expected);
  assert.equal(measured.obs.follow[1].up,1);
  assert.deepEqual(measured.state.sessions,ordinary.state.sessions);
  assert.deepEqual(unpack(db.files.archive)[0].events,events);
  const research=measured.obs.discovery;
  assert.equal(research.totals.confirmed,1);
  const direct=research.last.rows.find(r=>r.status==='confirmed').direct;
  assert.deepEqual(direct.map(s=>s.budget),[10,25,50]);
  assert.ok(direct.every(s=>Number.isFinite(s.net)&&s.net>0&&s.net<s.budget));
  assert.equal(await record(()=>assert.fail('duplicate hourly write'),measured,body),measured);

  const latest=await connect(db,'test');
  const task={index:0,rev:measured.rev,ticket:measured.state.sessions[0].pending.id};
  const review=await ticket(latest.desk,'review',task,async()=>raw,latest.store);
  assert.equal(review.status,200);
  const {price,at}=await review.json();
  const approved=await ticket(latest.desk,'decision',{...task,approve:true,shownAt:at,price},async()=>raw,latest.store);
  assert.equal(approved.status,200);
  const saved=unpack(db.files.desk);
  assert.equal(saved.rev,3);
  assert.equal(saved.state.sessions[0].pos.sym,'BTC');
  assert.deepEqual(saved.state.sessions.slice(1),ordinary.state.sessions.slice(1));
  assert.deepEqual(saved.obs.discovery,research);
  assert.deepEqual(saved.obs.follow,expected);
  assert.equal(db.files.proef30,trial);
});
