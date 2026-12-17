import nodemailer from 'nodemailer';
import {createClient} from '@supabase/supabase-js';
import {classifyRentalMailFailure} from '../mzs/rental-notifications';
import {invoicePdf,type InvoiceDocument} from './invoice-pdf';
export function invoiceMailMode(){
 const e=process.env;
 if(e.VERCEL_ENV==='preview'&&e.NEXT_PUBLIC_SUPABASE_URL==='https://senonkpxdtlhyhrubicg.supabase.co')return 'capture';
 if(e.VERCEL_ENV==='production'&&e.NEXT_PUBLIC_SUPABASE_URL==='https://ptrnjzmcehrhbsfxntgw.supabase.co'&&e.MZS_LEASE_INVOICE_SEND_ENABLED==='true')return 'smtp';
 throw new Error('Invoice sending has not been enabled for this environment.');
}
export async function prepareInvoiceDelivery(i:InvoiceDocument,privateIssuer=false){
 const mode=invoiceMailMode(),e=process.env;
 const to=i.payload.snapshot.tenant_email?.trim().toLowerCase();
 if(!to||!/^[^@\s<>;,]+@[^@\s<>;,]+\.[^@\s<>;,]+$/.test(to))throw new Error('A single valid tenant email is required on the approved invoice.');
 const replyTo=i.payload.snapshot.issuer_details?.reply_to?.trim();
 if(replyTo&&!/^[^@\s<>;,]+@[^@\s<>;,]+\.[^@\s<>;,]+$/.test(replyTo))throw new Error('A single valid reply-to email is required.');
 const key=e.SUPABASE_SERVICE_ROLE_KEY;if(!key)throw new Error('Trusted invoice delivery worker is not configured.');
 const host=e.MZS_SMTP_HOST||e.SMTP_HOST,port=Number(e.MZS_SMTP_PORT||e.SMTP_PORT||587),user=e.MZS_SMTP_USER||e.SMTP_USER,pass=e.MZS_SMTP_PASSWORD||e.SMTP_PASSWORD,from=e.MZS_SMTP_FROM||e.SMTP_FROM||user;
 if(mode==='smtp'&&(!host||!user||!pass||!from||![465,587].includes(port)))throw new Error('Invoice SMTP settings are incomplete.');
 const datum=(iso:string)=>new Intl.DateTimeFormat('nl-NL',{year:'numeric',month:'long',day:'numeric',timeZone:'UTC'}).format(new Date(iso));
 const bedrag=new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format(Number(i.total));
 const snapshot=i.payload.snapshot;
 const dutchAddress=(value:string)=>String(value||'').replace(/\b(?:The )?Netherlands\b/gi,'Nederland');
 const pdf=await invoicePdf(privateIssuer?{...i,payload:{...i.payload,snapshot:Object.assign({},snapshot,{
  issuer_address:dutchAddress(snapshot.issuer_address).replace(/\bNH[ \t]*\r?\n[ \t]*Nederland\b/i,'NH, Nederland'),
  tenant_address:dutchAddress(snapshot.tenant_address),
  ...(snapshot.issuer_details?.country?{issuer_details:{...snapshot.issuer_details,country:dutchAddress(snapshot.issuer_details.country)}}:{})
 })}}:i);
 const signature=privateIssuer?String(snapshot.issuer_name):String(snapshot.issuer_name)+'\nMZS Group';
 const worker=createClient(e.NEXT_PUBLIC_SUPABASE_URL!,key,{auth:{persistSession:false,autoRefreshToken:false}});
 return async(id:string,token:string)=>{
  const transport=mode==='capture'?nodemailer.createTransport({streamTransport:true,buffer:true,newline:'unix'}):nodemailer.createTransport({host,port,secure:port===465,requireTLS:port===587,auth:{user,pass},tls:{minVersion:'TLSv1.2'},connectionTimeout:8000,greetingTimeout:6000,socketTimeout:10000});
  let status='uncertain';let category:string|null=null;
  try{const result=await transport.sendMail({from:mode==='capture'?'MZS Group <staging@example.invalid>':from,to,bcc:'magdy@mzsgroup.eu',replyTo:replyTo||undefined,subject:`Huurfactuur ${i.number}`,text:`Beste ${i.payload.snapshot.tenant_name},\n\nIn de bijlage vindt u huurfactuur ${i.number} voor de periode van ${datum(i.payload.period_start)} tot en met ${datum(i.payload.period_end)}.\n\nFactuurbedrag: ${bedrag}\nVervaldatum: ${datum(i.due_date)}\nIBAN: ${i.payload.snapshot.issuer_iban}\nVermeld bij uw betaling factuurnummer ${i.number}.\n\nMet vriendelijke groet,\n${signature}\n\nDit is een geautomatiseerd bericht. Heeft u vragen over deze factuur? U kunt rechtstreeks op deze e-mail antwoorden.`,attachments:[{filename:i.number+'.pdf',content:pdf,contentType:'application/pdf'}],messageId:`<lease-${id}-${token}@notifications.mzsgroup.com>`});
   status=mode==='capture'?'captured':result.accepted?.some((a:string|{address:string})=>(typeof a==='string'?a:a.address).toLowerCase()===to)?'accepted':'failed';
  }catch(error){status=classifyRentalMailFailure(error)==='uncertain'?'uncertain':'failed';category=status==='uncertain'?'smtp_outcome_unknown':'smtp_not_accepted';}finally{transport.close();}
  const {data,error}=await worker.rpc('mzs_finish_lease_invoice_mail',{p_id:id,p_token:token,p_status:status,p_error:category});
  if(error||!data)return 'uncertain';return status;
 };
}
