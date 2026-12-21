import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {connect} from '../lib/trader/storage.js';
import {observe} from '../lib/trader/public-data.js';
import {ticket} from '../lib/trader/core/monitor.js';
import {hour,H} from '../lib/trader/desk/engine.js';
import {due} from '../lib/trader/core/follow.js';

const pack=x=>gzipSync(JSON.stringify(x)).toString('base64');
const now=Date.now(),end=hour(now);
function fixture(){
 const pending={end,id:'mock-1',sym:'BTC',side:'buy'};
 const state={sessions:[{pending,events:[]},{events:[]},{events:[]}],recent:[]};
 const obs={end,at:now,coins:[],pools:[],partial:[]};
 let data={rev:1,owner:'example',desk:pack({rev:1,end,at:now,state,obs}),archive:pack([{revision:1,closed:end}])};
 return {async rpc(name,p){
   if(name==='mzs_trader_snapshot')return {data};
   assert.equal(name,'mzs_trader_advance');
   if(p.prior!==data.rev)return {error:true};
   data={...data,rev:data.rev+1,desk:p.desk_body,archive:p.archive_body};
   return {data:data.rev};
 }};
}
test('Only the owner can inspect a ticket, and a second decision cannot overwrite the first',async()=>{
 const db=fixture();
 await assert.rejects(connect(db,'another'));
 const first=await connect(db,'example'),second=await connect(db,'example');
 assert.equal((await observe(first)).revision,1);
 const task={ticket:'mock-1',index:0,rev:1,approve:false};
 const act=(s,t)=>ticket(s.desk,'decision',t,()=>assert.fail(),s.store);
 assert.equal((await act(first,{...task,rev:0})).status,409);
 assert.equal((await act(first,task)).status,200);
 assert.equal((await act(second,task)).status,503);
 const check=await connect(db,'example');
 assert.equal(check.desk.rev,2);
 assert.equal(check.desk.state.sessions[0].pending,null);
 assert.equal((await act(check,task)).status,409);
});
test('Pool samples keep the original observation hour and are not invented for missing hours',()=>{
 const old={end,state:{},obs:{poolAt:now,pools:[{id:'A'.repeat(40),mint:'B'.repeat(40)}]}};
 for(const n of [1,24,168])assert.equal(due(old,end+n*H)[n].at,now);
 assert.deepEqual(due(old,end+2*H),{});
});
