'use server';
import {redirect} from 'next/navigation';
import {revalidatePath} from 'next/cache';
import {requireEstateAdmin} from '../../../../../../lib/security/estate-properties';
import {euroCents} from '../../../../../../lib/property-operations/sales-reconciliation';
import {invoicePdf} from '../../../../../../lib/estates/invoice-pdf';
import type {FormActionState} from '../../../../../../lib/property-operations/form-state';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const value=(f:FormData,k:string)=>String(f.get(k)??'').trim();
const failed=(message='Could not confirm this operation. Refresh before retrying.'):FormActionState=>({status:'error',message});
export type DraftSaveResult =
  | {status: 'saved' | 'alreadySaved'; id: string}
  | {status: 'error'; message: string}
  | {status: 'uncertain'};

export async function createDraft(form: FormData): Promise<DraftSaveResult> {
  const {db} = await requireEstateAdmin();
  const id = value(form, 'request_id');
  const issuer = value(form, 'issuer_id');
  const customer = value(form, 'customer_id');
  if (![id, issuer, customer].every(field => uuid.test(field))) {
    return {status: 'error', message: 'Select an entity and customer.'};
  }
  const fields = ['subject', 'address', 'due_on', 'reference', 'attention', 'tax_id', 'terms'];
  const spec: Record<string, unknown> = Object.fromEntries(fields.map(key => [key, value(form, key)]));
  try {
    const descriptions = form.getAll('description');
    const quantities = form.getAll('quantity');
    const prices = form.getAll('unit_price');
    const taxes = form.getAll('vat');
    if (descriptions.length > 30 || [quantities, prices, taxes].some(values => values.length !== descriptions.length)) throw Error();
    spec.lines = descriptions.map((description, index) => ({
      description: String(description).trim(),
      quantity: String(quantities[index]).trim().replace(',', '.'),
      unit_cents: euroCents(String(prices[index]).trim().replace(',', '.')),
      vat: String(taxes[index]).trim().replace(',', '.'),
    }));
  } catch {
    return {status: 'error', message: 'Check the amounts and invoice lines.'};
  }
  const {data, error} = await db.rpc('mzs_create_service_draft', {p_id: id, p_issuer: issuer, p_customer: customer, p_spec: spec});
  if (error?.code === '22023') {
    return error.message === 'Request identifier already used'
      ? {status: 'alreadySaved', id}
      : {status: 'error', message: error.message};
  }
  if (error || data !== id) return {status: 'uncertain'};
  revalidatePath('/admin/workspaces/accountancy/sales/new');
  return {status: 'saved', id};
}
export async function issueDraft(_:FormActionState,f:FormData):Promise<FormActionState>{
 const {db}=await requireEstateAdmin();const id=value(f,'draft_id');if(!uuid.test(id)||f.get('confirmed')!=='yes')return failed('Review and confirm the draft before issuing.');
 const {data:d,error:readError}=await db.from('mzs_service_invoice_drafts').select('*').eq('id',id).single();if(readError||!d)return failed();
 try{await invoicePdf({number:'DRAFT',issued_on:new Date().toISOString().slice(0,10),due_date:d.due_on,total:d.gross_cents/100,payload:d.payload},'service');}catch{return failed('PDF validation failed. Create a corrected draft before issuing.');}
 const {data,error}=await db.rpc('mzs_issue_service_invoice',{p_draft:id});if(error||!data)return failed(error?.code==='22023'?error.message:undefined);
 for(const path of ['/admin/workspaces/accountancy/sales','/admin/workspaces/accountancy/sales/new','/admin/workspaces/group'])revalidatePath(path);redirect('/admin/workspaces/accountancy/sales/issued/'+data);
}
export async function cancelDraft(_:FormActionState,f:FormData):Promise<FormActionState>{
 const {db}=await requireEstateAdmin();const id=value(f,'draft_id');if(!uuid.test(id)||f.get('confirmed')!=='yes')return failed('Confirm cancellation.');
 const {error}=await db.rpc('mzs_cancel_service_draft',{p_draft:id,p_reason:value(f,'reason')});if(error)return failed(error.code==='22023'?error.message:undefined);revalidatePath('/admin/workspaces/accountancy/sales/new');redirect('/admin/workspaces/accountancy/sales/new');
}
