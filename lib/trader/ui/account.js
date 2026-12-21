import {date,money} from './chart.js';

const root=document.getElementById('account');
const escapeText=value=>String(value??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const qty=n=>Number.isFinite(n)?n.toLocaleString('nl-NL',{maximumFractionDigits:16}):'–';
const units=(n,k)=>Number.isFinite(n)?qty(n)+(k?' '+escapeText(k):''):'–';
const rate=n=>Number.isFinite(n)?qty(Number((n*100).toFixed(8)))+'%':'–';
const when=t=>Number.isFinite(t)?date(t,{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'–';
const table=(headers,rows)=>'<div class="scroll"><table><thead><tr>'+headers.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map((v,i)=>'<td data-label="'+headers[i]+'">'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const heading=(label,connected=false)=>`<div class="pagehead"><h1>Mijn Bitvavo</h1><span class="pill ${connected?'good':''}">${label}</span></div>
<p class="acct-intro">Je eigen rekening staat los van de fictieve <a href="#proef30">30-dagenproef</a>. Trader kan hier alleen gegevens opvragen.</p>`;
const note=message=>message?`<p class="notice stop" role="alert">${escapeText(message)}</p>`:'';
const loading=message=>{root.innerHTML=heading('Alleen lezen')+`<div role="status" class="notice">${message}</div>`};
const retry='<button type="button" class="secondary" data-acct="status">Opnieuw controleren</button>';
const unlink=`<article class="panel below"><div class="between"><div><h2>Koppeling beheren</h2>
<p class="small">Ontkoppelen verwijdert de opgeslagen sleutel en het geheim uit deze app. Je kunt de sleutel ook bij Bitvavo intrekken.</p></div>
<button type="button" class="secondary" data-acct="disconnect">Ontkoppelen</button></div></article>`;

function form(message=''){
 root.innerHTML=heading('Niet gekoppeld')+note(message)+`
 <div class="acct-grid">
  <article class="panel">
   <h2>Bitvavo koppelen</h2>
   <p class="small">Vul beide velden alleen hier in. Deel deze gegevens nooit in de chat.</p>
   <form id="acct-form" autocomplete="off" method="post">
    <label>API-sleutel<input id="acct-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" required aria-describedby="acct-info"></label>
    <label>API-geheim<input id="acct-secret" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" required aria-describedby="acct-info"></label>
    <label class="acct-check"><input id="acct-confirm" type="checkbox" required>
    <span>Ik heb bij Bitvavo alleen <b>Informatie bekijken</b> aangezet. Handelen en opnemen staan uit.</span></label>
    <button class="primary" type="submit">Account koppelen</button>
    <span id="acct-info" class="small">Na controle bewaart de server beide gegevens versleuteld onder je gebruikersaccount.</span>
   </form>
  </article>
  <article class="panel"><div class="strat"><div class="tile"><svg aria-hidden="true"><use href="#i-shield"/></svg></div><h2>Alleen leesrechten</h2></div>
    <ol><li>Open je API-instellingen op de website van Bitvavo.</li>
     <li>Controleer de rechten van je sleutel. Gebruik bij voorkeur een aparte sleutel voor deze app.</li>
     <li>Controleer of de sleutel actief is en kopieer de gegevens naar het formulier.</li></ol>
    <p>Na het koppelen zie je je tegoeden, recente transacties en persoonlijke tarieven voor BTC/EUR, voor zover beschikbaar.</p>
    <a target="_blank" rel="noopener noreferrer" href="https://support.bitvavo.com/hc/nl/articles/4405059841809-Wat-zijn-API-sleutels-en-hoe-maak-ik-ze-aan">Uitleg van Bitvavo over API-sleutels ↗</a>
  </article>
 </div>`;
}

function historyRow(h){
 const kind=new Map([['buy','Aankoop'],['sell','Verkoop'],['deposit','Storting'],['withdrawal','Opname'],['staking','Staking'],['transfer','Overboeking'],['trade','Transactie']]);
 const label=kind.get(String(h.type).toLowerCase())||h.type||'Transactie';
 const flow=Number.isFinite(h.sentAmount)||Number.isFinite(h.receivedAmount);
 const amount=flow?[Number.isFinite(h.sentAmount)?units(h.sentAmount,h.sentCurrency):'',Number.isFinite(h.receivedAmount)?units(h.receivedAmount,h.receivedCurrency):''].filter(Boolean).join(' → '):units(h.amount,h.symbol);
 return [when(h.timestamp),escapeText(label)+(h.market?' · '+escapeText(h.market):''),amount,units(h.price,h.priceCurrency),units(h.fee,h.feeCurrency)]
}
function render(d){
 const holdings=d.balances.slice().sort((a,b)=>a.symbol===b.symbol?0:a.symbol==='EUR'?-1:b.symbol==='EUR'?1:a.symbol.localeCompare(b.symbol));
 const eur=holdings.find(q=>q.symbol==='EUR');
 const tx=d.history.slice().sort((a,b)=>b.timestamp-a.timestamp);
 const f=d.fees,partial=d.partial||[];
 const balanceRows=holdings.map(b=>['<strong>'+escapeText(b.symbol)+'</strong>',qty(b.available),qty(b.inOrder),Number.isFinite(b.available)&&Number.isFinite(b.inOrder)?qty(Number((b.available+b.inOrder).toPrecision(15))):'–']);
 const feeText='Persoonlijke tarieven voor BTC/EUR';
 root.innerHTML=heading('Gekoppeld · Alleen lezen',true)+`
 <article class="panel">
  <div class="between"><h2>Rekeningsaldo</h2><div class="sync"><span>Opgehaald op ${when(d.at)}</span><button type="button" class="secondary" data-acct="read">Verversen</button></div></div>
  <div class="acct-metrics">
   <div class="stat"><span class="small">Beschikbare euro’s</span><strong>${money(eur?eur.available:0)}</strong></div>
   <div class="stat"><span class="small">Euro’s in orders</span><strong>${money(eur?eur.inOrder:0)}</strong></div>
   <div class="stat"><span class="small">Maker · BTC/EUR</span><strong>${rate(f?.maker)}</strong></div>
   <div class="stat"><span class="small">Taker · BTC/EUR</span><strong>${rate(f?.taker)}</strong></div>
  </div>
  ${f?'':'<p class="small amber">'+feeText+' zijn nu niet beschikbaar.</p>'}
  <p class="small">De eurobedragen zijn exclusief de waarde van je cryptomunten. De tarieven veranderen de berekening van de proef niet.</p>
 </article>
 <article class="panel below"><h2>Tegoeden per valuta</h2>
 ${holdings.length?table(['Valuta','Beschikbaar','In orders','Totaal'],balanceRows):'<p>Bitvavo meldt geen tegoeden.</p>'}</article>
 <article class="panel below"><h2>Recente transacties</h2>
 ${partial.includes('Historie')?'<p class="amber">De transactiehistorie is nu niet beschikbaar.</p>':tx.length?'<p class="small">Maximaal 25 transacties. Tijden in Amsterdam.</p>'+table(['Datum','Type','Bedrag','Koers','Kosten'],tx.map(historyRow)):'<p>Bitvavo heeft geen recente transacties teruggegeven.</p>'}</article>
 ${unlink}`;
}

let generation=0,controller=null;
function reset(){
 generation++;
 controller?.abort();
 controller=null;
 root.replaceChildren();
}
async function request(action,credentials){
 reset();
 const seq=generation;
 controller=new AbortController();
 const timeout=setTimeout(()=>controller?.abort(),30000);
 const method=action==='status'?'GET':'POST';
 loading(({read:'Gegevens ophalen…',connect:'Koppeling controleren…',disconnect:'Koppeling verwijderen…'})[action]||'Verbinding controleren…');
 try{
  const options={method,credentials:'same-origin',mode:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal,referrerPolicy:'same-origin'};
  if(method==='POST'){
   options.headers={'Content-Type':'application/json','X-Trader-Operation':'account'};
   options.body=JSON.stringify({action,...credentials});
  }
  credentials=null;
  const pending=fetch('/admin/workspaces/crypto-trader/bitvavo',options);
  delete options.body;
  const res=await pending;
  if(!res.headers.get('content-type')?.includes('application/json'))throw Error();
  const data=await res.json();
  if(seq!==generation)return;
  if(!res.ok){
   const msg=typeof data.error==='string'?data.error:'Controle mislukt. Probeer het opnieuw.';
   if(action==='connect'&&data.saved===false&&res.status!==429){
    form(msg+' De koppeling is niet opgeslagen.');return
   }
   if(action==='connect'&&[400,422].includes(res.status)){form(msg);return}
   root.innerHTML=heading('Controle nodig')+note(msg)+retry+(action==='read'||action==='disconnect'?unlink:'');
   return;
  }
  if(!data.ready){
   root.innerHTML=heading('Niet beschikbaar')+'<p class="notice wait">De beveiligde opslag is nog niet beschikbaar. Vul nu geen sleutels in.</p>'+retry+(data.connected?unlink:'');
   return;
  }
  if(!data.connected){
   form();
   if(action==='disconnect')root.querySelector('.acct-grid').insertAdjacentHTML('beforebegin','<p class="notice good" role="status">De koppeling is verwijderd.</p>');
   return;
  }
  if(action==='status')return request('read');
  render(data)
 }catch{
  if(seq===generation)root.innerHTML=heading('Controle nodig')+note('De app kon de verbinding niet bevestigen. Controleer de status opnieuw.')+retry+(action==='read'||action==='disconnect'?unlink:'');
 }finally{
  clearTimeout(timeout);
  if(seq===generation)controller=null;
 }
}
root.addEventListener('submit',e=>{
 e.preventDefault();
 const f=e.target;
 if(f.id!=='acct-form'||!f.reportValidity()||!f.querySelector('#acct-confirm').checked)return;
 const key=f.querySelector('#acct-key').value.trim(),secret=f.querySelector('#acct-secret').value.trim();
 f.reset();
 if(!/^[!-~]{64}$/.test(key)||!/^[!-~]{16,256}$/.test(secret)){
  form('Controleer beide velden. De sleutel bestaat uit 64 tekens. Kopieer sleutel en geheim zonder spaties.');return
 }
 request('connect',{key,secret});
});
root.addEventListener('click',e=>{
 const action=e.target.closest('button[data-acct]')?.dataset.acct;
 if(!['status','disconnect','read'].includes(action))return;
 if(action==='disconnect'&&!window.confirm('Wil je de opgeslagen koppeling met Bitvavo verwijderen? Je tegoeden blijven bij Bitvavo.'))return;
 request(action);
});
export function showAccount(view){
 if(view==='account')request('status');
 else reset()
}
window.addEventListener('pagehide',reset);
window.addEventListener('pageshow',e=>{if(e.persisted&&!root.hidden)showAccount('account')});
