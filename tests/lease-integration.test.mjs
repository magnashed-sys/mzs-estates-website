import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import ts from 'typescript';import {readFileSync} from 'node:fs';
function module(file,extras={}){const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,...extras});return exports;}
const cash=module('lib/estates/lease-cashflow.ts'),unit=module('lib/estates/unit-contracts.ts');
test('cashflow counts partial receipts, reversed entries and overdue invoices without counting drafts',()=>{const invoices=[{id:'a',total:121,due_date:'2026-11-30'},{id:'b',total:300,due_date:'2026-12-31'}];const payments=[{invoice_id:'a',amount:20,reversed_at:null},{invoice_id:'a',amount:80,reversed_at:'2026-12-01'}];assert.equal(cash.invoiceBalance(invoices[0],payments),101);const totals=cash.cashflowSummary(invoices,payments,'2026-12-01');assert.equal(totals.overdue,101);assert.equal(totals.outstanding,401);assert.equal(totals.received,20)});
test('forecast respects cutover, partial months, tax, stopping, term limit and leap years',()=>{const c={status:'active',first_period:'2028-02-01',lease_start:'2028-02-15',lease_end:null,max_terms:2,prorate:true,lines:[{amount:'290',vat:'21'}]};assert.equal(cash.rentalForecast([c],'2028-01'),0);assert.equal(cash.rentalForecast([c],'2028-02'),181.5);assert.equal(cash.rentalForecast([c],'2028-03'),350.9);assert.equal(cash.rentalForecast([c],'2028-04'),0);assert.equal(cash.rentalForecast([{...c,status:'stopped'}],'2028-03'),0)});
test('unit tenancy excludes draft/stopped/future/ended contracts',()=>{const c={id:'x',status:'active',unit_ids:['unit'],lease_start:'2026-12-01',lease_end:'2027-12-31',lines:[{amount:'1000'}]};assert.equal(unit.currentUnitContracts([c],'unit','2026-11-30').length,0);assert.equal(unit.currentUnitContracts([c],'unit','2026-12-01').length,1);assert.equal(unit.currentUnitContracts([{...c,status:'stopped'}],'unit','2026-12-01').length,0);assert.equal(unit.currentUnitContracts([c],'other','2026-12-01').length,0);assert.equal(unit.currentUnitContracts([c],'unit','2028-01-01').length,0)});
function mail(env={},outcome={}){const transports=[],sent=[],results=[],pdfInputs=[];const api=module('lib/estates/invoice-delivery.ts',{Buffer,process:{env:{VERCEL_ENV:'preview',NEXT_PUBLIC_SUPABASE_URL:'https://senonkpxdtlhyhrubicg.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture',...env}},require(name){if(name==='nodemailer')return {default:{createTransport:opts=>{transports.push(opts);return {sendMail:async m=>{sent.push(m);if(outcome.throw)throw new Error();return {accepted:['tenant@example.invalid']};},close(){}}}}};if(name==='@supabase/supabase-js')return {createClient:()=>({rpc:async(_,args)=>{results.push(args);return {data:!outcome.persistError}}})};if(name==='./invoice-pdf')return {invoicePdf:async(input)=>{pdfInputs.push(input);return Buffer.from('fixture-pdf');}};if(name==='../mzs/rental-notifications')return {classifyRentalMailFailure:()=>outcome.failure||'uncertain'};throw new Error(name)}});return {api,transports,sent,results,pdfInputs};}
const invoice={number:'TEST-000001',issued_on:'2026-11-14',due_date:'2026-11-30',total:121,payload:{subject:'December rent',period_start:'2026-12-01',period_end:'2026-12-31',snapshot:{tenant_name:'Fixture',tenant_email:'tenant@example.invalid',issuer_name:'Fixture issuer',issuer_iban:'NLTEST',notes:'PRIVATE INTERNAL NOTE'}}};
test('Staging invoice capture ignores SMTP secrets and attaches PDF without internal notes',async()=>{const h=mail({SMTP_HOST:'production-secret',MZS_LEASE_INVOICE_SEND_ENABLED:'true'});const send=await h.api.prepareInvoiceDelivery(invoice);assert.equal(await send('id','token'),'captured');assert.equal(h.transports[0].streamTransport,true);assert.equal(h.transports[0].host,undefined);assert.equal(h.sent[0].attachments[0].filename,'TEST-000001.pdf');assert.doesNotMatch(h.sent[0].text,/PRIVATE INTERNAL NOTE/)});
test('production invoice mail requires explicit release switch and matching database',async()=>{for(const env of [{VERCEL_ENV:'production',NEXT_PUBLIC_SUPABASE_URL:'https://ptrnjzmcehrhbsfxntgw.supabase.co'},{VERCEL_ENV:'preview',NEXT_PUBLIC_SUPABASE_URL:'https://ptrnjzmcehrhbsfxntgw.supabase.co',MZS_LEASE_INVOICE_SEND_ENABLED:'true'}])await assert.rejects(mail(env).api.prepareInvoiceDelivery(invoice),/not been enabled/)});
test('recipient lists and header injection cannot be sent',async()=>{for(const recipient of ['a@example.invalid,b@example.invalid','a@example.invalid\r\nBcc: someone@example.invalid'])await assert.rejects(mail().api.prepareInvoiceDelivery({...invoice,payload:{...invoice.payload,snapshot:{...invoice.payload.snapshot,tenant_email:recipient}}}),/single valid tenant email/)});
test('unknown delivery and lost acknowledgement remain uncertain',async()=>{for(const outcome of [{throw:true},{persistError:true}]){const h=mail({},outcome);assert.equal(await (await h.api.prepareInvoiceDelivery(invoice))('id','token'),'uncertain')}});

