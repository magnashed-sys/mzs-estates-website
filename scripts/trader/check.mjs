// Verify the two MZS rows without printing their payloads. No connection to personal accounts.
import {gunzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const {rev,desk,archive}=JSON.parse(readFileSync(process.argv[2],'utf8'));
const decode=b=>JSON.parse(gunzipSync(Buffer.from(b,'base64'),{maxOutputLength:8388608}));
const d=decode(desk),a=decode(archive);
assert(Number.isSafeInteger(rev)&&rev>0&&rev===d.rev&&a.length===rev);
assert(a.every((entry,i)=>entry.revision===rev-i)&&a[0].closed===d.end&&a[0].recorded===d.at);
assert(d.state.sessions.length===3&&d.obs.end===d.end);
assert(['BTC','ETH'].every(k=>d.obs.bars[k][0]===d.end-3600000));
const end=Math.floor(Date.now()/3600000)*3600000;
console.log(JSON.stringify({rev,end:d.end,lag:(end-d.end)/3600000,healthy:!d.obs.failure,partial:d.obs.partial,coins:d.obs.coins.length,pools:d.obs.pools.length,follow:Object.fromEntries(Object.entries(d.obs.follow||{}).map(([h,v])=>[h,v.n]))}));
