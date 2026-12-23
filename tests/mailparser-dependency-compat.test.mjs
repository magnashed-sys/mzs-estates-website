import test from 'node:test';
import assert from 'node:assert/strict';
import {simpleParser} from 'mailparser';
import {parsePdfAttachments} from '../lib/accountancy/mailbox/import.mjs';

const pdf=Buffer.from('%PDF-'+'.'.repeat(150));
const source=Buffer.from([
 'From: synthetic@example.invalid','To: receiver@example.invalid','Subject: Invoice',
 'MIME-Version: 1.0','Content-Type: multipart/mixed; boundary="mzs-test"','',
 '--mzs-test','Content-Type: text/html; charset=utf-8','',
 '<h1>Invoice</h1><p>Payment <strong>due</strong> EUR 200.</p>',
 '--mzs-test','Content-Type: application/pdf','Content-Disposition: attachment; filename="invoice.pdf"',
 'Content-Transfer-Encoding: base64','',pdf.toString('base64'),'--mzs-test--',''
].join('\r\n'));

test('maintained HTML parser remains compatible with ordinary mailparser conversion',async()=>{
 const parsed=await simpleParser(Buffer.from("From: synthetic@example.invalid\r\nTo: receiver@example.invalid\r\nSubject: HTML test\r\nMIME-Version: 1.0\r\nContent-Type: text/html; charset=utf-8\r\n\r\n<h1>Invoice</h1><p>Payment <strong>due</strong> EUR 200.</p>"));
 assert.match(parsed.text,/Payment due EUR 200/);
});
test('MZS import still retains the exact PDF beside an HTML message body',async()=>{
 const files=await parsePdfAttachments(source);
 assert.equal(files.length,1);
 assert.equal(files[0].name,'invoice.pdf');
 assert.deepEqual(files[0].bytes,pdf);
});
