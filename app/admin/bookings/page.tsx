
import {getAdminI18n} from '../../../lib/admin/i18n-server';
import {Fragment, type ReactNode} from 'react';
import {bookingToday,bookingTodayBoundary} from '../../../lib/estates/booking-timeline';
import Link from "next/link";
import {redirect} from "next/navigation";
import {requireEstateAdmin} from "../../../lib/security/estate-properties";
import s from "./bookings.module.css";

export const dynamic="force-dynamic";
type RawParams=Record<string,string|string[]|undefined>;
type Row={
 id:string;category:"Guest booking"|"Owner stay"|"Unavailable";
 property:string;checkIn:string;checkOut:string;status:string;
 amount:number|null;paid:number;href:string;guestName:string;invoiceRecipient:string;sourceRef:string;
};
type Result={total:number;items:Row[];years:number[];properties:{id:string;name:string}[];
 summary:{agreed:number;paid:number;outstanding:number;credit:number;guest:number;owner:number;blocked:number;requested:number};
 offset:number;limit:number};
const param=(input:RawParams,key:string)=>{
 const value=input[key];return typeof value==="string"?value.trim():"";
};
const money=(v:number, adminLocale = 'en-GB')=>new Intl.NumberFormat(adminLocale,{style:"currency",currency:"EUR"}).format(v);
const formatDate=(s:string, adminLocale = 'en-GB')=>s?new Intl.DateTimeFormat(adminLocale,{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(s+"T12:00:00Z")):"—";
const UUID=/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const style={background:"#ffffff",border:"1px solid #dce3d9",padding:20,borderRadius:5} as const;
const control={padding:"11px 12px",minWidth:155,maxWidth:"100%",boxSizing:"border-box",color:"#243f35",background:"#ffffff",border:"1px solid #cbd9ce",borderRadius:4,minHeight:44} as const;
const linkStyle={color:"#28543f",textDecoration:"none"} as const;
const statuses=["requested","confirmed","cancelled","declined","blocked","test_approved","approved","pending","rejected","withdrawn"];
const categories=["Guest booking","Owner stay","Unavailable"];
const periods:[string,string][]=[["all","All dates"],["upcoming","Upcoming check-ins"],["current","Current stays"],["past","Completed stays"]];
const detailColumns=["Guest / contact","Invoice recipient","Property","Type","Check-in","Check-out","Total amount","Paid","Outstanding","Payment status"] as const;

function paymentStatus({category,status,amount,paid}:Row) {
 if(category==="Owner stay")return "Complimentary";
 if(category!=="Guest booking"||status!=="confirmed")return "Not applicable";
 if(amount===null)return "Not priced";
 if(amount===0)return "No charge";
 if(paid>amount)return "Overpaid";
 if(paid===amount)return "Paid";
 return paid>0?"Partly paid":"Unpaid";
}
export default async function AdminBookings({searchParams}:{searchParams:Promise<RawParams>}){
 const {t:adminT,locale:adminLocale}=await getAdminI18n();

 const {db}=await requireEstateAdmin();
 const params=await searchParams;
 const query=param(params,"q").slice(0,150);
 const yearRaw=param(params,"year");
 const year=/^\d{4}$/.test(yearRaw)&&Number(yearRaw)>=1900&&Number(yearRaw)<=2199?Number(yearRaw):null;
 const property=UUID.test(param(params,"property"))?param(params,"property"):null;
 const category=categories.includes(param(params,"category"))?param(params,"category"):"all";
 const status=statuses.includes(param(params,"status"))?param(params,"status"):"all";
 const period=periods.some(x=>x[0]===param(params,"period"))?param(params,"period"):"all";
 const archive=["active","archived","all"].includes(param(params,"archive"))?param(params,"archive"):"active";
 const pageSize=[25,50,100].includes(Number(param(params,"size")))?Number(param(params,"size")):25;
 const page=Math.min(Math.max(Number.parseInt(param(params,"page"),10)||1,1),1000);
 const offset=(page-1)*pageSize;
 const {data,error}=await db.rpc("mzs_admin_bookings_search_v2",{
   p_query:query,p_year:year,p_property:property,p_category:category,
   p_status:status,p_period:period,p_archive:archive,p_offset:offset,p_limit:pageSize
 });
 const payload=error?null:data as Result|null;
 const rows=Array.isArray(payload?.items)?payload.items:[];
 const ownerRequestIds=rows.filter(r=>r.category==="Owner stay").map(r=>r.id);
 const ownerLinks=ownerRequestIds.length?await db.from("mzs_owner_stay_requests").select("id,booking_id").in("id",ownerRequestIds):{data:[],error:null};
 const ownerBookings=new Map((ownerLinks.data||[]).map(r=>[r.id,r.booking_id]));
 const total=typeof payload?.total==="number"?payload.total:0;
 const maxPage=Math.max(1,Math.ceil(total/pageSize));
 const href=(next:number)=>{
  const p=new URLSearchParams();
  if(archive!=="active")p.set("archive",archive);
  if(query)p.set("q",query);if(year)p.set("year",String(year));
  if(property)p.set("property",property);
  if(category!=="all")p.set("category",category);
  if(status!=="all")p.set("status",status);
  if(period!=="all")p.set("period",period);
  if(pageSize!==25)p.set("size",String(pageSize));
  if(next>1)p.set("page",String(next));
  return "/admin/bookings"+(p.toString()?"?"+p.toString():"");
 };
 if(!error&&page>maxPage)redirect(href(maxPage));
 const returnTo=href(page);
 const dossierHref=(r:Row)=>{
  const bookingId=r.category==="Owner stay"?ownerBookings.get(r.id):r.id;
  return bookingId?"/admin/bookings/"+bookingId+"?"+new URLSearchParams({returnTo}).toString():"/admin/owner-stays#request-"+r.id;
 };
 const today=bookingToday(),boundary=bookingTodayBoundary(rows,today);
 const todayLine=<tr role="row" data-today-boundary={today} className={s.todayLine}><td role="cell" colSpan={11}><strong>{adminT("Today ·")} {formatDate(today, adminLocale)}</strong><span>{adminT("Later arrivals above · Today and earlier arrivals below")}{boundary===0?adminT(" · No later arrivals on this page"):boundary===rows.length?adminT(" · Earlier arrivals may be on the next page"):''}</span></td></tr>;
 const loadedFrom=total===0?0:offset+1;
 const loadedTo=Math.min(offset+rows.length,total);
 const additionalFilters=[year!==null,property!==null,category!=="all",period!=="all",archive!=="active",pageSize!==25].filter(Boolean).length;
 return <main style={{background:"#f5f5f0",color:"#243f35"}} className={s.page}>
  <div className={s.content}>
   <Link href="/admin/workspaces/group" style={linkStyle}>{adminT("← Group Administration")}</Link>
   <h1 className={s.title}>{adminT("Bookings.")}</h1>
   <p className={s.intro}>{adminT("Find guest reservations, owner stays and unavailable periods.")}</p>
   <nav aria-label={adminT("Booking workflows")} className={s.workflows}>
    <Link href="/admin/bookings/operations" style={{...control,...linkStyle}}>{adminT("Requests & Calendar")}</Link>
    <Link href="/admin/owner-stays" style={{...control,...linkStyle}}>{adminT("Owner stays")}</Link>
   </nav>

   <section style={style} className={s.filterPanel} aria-label={adminT("Search and filter bookings")}>
    <h2>{adminT("Find reservations")}</h2>
    <form action="/admin/bookings" method="GET" className={s.filterForm}>
     <div className={s.filterFields}>
      <label className={s.search}>{adminT("Search")}<input type="search" style={control} name="q" maxLength={150} defaultValue={query} placeholder={adminT("Guest, company, original reference…")}/></label>
      <label>{adminT("Status")}<select style={control} name="status" defaultValue={status}>
       <option value="all">{adminT("All statuses")}</option>
       {statuses.map(value=><option key={value} value={value}>{adminT(value.replaceAll("_"," "))}</option>)}
      </select></label>
     </div>
     <details className={s.moreFilters}>
      <summary>{additionalFilters ? adminT("More filters ({p0} active)", {p0: additionalFilters}) : adminT("More filters")}</summary>
      <div className={s.filterFields}>
       <label>{adminT("Year (check-in)")}<select style={control} name="year" defaultValue={year??""}>
        <option value="">{adminT("All years")}</option>{(payload?.years||[]).map(value=><option key={value} value={value}>{value}</option>)}
       </select></label>
       <label>{adminT("Property")}<select style={control} name="property" defaultValue={property??""}>
        <option value="">{adminT("All properties")}</option>{(payload?.properties||[]).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
       </select></label>
       <label>{adminT("Type")}<select style={control} name="category" defaultValue={category}>
        <option value="all">{adminT("All types")}</option>{categories.map(value=><option key={value} value={value}>{adminT(value)}</option>)}
       </select></label>
       <label>{adminT("Period")}<select style={control} name="period" defaultValue={period}>
        {periods.map(([id,label])=><option key={id} value={id}>{adminT(label)}</option>)}
       </select></label>
       <label>{adminT("Archive")}<select style={control} name="archive" defaultValue={archive}>
        <option value="active">{adminT("Not archived")}</option><option value="archived">{adminT("Archived")}</option><option value="all">{adminT("Including archive")}</option>
       </select></label>
       <label>{adminT("Per page")}<select style={control} name="size" defaultValue={pageSize}>{[25,50,100].map(value=><option key={value} value={value}>{value}</option>)}</select></label>
      </div>
     </details>
     <div className={s.filterActions}>
      <button style={control} className={s.button} type="submit">{adminT("Apply filters")}</button>
      <Link href="/admin/bookings" style={{...control,...linkStyle}}>{adminT("Reset")}</Link>
     </div>
    </form>
    {error&&<p role="alert" className={s.filterError}>{adminT("Booking records could not be loaded. Please refresh or try again. No data has been modified.")}</p>}
    {!error&&<div className={s.resultSummary}>
     <p role="status">{adminT("Showing")} {loadedFrom}–{loadedTo} {adminT("of")} <strong>{total}</strong> {adminT("matching records · Page")} {page} {adminT("of")} {maxPage}</p>
     <a className={s.totalsLink} href="#booking-totals">{adminT("View totals")}</a>
    </div>}
   </section>

   {!error&&<div className={s.results}>
    <section aria-label={adminT("Matching booking records")} className={s.resultPanel}>
     {rows.length ? <div className={s.tableScroll}>
      <table className={s.table} role="table" aria-label={adminT("Matching booking records")}>
       <thead role="rowgroup"><tr role="row">{["Reservation",...detailColumns].map(label=><th key={label} scope="col" role="columnheader">{adminT(label)}</th>)}</tr></thead>
       <tbody role="rowgroup">{rows.map((row,index)=>{
        const isGuest=row.category==="Guest booking";
        const isOwner=row.category==="Owner stay";
        const amount=row.amount;
        const isCurrent=row.checkIn<=today&&row.checkOut>today&&["confirmed","approved"].includes(row.status)&&row.category!=="Unavailable";
        const details:Record<typeof detailColumns[number],ReactNode>={
         "Guest / contact":row.guestName||"—",
         "Invoice recipient":row.invoiceRecipient||"—",
         Property:row.property,
         Type:adminT(row.category),
         "Check-in":<>{formatDate(row.checkIn,adminLocale)}{isCurrent&&<small className={s.currentStay}>{adminT("Current stay")}</small>}</>,
         "Check-out":formatDate(row.checkOut,adminLocale),
         "Total amount":isOwner?adminT("Complimentary"):amount===null?adminT("Not priced"):money(amount,adminLocale),
         Paid:isGuest?money(row.paid,adminLocale):"—",
         Outstanding:isGuest&&row.status==="confirmed"&&amount!==null?money(Math.max(0,amount-row.paid),adminLocale):"—",
         "Payment status":adminT(paymentStatus(row)),
        };
        return <Fragment key={row.category+row.id}>
         {index===boundary&&todayLine}
         <tr role="row" className={s.bookingRow}>
          <td role="cell" className={s.reservation}>
           <Link href={dossierHref(row)} style={linkStyle}>
            {/^(LN|MB)-\d{4,}$/.test(row.sourceRef)&&<strong>{row.sourceRef}</strong>}
            {isOwner&&!ownerBookings.get(row.id)?adminT("Manage request →"):adminT("Open dossier →")}
           </Link>
           <span className={s.reservationState} data-state={row.status}>
            <span className={s.visuallyHidden}>{adminT("Reservation status")} </span>{adminT(row.status.replaceAll("_"," "))}
           </span>
          </td>
          {detailColumns.map(label=><td key={label} role="cell"><span className={s.cellLabel} aria-hidden="true">{adminT(label)}</span>{details[label]}</td>)}
         </tr>
        </Fragment>;
       })}{boundary===rows.length&&todayLine}</tbody>
      </table>
     </div>:<p className={s.empty}>{adminT("No reservations match these filters. Change the year or search terms.")}</p>}
    </section>

    <nav aria-label={adminT("Booking result pages")} className={s.pagination}>
     <div>{page>1?<Link style={{...control,...linkStyle}} href={href(page-1)}>{adminT("← Previous page")}</Link>:<span>{adminT("First page")}</span>}</div>
     <span>{adminT("Page")} {page} / {maxPage}</span>
     <div>{page<maxPage?<Link style={{...control,...linkStyle}} href={href(page+1)}>{adminT("Next page →")}</Link>:<span>{adminT("Last page")}</span>}</div>
    </nav>

    <div id="booking-totals" className={s.totals}>
     <section aria-label={adminT("Filtered booking totals")} className={s.totalGrid}>
      {([["Guest bookings",payload?.summary?.guest],["Awaiting review",payload?.summary?.requested],["Owner stays",payload?.summary?.owner],["Unavailable periods",payload?.summary?.blocked]] as const).map(([label,amount])=>
       <div key={label} style={style}><small>{adminT(label)}</small><p>{amount??0}</p></div>
      )}
     </section>
     <section aria-label={adminT("Filtered payment totals")} className={s.totalGrid}>
      {([["Total booking value",payload?.summary?.agreed],["Paid",payload?.summary?.paid],["Outstanding",payload?.summary?.outstanding],["Overpaid / credit",payload?.summary?.credit]] as const).map(([label,value])=>
       <div key={label} style={style}><small>{adminT(label)}</small><p>{value==null?adminT("Unavailable"):money(value,adminLocale)}</p></div>
      )}
     </section>
     <p className={s.note}>{adminT("Totals cover all matching confirmed guest bookings across all pages. Owner stays are complimentary. Paid includes historical settlements confirmed by the owner and excludes reversed receipts.")}</p>
    </div>
   </div>}
   <p className={s.note}>{adminT("Reservations are listed by arrival date, newest first. Confirmed amounts are not proof of payment. Booking requests, cancellations and owner stays continue to use their existing controlled workflows.")}</p>
  </div>
 </main>;
}
