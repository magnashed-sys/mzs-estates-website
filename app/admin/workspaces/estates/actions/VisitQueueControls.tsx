'use client';

import Link from 'next/link';
import {useActionState,useEffect,useRef,useState} from 'react';
import {createAdminTranslator,type AdminLanguage} from '../../../../../lib/admin/translation';
import type {QueueItem} from '../../../../../lib/property-operations/action-queues';
import s from '../../../../staff/staff.module.css';
import a from '../../../operations-actions.module.css';
import {approveSelectedQueueVisits,type QueueApprovalState} from './visit-actions';

const initial:QueueApprovalState={status:'idle'};
const token=(item:QueueItem)=>item.id+':'+(item.correctionId??'');

export default function VisitQueueControls({items,language}:{items:QueueItem[];language:AdminLanguage}){
 const t=createAdminTranslator(language);
 const tr=(en:string,es:string)=>language==='es'?es:en;
 const [checked,setChecked]=useState<string[]>([]);
 const [result,approve,pending]=useActionState(approveSelectedQueueVisits,initial);
 const selectAll=useRef<HTMLInputElement>(null);
 const tokens=items.map(token);
 const count=tokens.filter(value=>checked.includes(value)).length;
 useEffect(()=>{if(selectAll.current)selectAll.current.indeterminate=count>0&&count<items.length;},[count,items.length]);
 useEffect(()=>{if(result.status==='success')setChecked([]);},[result]);
 const message=result.status==='success'
  ?tr('Visits approved: ','Visitas aprobadas: ')+result.count
  :result.status==='invalid'
   ?tr('Select visits and enter a reason of 12–500 characters.','Selecciona las visitas e introduce un motivo de 12 a 500 caracteres.')
   :result.status==='changed'
    ?tr('Nothing approved. A selected visit changed, was already reviewed, or is in a closed week. Refresh the list before trying again.','No se aprobó ninguna visita. Una visita seleccionada cambió, ya fue revisada o está en una semana cerrada. Actualiza la lista antes de volver a intentarlo.')
    :result.status==='uncertain'
     ?tr('The result could not be confirmed. Refresh the list before trying again.','No se pudo confirmar el resultado. Actualiza la lista antes de volver a intentarlo.')
     :'';
 return <>
  {message&&<p role="status" className={result.status==='success'?s.confirm:s.error}>{message}</p>}
  {!items.length?<p>{t('No open actions in this list.')}</p>:<form action={approve}>
   <fieldset className={a.batchControls} disabled={pending}>
    <legend>{tr('Approve visits','Aprobar visitas')}</legend>
    <p>{tr('Select visits on this page. Approval records hours only; it does not add charges to an invoice.','Selecciona las visitas de esta página. La aprobación registra las horas y no añade cargos a una factura.')}</p>
    <div className={a.batchToolbar}>
     <label>{tr('Approval reason','Motivo de aprobación')}
      <input name="note" minLength={12} maxLength={500} required defaultValue={tr('Selected visits checked by Group Admin.','Visitas seleccionadas verificadas por el administrador.')}/>
     </label>
     <button disabled={!count}>{pending?tr('Saving…','Guardando…'):tr('Approve selected visits','Aprobar visitas seleccionadas')+' ('+count+')'}</button>
    </div>
    <div className={s.tableWrap}><table className={s.table}><thead><tr>
     <th scope="col"><input ref={selectAll} type="checkbox" className={a.batchCheck} checked={count===items.length}
      aria-label={tr('Select all visits on this page','Seleccionar todas las visitas de esta página')}
      onChange={event=>setChecked(event.target.checked?tokens:[])}/></th>
     <th scope="col">{t('Property / action')}</th><th scope="col">{t('Work date')}</th>
     <th scope="col">{t('Staff member')}</th><th scope="col">{t('Dossier')}</th>
    </tr></thead><tbody>{items.map(item=>{
     const value=token(item);
     return <tr key={value}>
      <td><input type="checkbox" name="visit" className={a.batchCheck} value={value} checked={checked.includes(value)}
       aria-label={tr('Select visit: ','Seleccionar visita: ')+[item.person,item.date,item.property,t(item.title)].join(' · ')}
       onChange={event=>{const select=event.target.checked;setChecked(prev=>select?[...prev.filter(id=>tokens.includes(id)),value]:prev.filter(id=>id!==value));}}/></td>
      <td><strong>{item.property}</strong><br/>{t(item.title)}{item.detail&&<p className={a.detail}>{item.detail}</p>}</td>
      <td>{item.date}</td><td>{item.person}</td><td><Link href={item.href} prefetch={false}>{t('Open dossier →')}</Link></td>
     </tr>;
    })}</tbody></table></div>
   </fieldset>
  </form>}
 </>;
}