test('forecast rounds exact half cents like PostgreSQL invoice generation',()=>{
 const c={status:'active',first_period:'2027-04-01',lease_start:'2027-04-16',lease_end:null,max_terms:1,prorate:true,lines:[{amount:'0.29',vat:'exempt'}]};
 assert.equal(cash.rentalForecast([c],'2027-04'),0.15);
});

test('invoice reply-to uses frozen issuer profile and rejects header injection',async()=>{
 const updated={...invoice,payload:{...invoice.payload,snapshot:{...invoice.payload.snapshot,issuer_details:{reply_to:'billing@example.invalid'}}}};
 const h=mail();await (await h.api.prepareInvoiceDelivery(updated))('id','token');assert.equal(h.sent[0].replyTo,'billing@example.invalid');
 await assert.rejects(mail().api.prepareInvoiceDelivery({...updated,payload:{...updated.payload,snapshot:{...updated.payload.snapshot,issuer_details:{reply_to:'a@example.invalid\r\nBcc: b@example.invalid'}}}}),/single valid reply-to/);
});

test('private rent uses only the issuer signature and Dutch PDF address without changing its source',async()=>{
 const person={...invoice,payload:{...invoice.payload,snapshot:{...invoice.payload.snapshot,issuer_name:'Private issuer',issuer_address:'Straat 1\nNH\nNetherlands',tenant_address:'Netherlands',issuer_details:{country:'Netherlands'}}}};
 const h=mail();assert.equal(await (await h.api.prepareInvoiceDelivery(person,true))('id','token'),'captured');
 assert.match(h.sent[0].text,/Met vriendelijke groet,\nPrivate issuer\n\nDit/);
 assert.equal(h.sent[0].bcc,'magdy@mzsgroup.eu');
 assert.equal(h.pdfInputs[0].payload.snapshot.issuer_address,'Straat 1\nNH, Nederland');
 assert.equal(h.pdfInputs[0].payload.snapshot.issuer_details.country,'Nederland');
 assert.equal(person.payload.snapshot.issuer_address,'Straat 1\nNH\nNetherlands');
 const regular=mail();await (await regular.api.prepareInvoiceDelivery(person))('id','token');
 assert.match(regular.sent[0].text,/Private issuer\nMZS Group/);
});
