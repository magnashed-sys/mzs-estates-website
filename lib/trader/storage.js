import {gzipSync,gunzipSync} from 'node:zlib';
import {samples} from './core/follow.js';

function pack(data){
 const raw=Buffer.from(JSON.stringify(data));
 if(raw.length>8388608)throw Error('Archive too large');
 return gzipSync(raw).toString('base64');
}
function unpack(payload){
 return JSON.parse(gunzipSync(Buffer.from(payload,'base64'),{maxOutputLength:8388608}).toString('utf8'));
}
async function load(db,person){
 const {data,error}=await db.rpc('mzs_trader_snapshot');
 if(error||!data?.owner||(person&&person!==data.owner))throw Error('No matching owner');
 const desk=unpack(data.desk), archive=unpack(data.archive);
 if(!Number.isSafeInteger(data.rev)||data.rev<1||desk.rev!==data.rev||desk.state.sessions.length!==3
    ||archive.length!==desk.rev||archive.some((r,i)=>r.revision!==desk.rev-i)
    ||archive[0].closed!==desk.end)throw Error('Inconsistent snapshot');
 return {desk,archive,data};
}
export async function connect(db,person){
 const {desk,archive,data}=await load(db,person);
 async function store(old,row,events){
  if(old.rev!==data.rev||row.end<old.end||row.state.sessions.length!==3)throw Error('Invalid transition');
  const next={...row,rev:old.rev+1};
  next.state.poolSamples=samples(old,row.end);
  const entry={revision:next.rev,closed:row.end,recorded:row.at,kind:row.kind,events};
  const desk_body=pack(next),archive_body=pack([entry,...archive]);
  const result=await db.rpc('mzs_trader_advance',{person:data.owner,prior:data.rev,desk_body,archive_body});
  if(result.error||result.data!==next.rev)throw Error('Stale revision');
  const check=await load(db,data.owner);
  if(check.data.desk!==desk_body||check.data.archive!==archive_body)throw Error('Check latest revision');
  return check.desk;
 }
 return {desk,store};
}
