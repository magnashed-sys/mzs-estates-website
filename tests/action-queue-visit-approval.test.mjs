import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const visit=id(1), other=id(2), revision=id(3);
const code=ts.transpileModule(readFileSync('app/admin/workspaces/estates/actions/visit-actions.ts','utf8'),{
 compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
}).outputText;
function fixture({deny=false,stale=false,closed=false,transport=false}={}){
 const exports={},calls=[];
 const current=[{id:visit,correction_id:null},{id:other,correction_id:stale?null:revision}];
 const db={from(table){
  if(table==='mzs_ops_visit_reviews')return {async insert(rows){
   calls.push(['insert',structuredClone(rows)]);
   return transport?{error:{},status:503}:closed?{error:{},status:400}:{error:null,status:201};
  }};
  assert.equal(table,'mzs_ops_current_visits');
  return {select(fields){assert.equal(fields,'id,correction_id');return this;},
   in(key,ids){assert.equal(key,'id');calls.push(['ids',Array.from(ids)]);return this;},
   is(key,value){assert.equal(key,'review_decision');assert.equal(value,null);return this;},
   eq(key,value){assert.equal(key,'correction_pending');assert.equal(value,false);return this;},
   async order(){return {data:current,error:null};}};
 }};
 vm.runInNewContext(code,{exports,require(name){
  if(name.endsWith('/staff-work'))return {uuid:/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i};
  if(name.endsWith('/property-staff'))return {requireStaffEnvironment(){calls.push('environment');}};
  if(name.endsWith('/estate-properties'))return {async requireEstateAdmin(){calls.push('admin');if(deny)throw Error('denied');return {db};}};
  if(name.endsWith('/revalidate'))return {revalidateOperations(){calls.push('refresh');}};
  return {revalidatePath(path){calls.push(path);}};
 }});
 return {calls,submit(values,note='Audit reason for selected visits'){
  const form=new FormData();
  values.forEach(value=>form.append('visit',value));
  form.set('note',note);
  return exports.approveSelectedQueueVisits({status:'idle'},form);
 }};
}
const selected=[visit+':',other+':'+revision];
test('queue selection is sent in one write preserving the exact displayed revision without invoicing',async()=>{
 const {calls,submit}=fixture();
 const result=await submit(selected);
 assert.equal(result.status,'success');assert.equal(result.count,2);
 assert.deepEqual(calls,[
  'environment','admin',['ids',[visit,other]],['insert',[
   {visit_id:visit,correction_id:null,decision:'approved',reason:'Audit reason for selected visits',recharge_class:'not_billable'},
   {visit_id:other,correction_id:revision,decision:'approved',reason:'Audit reason for selected visits',recharge_class:'not_billable'}
  ]],'refresh','/admin/workspaces/estates/weekly'
 ]);
});
test('rejects unauthorized calls, duplicates, malformed input, missing reason, and more than a page',async()=>{
 const denied=fixture({deny:true});await assert.rejects(denied.submit(selected),/denied/);
 assert.deepEqual(denied.calls,['environment','admin']);
 const {calls,submit}=fixture();
 for(const bad of [[],[visit+':',visit.toUpperCase()+':'+revision],['bad:'],[visit],Array.from({length:26},(_,n)=>id(n)+':')])
  assert.equal((await submit(bad)).status,'invalid');
 assert.equal((await submit(selected,'short')).status,'invalid');
 assert.ok(calls.every(call=>typeof call==='string'));
});
test('stale selection never writes; database rejection and ambiguous results never retry',async()=>{
 const stale=fixture({stale:true});
 assert.equal((await stale.submit(selected)).status,'changed');
 assert.equal(stale.calls.length,3);
 for(const [fixtureOptions,status] of [[{closed:true},'changed'],[{transport:true},'uncertain']]){
  const rejected=fixture(fixtureOptions);
  assert.equal((await rejected.submit(selected)).status,status);
  assert.equal(rejected.calls.filter(call=>call[0]==='insert').length,1);
  assert.ok(!rejected.calls.includes('refresh'));
 }
});
