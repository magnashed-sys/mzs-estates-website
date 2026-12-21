import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';

test('Private Trader signs only fixed reads, encrypts per owner and rejects other actions',async()=>{
 const code=readFileSync('app/admin/workspaces/crypto-trader/bitvavo/route.js','utf8').replace(/^import .*$/gm,'').replace(/export const/g,'const').replace(/^export \{.*$/gm,'');
 let record=null, allowed=false, owner='A';
 const seen=[];
 const db={from(name){assert.equal(name,'mzs_trader_bitvavo');return this},select(){return this},eq(){return this},maybeSingle(){return {data:record}},insert(row){record=row;return {}},delete(){return {eq(){record=null;return {}}}}};
 const run=vm.runInNewContext(code+'\naccountRoute',{crypto:webcrypto,Response,URL,AbortSignal,TextEncoder,TextDecoder,process:{env:{MZS_TRADER_VAULT_KEY:'01'.repeat(32)}},requireEstateAdmin:async()=>({db,user:{id:owner}}),canOpenTrader:async()=>allowed,
 fetch:async(url,opts)=>{
 assert.equal(opts.method,'GET');assert.equal(opts.redirect,'manual');
 seen.push(url);
 return Response.json(url.endsWith('/balance')?[{symbol:'EUR',available:'10',inOrder:'0'}]:url.includes('/history')?{items:[]}:{maker:'0.001',taker:'0.002'});
 }});
 const origin='https://mzsgroup.com';
 const call=(action,source=origin)=>run(new Request(origin+'/admin/workspaces/crypto-trader/bitvavo',action?{method:'POST',headers:{Origin:source,'Content-Type':'application/json','X-Trader-Operation':'account'},body:JSON.stringify({action,key:'K'.repeat(64),secret:'S'.repeat(64)})}:{}));
 assert.equal((await call()).status,404);
 allowed=true;
 assert.equal((await call('connect','https://example.net')).status,403);
 assert.equal((await call('order')).status,400);
 assert.equal(seen.length,0);
 assert.equal((await (await call('connect')).json()).connected,true);
 assert.match(record.cipher,/^[a-f0-9]+$/);
 assert.equal((await (await call('read')).json()).balances[0].available,10);
 assert.deepEqual(seen.slice(0,3).sort(),['balance','account/history?maxItems=25','account/fees?market=BTC-EUR'].map(p=>'https://api.bitvavo.com/v2/'+p).sort());
 owner='B';assert.equal((await call('read')).status,503);
 owner='A';assert.equal((await call('disconnect')).status,200);
 assert.equal(record,null);assert.equal(seen.length,6);
});
