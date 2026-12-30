'use client';
import {useAdminI18n} from '../../../lib/admin/i18n';

import CountrySelect from "../../components/CountrySelect";
import PhoneInput from "../../components/PhoneInput";
import {useMemo, useState, useTransition} from 'react';
import {useRegisterFilter} from '../../../lib/admin/use-register-filter';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {saveRelationship} from './actions';
import {useAdminUnsavedChanges} from '../AdminNavigationGuard';
import DeleteRelationship from './DeleteRelationship';
import CompanyFields from './CompanyFields';
import {addressFields, formatBillingAddress, normalizedEmail, relationshipRoles, unextendedMembers, type RelationshipRecord, type RelationshipMember} from '../../../lib/relationships/model';
import s from '../group/estates/contracts/contracts.module.css';
import crm from './crm-register.module.css';

type Draft = Omit<RelationshipRecord, 'id' | 'version'>;
type Props = {relationships: RelationshipRecord[]; members?: RelationshipMember[]; initialKind?: 'person' | 'company'; createInitially?: boolean; initialEdit?: string; initialProfile?: string; initialFilter?: 'all' | 'company'};
function newDraft(kind: 'person' | 'company', member?: RelationshipMember): Draft {
  return {kind, name: member?.full_name || member?.email || '', email: member?.email || '', address:'', billing_address:{}, phone:'', reference:'', roles:member?.role==='partner'?['client','partner']:['client'], profile_id:member?.id || null};
}
function editable(record: RelationshipRecord): Draft {return {...record,billing_address:Object.values(record.billing_address || {}).some(Boolean)?record.billing_address:undefined};}
const roleLabels: Record<string,string> = {client:'Client', tenant:'Tenant', owner:'Owner', investor:'Investor', partner:'Partner'};

