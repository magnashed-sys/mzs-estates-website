'use server';

import {revalidatePath} from 'next/cache';
import {revalidateOperations} from '../../../../../lib/property-operations/revalidate';
import {uuid} from '../../../../../lib/property-operations/staff-work';
import {requireEstateAdmin} from '../../../../../lib/security/estate-properties';
import {requireStaffEnvironment} from '../../../../../lib/security/property-staff';

export type QueueApprovalState={status:'idle'|'invalid'|'changed'|'uncertain'|'success';count?:number};

export async function approveSelectedQueueVisits(_previous:QueueApprovalState,form:FormData):Promise<QueueApprovalState>{
 requireStaffEnvironment();
 const {db}=await requireEstateAdmin();
 const selected=new Map<string,string|null>();
 const values=form.getAll('visit');
 const note=form.get('note');
 if(typeof note!=='string'||note.trim().length<12||note.trim().length>500||
  /[\u0000-\u001f\u007f]/u.test(note)||values.length<1||values.length>25)return {status:'invalid'};
 for(const value of values){
  if(typeof value!=='string')return {status:'invalid'};
  const [id,revision,extra]=value.toLowerCase().split(':');
  if(extra!==undefined||revision===undefined||!uuid.test(id)||(revision!==''&&!uuid.test(revision))||selected.has(id))
   return {status:'invalid'};
  selected.set(id,revision||null);
 }

 const ids=[...selected.keys()];
 const {data:current,error:lookupError}=await db.from('mzs_ops_current_visits')
  .select('id,correction_id').in('id',ids).is('review_decision',null).eq('correction_pending',false).order('id');
 if(lookupError)return {status:'uncertain'};
 if(!current||current.length!==ids.length||
  current.some(row=>!selected.has(row.id)||selected.get(row.id)!==row.correction_id))return {status:'changed'};

 // One database statement: if any row is stale, duplicate, or in a closed week, the
 // existing review triggers reject the whole insert. Do not retry an uncertain result.
 // Like weekly approval, hours are approved without creating a recharge or invoice.
 const {error,status}=await db.from('mzs_ops_visit_reviews').insert(current.map(visit=>({
  visit_id:visit.id,correction_id:visit.correction_id,decision:'approved',reason:note.trim(),recharge_class:'not_billable'
 })));
 if(error)return {status:status>=400&&status<500?'changed':'uncertain'};
 revalidateOperations();
 revalidatePath('/admin/workspaces/estates/weekly');
 return {status:'success',count:ids.length};
}
