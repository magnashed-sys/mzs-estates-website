'use client';
import {useAdminI18n} from '../../../../../../lib/admin/i18n';

import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {startTransition, useActionState, useState, type FormEvent} from 'react';
import {initialFormActionState} from '../../../../../../lib/property-operations/form-state';
import {createDraft, issueDraft, cancelDraft, type DraftSaveResult} from './actions';
import s from '../sales.module.css';
type Choice={id:string;name:string;address?:string};
const reviewPath = (id: string) => '/admin/workspaces/accountancy/sales/drafts/' + id;

export function DraftForm({issuers, customers, requestId, today}: {
  issuers: Choice[];
  customers: Choice[];
  requestId: string;
  today: string;
}) {
  const {t} = useAdminI18n();
  const router = useRouter();
  const [id] = useState(requestId);
  const [customer, setCustomer] = useState('');
  const [lineCount, setLineCount] = useState(1);
  const [result, save, pending] = useActionState<DraftSaveResult | null, FormData>(async (_, form) => {
    try {
      const saved = await createDraft(form);
      if (saved.status === 'saved') router.replace(reviewPath(saved.id));
      return saved;
    } catch {
      return {status: 'uncertain'};
    }
  }, null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || result?.status === 'saved') return;
    const form = new FormData(event.currentTarget);
    // Dispatch outside the form action so React doesn't reset fields on a rejected save.
    startTransition(() => save(form));
  }

  return <form onSubmit={submit} method="post" className={s.paymentForm} aria-busy={pending}>
    <fieldset className={s.draftFields} disabled={pending || result?.status === 'saved'}>
      <input type="hidden" name="request_id" value={id}/>
      <div className={s.filters}>
        <label>{t('Issuing entity')}<select name="issuer_id" required defaultValue="">
          <option value="" disabled>{t('Select entity')}</option>
          {issuers.map(issuer => <option key={issuer.id} value={issuer.id}>{issuer.name}</option>)}
        </select></label>
        <label>{t('Customer')}<select name="customer_id" required value={customer} onChange={event => setCustomer(event.target.value)}>
          <option value="" disabled>{t('Select customer')}</option>
          {customers.map(choice => <option key={choice.id} value={choice.id}>{choice.name}</option>)}
        </select></label>
        <label>{t('Payment due')}<input name="due_on" type="date" min={today} required/></label>
      </div>
      <label>{t('Billing address')}<textarea name="address" key={customer} defaultValue={customers.find(choice => choice.id === customer)?.address ?? ''} required minLength={2} maxLength={1000}/></label>
      <p>{t('Verify the billing address for this invoice. Customer and entity names are copied from their registered profiles.')}</p>
      <div className={s.filters}>
        <label>{t('Attention')}<input name="attention" maxLength={200}/></label>
        <label>{t('Customer tax ID')}<input name="tax_id" maxLength={100}/></label>
        <label>{t('Customer reference')}<input name="reference" maxLength={200}/></label>
      </div>
      <label>{t('Invoice subject')}<input name="subject" required minLength={2} maxLength={300}/></label>
      <h2>{t('Invoice lines')}</h2>
      {Array.from({length: lineCount}, (_, index) => <div key={index} className={s.filters}>
        <label>{t('Description')}<input name="description" required minLength={2} maxLength={1000}/></label>
        <label>{t('Quantity')}<input name="quantity" required inputMode="decimal" defaultValue="1" pattern="[0-9]+([.,][0-9]{1,3})?"/></label>
        <label>{t('Unit price excl. VAT (€)')}<input name="unit_price" required inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,2})?"/></label>
        <label>{t('VAT % or exempt')}<input name="vat" required placeholder={t('21 or exempt')} pattern="([0-9]{1,2}([.,][0-9]{1,2})?|exempt)"/></label>
      </div>)}
      <div className={s.lineActions}>
        <button type="button" className={s.button} disabled={lineCount >= 30} onClick={() => setLineCount(count => count + 1)}>{t('Add line')}</button>
        {lineCount > 1 && <button type="button" onClick={() => setLineCount(count => count - 1)}>{t('Remove last line')}</button>}
      </div>
      <label>{t('Payment instructions / terms')}<textarea name="terms" maxLength={1000}/></label>
      <p>{t('VAT is your explicit selection. Amounts are rounded per line to euro cents. Saving creates a reviewable draft without consuming a number or sending an email.')}</p>
      <button type="submit" className={s.button}>{pending ? t('Saving…') : t('Save draft for review')}</button>
    </fieldset>
    {!pending && result?.status === 'error' && <p className={s.draftMessage} role="alert">{t(result.message)}</p>}
    {!pending && result?.status === 'uncertain' && <p className={s.draftMessage} role="alert">
      {t('Draft save could not be confirmed. Your entries are still here. Try saving again.')}
    </p>}
    {!pending && result?.status === 'alreadySaved' && <p className={s.draftMessage} role="alert">
      {t('A draft was saved on an earlier attempt.')} <Link href={reviewPath(result.id)}>{t('Review saved draft →')}</Link>
    </p>}
    {result?.status === 'saved' && <p className={s.draftMessage} role="status">
      {t('Draft saved.')} <Link href={reviewPath(result.id)}>{t('Review saved draft →')}</Link>
    </p>}
  </form>;
}
export function IssueForm({id}:{id:string}){
 const {t:adminT,locale:adminLocale}=useAdminI18n();
const [state,action,pending]=useActionState(issueDraft,initialFormActionState);return <form action={action}><input type="hidden" name="draft_id" value={id}/><label className={s.confirm}><input type="checkbox" name="confirmed" value="yes" required disabled={pending}/>{adminT("I checked the customer, issuer, lines, VAT, due date and PDF. Issue this immutable invoice with the next entity invoice number.")}</label><button className={s.button} disabled={pending}>{pending?adminT("Issuing…"):adminT("Issue invoice")}</button>{state.message&&<p role="status">{adminT(state.message)}</p>}</form>;}
export function CancelForm({id}:{id:string}){
 const {t:adminT,locale:adminLocale}=useAdminI18n();
const [state,action,pending]=useActionState(cancelDraft,initialFormActionState);return <details><summary>{adminT("Cancel draft")}</summary><form action={action}><input type="hidden" name="draft_id" value={id}/><label>{adminT("Reason")}<input name="reason" required minLength={8} maxLength={500}/></label><label><input type="checkbox" name="confirmed" value="yes" required/>{adminT("Cancel this draft, retaining its history.")}</label><button disabled={pending}>{adminT("Cancel draft")}</button>{state.message&&<p role="status">{adminT(state.message)}</p>}</form></details>;}