export default function RelationshipRegister({relationships, members = [], initialKind = 'person', createInitially = false, initialEdit, initialProfile, initialFilter = 'all'}: Props) {
 const {t:adminT,locale:adminLocale,language}=useAdminI18n();
 const l=(en:string,es:string)=>language==='es'?es:en;

  const router = useRouter();
  const initialRecord = relationships.find(r => r.id === initialEdit || (r.kind === 'person' && r.profile_id === initialProfile));
  const initialMember = members.find(m => m.id === initialProfile);
  const [editing, setEditing] = useState<RelationshipRecord | null | undefined>(initialRecord || (createInitially || initialMember ? null : undefined));
  const [draft, setDraft] = useState<Draft>(initialRecord ? editable(initialRecord) : newDraft(initialKind, initialMember));
  const [filter, setFilter] = useRegisterFilter('kind', 'all', ['all','person','company']);
  const [search, setSearch] = useRegisterFilter('q');
  const [roleFilter,setRoleFilter]=useRegisterFilter('role', 'all', ['all', ...relationshipRoles]);
  const [accountFilter,setAccountFilter]=useRegisterFilter('account', 'all', ['all','linked','unlinked']);
  const [pending, start] = useTransition();
  const [dirty, setDirty] = useState(false);
  const canLeave = useAdminUnsavedChanges(dirty, pending);
  const [error, setError] = useState('');
  const [existingId, setExistingId] = useState<string>();
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<string | null>(initialRecord?.id || null);
  function updateDraft(update: (previous: Draft) => Draft) {
    setDirty(true);
    setDraft(update);
  }
  function change<K extends keyof Draft>(key: K, value: Draft[K]) {
    updateDraft(previous => ({...previous, [key]: value}));
  }
  function open(record: RelationshipRecord | null, kind: 'person' | 'company' = 'person', member?: RelationshipMember) {
    if (!canLeave()) return;
    setDirty(false);
    setEditing(record); setDraft(record ? editable(record) : newDraft(kind, member)); setError(''); setExistingId(undefined); setNotice(''); setSelected(record?.id || null);
  }
  function closeEditor() {
    setEditing(undefined);
    setDirty(false);
  }
  function afterRemoval(message: string, recordId?: string, accountId?: string) {
    if (recordId && editing?.id === recordId) closeEditor();
    else if (accountId && editing !== undefined && draft.profile_id === accountId) change('profile_id', null);
    if (recordId === selected) setSelected(null);
    setNotice(message);
  }
  const matchedAccount = !draft.profile_id && draft.email ? members.find(m => normalizedEmail(m.email) === normalizedEmail(draft.email)) : undefined;
  const normalizedSearch=search.trim().toLocaleLowerCase(adminLocale);
  const match=(values:string[])=>values.join(' ').toLocaleLowerCase(adminLocale).includes(normalizedSearch);
  const isLinked=(r:RelationshipRecord)=>Boolean(r.profile_id);
  const visible=relationships.filter(r=>
    (filter==='all'||r.kind===filter)&&
    (roleFilter==='all'||(r.roles||[]).includes(roleFilter))&&
    (accountFilter==='all'||(accountFilter==='linked'?isLinked(r):!isLinked(r)))&&
    match([r.name,r.email,r.phone,r.reference,r.address,...(r.roles||[]),...Object.values(r.company_details||{}).filter((v):v is string=>typeof v==='string')])
  );
  const availableAccounts=useMemo(()=>unextendedMembers(relationships,members),[relationships,members]);
  const membersById=useMemo(()=>new Map(members.map(m=>[m.id,m])),[members]);
  const existingAccounts=availableAccounts.filter(m=>
    filter!=='company'&&
    (roleFilter==='all'||roleFilter===m.role)&&
    accountFilter!=='unlinked'&&
    match([m.full_name||'',m.email,m.role||''])
  );
  const alphabetic=new Intl.Collator(adminLocale,{numeric:true,sensitivity:'base'});
  const rows=[
    ...visible.map(record=>({kind:'relationship' as const,record,name:record.name.trim(),id:'relationship:'+record.id})),
    ...existingAccounts.map(member=>({kind:'account' as const,member,name:member.full_name?.trim()||member.email,id:'account:'+member.id})),
  ].sort((a,b)=>alphabetic.compare(a.name,b.name)||a.id.localeCompare(b.id));
  const crmCount=relationships.length+availableAccounts.length;
  const companyCount=relationships.filter(r=>r.kind==='company').length;
  const accountCount=relationships.filter(r=>Boolean(r.profile_id)).length+availableAccounts.length;
  const accountLabel = (id?: string | null) => {
    const member = id ? membersById.get(id) : undefined;
    return member
      ? `${member.full_name || member.email} · ${adminT(member.is_active === false ? 'Inactive' : 'Existing login')}`
      : adminT('No linked login');
  };
  return <>
    <p className={s.status}>{adminT("Use one person record per client and link companies to the same contact account. Roles describe the relationship; login access and project permissions remain controlled separately.")}</p>
    <section className={crm.summary} aria-label={l('CRM relationship overview','Resumen de relaciones CRM')}>
      <div><span>{l('All relationships','Todas las relaciones')}</span><strong>{crmCount}</strong></div>
      <div><span>{l('Companies','Empresas')}</span><strong>{companyCount}</strong></div>
      <div><span>{l('With linked account','Con cuenta vinculada')}</span><strong>{accountCount}</strong></div>
    </section>
    <div className={s.toolbar}>
      <button className={s.button} disabled={pending} onClick={() => open(null,'person')}>{adminT("New client")}</button>
      <button className={s.secondary} disabled={pending} onClick={() => open(null,'company')}>{adminT("New company")}</button>
      <Link className={s.secondary} href="/admin/relationships/activities">{l("CRM follow-ups →","Seguimientos CRM →")}</Link>
    </div>
    {error && <p role="alert" className={s.error}>{adminT(error)}{existingId && <> <button type="button" onClick={() => {const r=relationships.find(r=>r.id===existingId);if(r)open(r);else router.refresh();}}>{adminT("Open existing relationship")}</button></>}</p>}
    {notice && <p role="status" className={s.notice}>{adminT(notice)}</p>}
    {editing !== undefined && <form className={s.panel} onSubmit={event => {
      event.preventDefault(); if(pending)return;setError('');setExistingId(undefined);
      start(async () => {
        try {
          const result = await saveRelationship({...draft}, editing?.id, editing?.version);
          if(result.error){setError(result.error);setExistingId(result.existingId);return;}
          setSelected(result.id || null);closeEditor();setNotice('Relationship saved. Reuse this record for contracts and other roles.');router.refresh();
        } catch {setError('Saving could not be confirmed. Refresh the register before trying again.');}
      });
    }}>
      <h2>{editing ? adminT("Edit relationship") : draft.profile_id ? adminT("Extend existing relationship") : draft.kind === 'company' ? adminT("New company") : adminT("New client")}</h2>
      <fieldset disabled={pending}><div className={s.grid}>
        <label className={s.field}><span>{draft.kind === 'company' ? adminT("Legal company name") : adminT("Full name")}</span><input required minLength={2} maxLength={200} value={draft.name} onChange={e=>change('name',e.target.value)}/></label>
        <label className={s.field}><span>{adminT("Relationship type")}</span><select value={draft.kind} onChange={e=>change('kind',e.target.value)}><option value="person">{adminT("Person")}</option><option value="company">{adminT("Company")}</option></select></label>
        <label className={s.field}><span>{adminT("Email (optional)")}</span><input type="email" maxLength={254} value={draft.email} onChange={e=>change('email',e.target.value)}/></label>
        <PhoneInput key={editing?.id || draft.profile_id || draft.kind} className={s.field} label={adminT("Phone (optional)")} value={draft.phone} onChange={value=>change('phone',value)}/>
        {draft.kind==='company'&&<CompanyFields record={draft} onChange={value=>change('company_details',value)} section="identity"/>}
        <div className={s.wide}><h3>{draft.kind==='company'?adminT("Main address (default for invoices)"):adminT("Billing address")}  {adminT("(optional)")}</h3><div className={s.grid}>{Object.entries(addressFields).map(([key,[label,max,autoComplete]])=><label className={s.field} key={key}><span>{adminT(label)}</span>{key==='country'?<CountrySelect value={draft.billing_address?.country || ''} onChange={value=>updateDraft(previous=>({...previous,billing_address:{...previous.billing_address,country:value}}))}/>:<input maxLength={max} autoComplete={autoComplete} value={draft.billing_address?.[key as keyof typeof addressFields] || ''} onChange={e=>{const value=e.target.value;updateDraft(previous=>({...previous,billing_address:{...previous.billing_address,[key]:value}}));}}/>}</label>)}</div>
        {!draft.billing_address&&draft.address&&<p className={s.help}>{adminT("The existing address is retained until you enter separate address fields.")}</p>}
        <p className={s.preview} style={{whiteSpace:'pre-line'}}>{draft.billing_address?formatBillingAddress(draft.billing_address)||adminT("No billing address supplied."):draft.address||adminT("No billing address supplied.")}</p></div>
        {draft.kind==='company'&&<CompanyFields record={{...draft,address:draft.billing_address?formatBillingAddress(draft.billing_address):draft.address}} onChange={value=>change('company_details',value)} section="delivery"/>}
        <label className={s.field}><span>{adminT("Reference (optional)")}</span><input maxLength={200} value={draft.reference} onChange={e=>change('reference',e.target.value)}/></label>
        <label className={s.field}><span>{draft.kind === 'company' ? adminT("Contact account (optional)") : adminT("Existing client account (optional)")}</span><select value={draft.profile_id || ''} onChange={e=>{
          const m=members.find(m=>m.id===e.target.value);
          updateDraft(previous=>({...previous,profile_id:m?.id || null,name:previous.name || m?.full_name || m?.email || '',email:previous.email || m?.email || ''}));
        }}><option value="">{adminT("No linked login")}</option>{members.map(m=><option key={m.id} value={m.id}>{m.full_name || m.email} · {m.email}{m.is_active===false?adminT(" · Inactive"):''}</option>)}</select></label>
        <div><span className={s.label}>{adminT("RELATIONSHIP ROLES")}</span>{relationshipRoles.map(role=><label key={role} className={s.check}><input type="checkbox" checked={(draft.roles || []).includes(role)} onChange={e=>change('roles',e.target.checked?[...(draft.roles || []),role]:(draft.roles || []).filter(r=>r!==role))}/>{adminT(roleLabels[role])}</label>)}</div>
      </div>
      {matchedAccount && <p className={s.notice}>{adminT("An existing account uses this email:")} {matchedAccount.full_name || matchedAccount.email}. <button className={s.secondary} type="button" onClick={()=>{
        const record=relationships.find(r=>r.kind==='person' && r.profile_id===matchedAccount.id);
        if(draft.kind==='person' && record && record.id!==editing?.id)open(record);else change('profile_id',matchedAccount.id);
      }}>{adminT("Use existing account")}</button></p>}
      <p className={s.help}>{adminT("Saving a relationship does not create another login or send an invitation. Link an existing account to show its companies and activated contracts. Contracts with an account already recorded keep that account. Saved contracts and invoices are not rewritten.")}</p>
      <div className={s.toolbar}><button className={s.button} type="submit">{pending?adminT("Saving…"):adminT("Save relationship")}</button><button className={s.secondary} type="button" onClick={()=>{if(canLeave())closeEditor();}}>{adminT("Cancel")}</button></div>
      </fieldset>
    </form>}
    <div className={s.grid}>
      <label className={s.field}><span>{adminT("Search relationships")}</span><input type="search" value={search} disabled={pending} onChange={e=>setSearch(e.target.value)}/></label>
      <label className={s.field}><span>{adminT("Show")}</span><select value={filter} disabled={pending} onChange={e=>setFilter(e.target.value as typeof filter)}><option value="all">{adminT("People & companies")}</option><option value="person">{adminT("People")}</option><option value="company">{adminT("Companies")}</option></select></label>
      <label className={s.field}><span>{l('Role','Rol')}</span><select value={roleFilter} disabled={pending} onChange={e=>setRoleFilter(e.target.value)}><option value="all">{l('All roles','Todos los roles')}</option>{relationshipRoles.map(role=><option key={role} value={role}>{adminT(roleLabels[role])}</option>)}</select></label>
      <label className={s.field}><span>{l('Linked account','Cuenta vinculada')}</span><select value={accountFilter} disabled={pending} onChange={e=>setAccountFilter(e.target.value as typeof accountFilter)}><option value="all">{l('Any account state','Cualquier estado')}</option><option value="linked">{l('Linked login','Acceso vinculado')}</option><option value="unlinked">{l('Without login','Sin acceso')}</option></select></label>
    </div>
    <div className={crm.results} role="status">
      <span>{l('Showing','Mostrando')} <strong>{rows.length}</strong> {l('of','de')} <strong>{crmCount}</strong> {l('relationships','relaciones')}</span>
      {(search||filter!=='all'||roleFilter!=='all'||accountFilter!=='all')&&<button type="button" disabled={pending} onClick={()=>{setSearch('');setFilter('all');setRoleFilter('all');setAccountFilter('all');}}>{l('Clear filters','Borrar filtros')}</button>}
    </div>
    <div className={s.tableWrap}><table className={s.table}><thead><tr><th>{adminT("Name")}</th><th>{adminT("Roles")}</th><th>{adminT("Email")}</th><th>{adminT("Account / dossier")}</th><th>{adminT("Remove")}</th></tr></thead><tbody>
      {rows.map(row => {
        if (row.kind === 'relationship') {
          const record = row.record;
          const accountId = record.kind === 'person' ? record.profile_id : null;
          return <tr key={row.id} aria-selected={selected === record.id}>
            <td><button disabled={pending} onClick={()=>open(record)}>{record.name}</button><small>{adminT(record.kind === 'company' ? 'Company' : 'Person')}{record.reference ? adminT('· {p0}', {p0: record.reference}) : ''}</small></td>
            <td>{(record.roles || []).map(role => roleLabels[role] ? adminT(roleLabels[role]) : role).join(', ')}</td>
            <td>{record.email || '—'}</td>
            <td>
              <small><Link href={'/admin/relationships/overview?relationship='+record.id}>{adminT('Relationship 360° →')}</Link></small>
              {accountLabel(record.profile_id)}
              {record.profile_id && <small><Link href={'/admin/relationships/'+record.profile_id}>{adminT('Open account dossier →')}</Link></small>}
              <small><Link href={'/admin/relationships/invoices/'+record.id}>{adminT('Historical invoices →')}</Link></small>
            </td>
            <td><DeleteRelationship kind={accountId ? 'account' : 'relationship'} id={accountId || record.id} disabled={pending} onDeleted={()=>afterRemoval('Relationship removed.', record.id, accountId || undefined)}/></td>
          </tr>;
        }
        const member = row.member;
        return <tr key={row.id}>
          <td><button disabled={pending} onClick={()=>open(null,'person',member)}>{member.full_name || member.email}</button><small>{adminT('Person · existing account')}</small></td>
          <td>{adminT(member.role === 'partner' ? 'Partner' : 'Client')}</td>
          <td>{member.email}</td>
          <td>
            <small><Link href={'/admin/relationships/overview?profile='+member.id}>{adminT('Relationship 360° →')}</Link></small>
            <Link href={'/admin/relationships/'+member.id}>{adminT('Open relationship dossier →')}</Link>
            <small>{adminT(member.is_active === false ? 'Inactive' : 'Active')} {adminT('· Add roles and billing details to this relationship')}</small>
          </td>
          <td><DeleteRelationship kind="account" id={member.id} disabled={pending} onDeleted={()=>afterRemoval('Client account removed.', undefined, member.id)}/></td>
        </tr>;
      })}
    </tbody></table></div>
    {!visible.length && !existingAccounts.length && <p className={s.empty}>{adminT("No relationships match this view. Add a client or company to begin.")}</p>}
  </>;
}
