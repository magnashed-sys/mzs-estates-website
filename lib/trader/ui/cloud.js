import {createDiscoveryView} from './discovery-view.js';
import {models,compare} from './models.js';
import {H,hour,value,entry,liquidation,FEE} from './engine.js';
import {money,pct,date,clock} from './chart.js';
import {depth} from './scout.js';
const {discoveryView,studyDialog}=createDiscoveryView({date,money,pct,hour});
let cohort='last',exitWindow='direct';
const $=id=>document.getElementById(id),drawer=$('drawer');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
let remote=null,series=null,quotes=null,problem='',inflight=false,days=30,current='vergelijk',ds='bv',review=null,lastCheck=0;
const round=x=>x.toLocaleString('nl-NL',{maximumFractionDigits:2});
const rate=x=>x==null?'–':x.toLocaleString('nl-NL',{maximumSignificantDigits:6});
const usd=x=>x==null?'–':'$ '+round(x);
const change=n=>`<span class="${n>0?'pos':n<0?'neg':''}">${pct(n)}</span>`;
const metric=(a,b)=>`<div><span class="small">${a}</span><strong>${b}</strong></div>`;
const dot=m=>`<span class="ldot" style="background:${m.color}"></span>${m.title}`;
const datatable=(heads,rows)=>`<div class="scroll"><table><thead><tr>${heads.map(t=>'<th>'+t+'</th>').join('')}</tr></thead><tbody>${rows.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`;
const newer=()=>remote&&remote.end===hour(Date.now())&&!remote.obs.failure;
const bit='https://api.bitvavo.com/v2/';
let waitUntil=0;
async function market(path){
 const external=path==='solana';
 if(!external&&Date.now()<waitUntil)throw Error('Tijdelijke koerslimiet, probeer het later opnieuw.');
 const u=external?'https://api.geckoterminal.com/api/v2/networks/solana/new_pools?include=base_token%2Cquote_token&page=1':bit+path;
 const resp=await fetch(u,{credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal:AbortSignal.timeout(13000)});
 if(resp.status===429&&!external)waitUntil=Date.now()+900000;
 if(!resp.ok)throw Error('Tijdelijk geen openbare gegevens voor deze controle.');
 return resp.json()
}
async function api(which,payload){
 const write=['review','decision'].includes(which);
 if(!write&&!['desk','archive'].includes(which))throw Error('Ongeldige actie.');
 const resp=await fetch(write?'../tickets':'./'+which+'.json',{
   cache:'no-store',credentials:'same-origin',mode:'same-origin',redirect:'error',
   signal:AbortSignal.timeout(40000),
   ...(write?{method:'POST',headers:{'Content-Type':'application/json','X-Trader-Operation':'research'},body:JSON.stringify({...payload,op:which})}:{})
 });
 if(!resp.headers.get('content-type')?.includes('json'))throw Error('De centrale opslag reageert niet. Meld je opnieuw aan.');
 const data=await resp.json();
 if(!resp.ok)throw Error(data.error||'Controle niet gelukt');return data
}
function open(title,html){
 $('drawerTitle').textContent=title;$('drawerBody').innerHTML=html;
 if(!drawer.open)drawer.showModal();drawer.scrollTop=0
}
function status(){
 const checked=remote?.obs.at;
 return `<div class="sync ${newer()?'':'amber'}"><span>${inflight?'Controle bezig…':checked?'Laatste controle · '+date(checked):'Nog geen centrale meting'}</span><button class="text" data-sync="1" ${inflight?'disabled':''}>Verversen</button></div>`+
 (problem?`<div class="notice stop">${esc(problem)} Geen nieuwe tickets tot de controle slaagt.</div>`:'')+
 (remote&&!newer()?'<div class="notice wait">Uurmeting verouderd. De getoonde resultaten zijn historisch.</div>':'')
}
function lines(results){
 const W=Math.max(250,Math.min(1150,$('vergelijk').clientWidth-46)),w=W-58,h=W<540?162:204;
 const curves=results.flatMap(r=>r.curve),top=Math.max(501,...curves),low=Math.min(499,...curves),y=v=>10+(top-v)/(top-low)*h;
 let path='';
 for(let i=0;i<5;i++){
  const v=top-(top-low)*i/4;
  path+=`<path d="M0 ${y(v)}H${w}" stroke="#2d3c43" stroke-dasharray="3 4"/><text x="${W-1}" text-anchor="end" y="${y(v)+4}">${Math.round(v)} €</text>`
 }
 path+=`<path d="M0 ${y(500)}H${w}" stroke="#65747e" stroke-dasharray="6 5"/>`;
 for(const r of results){
   const d=r.curve.map((v,i)=>(i?'L':'M')+(w*i/(r.curve.length-1)).toFixed(1)+' '+y(v).toFixed(1)).join('');
   path+=`<path d="${d}" stroke="${r.color}" stroke-width="2" stroke-linejoin="round" fill="none"/><circle cx="${w}" cy="${y(r.total)}" r="3" fill="${r.color}"/>`
 }
 const steps=W<530?3:6;
 for(let j=0;j<=steps;j++)path+=`<text x="${w*j/steps}" text-anchor="${j===0?'start':j===steps?'end':'middle'}" y="${h+36}">${date(results[0].start+Math.round(days*24*j/steps)*H,{day:'numeric',month:'short'})}</text>`;
 return `<svg class="multi" viewBox="0 0 ${W} ${h+42}" role="img" aria-label="Verloop van drie historische tests in euro">${path}</svg>`
}
function renderComparison(){
 const rs=remote?.state.sessions;
 const title=`<div class="pagehead"><h1>Strategieën</h1>${status()}</div>`;
 const cards=models.map((m,i)=>{
  const s=rs?.[i],p=s?.pos,t=s?.pending,fresh=newer()&&!problem&&t?.end===remote?.end;
  const v=s?(p?value(s,remote.obs.q[p.sym].b):s.cash):NaN;
  const label=!s?'Laden…':!newer()?'Verouderd':s.halt&&!p?'Gestopt':t?(t.side==='buy'?'Koop ':'Verkoop ')+t.sym:s.veto?'Veto':p?p.sym+' open':'Afwachten';
  return `<article class="panel bot"><div class="between"><h3>${dot(m)}</h3><span class="pill ${t?'good':''}">${label}</span></div>
   <div class="botvalue">${money(v)} <span>${change((v-500)/500)}</span></div>
   <div class="between small"><span>${s?.count??0} gesloten</span><span>${s?.win??0} met winst</span><span>${money(s?.fees)} kosten</span></div>
   <div class="between botactions"><button class="text" data-rule="${i}">Regels en status</button>${t?`<button class="secondary" data-review="${i}" ${!fresh?'disabled':''}>Beoordeel ${esc(t.id)}</button>`:''}</div></article>`
 }).join('');
 let chart='';
 if(series){
  const results=compare(series,24*days);
  chart=`<article class="panel below"><div class="between"><h2>Historische vergelijking</h2><div class="segments">${[7,14,30].map(n=>`<button class="${n===days?'active':''}" data-days="${n}">${n}d</button>`).join('')}</div></div>
   <p class="small">${date(results[0].start)} – ${date(results[0].end)} · €500 per berekening</p>
   ${lines(results)}
   ${datatable(['Strategie','Eindwaarde','Netto','Diepste daling','Winst / gesloten','Kosten','Status'],results.map(b=>[dot(b),money(b.total),change(b.total/500-1),pct(-b.draw,false),b.win+' / '+b.count,money(b.fees),b.halt?'Grens bereikt':b.pos?.sym||'Geen positie']))}
   <p class="small">Elke regel gebruikt dezelfde afgesloten uren. De berekening neemt de volgende openingsprijs met 0,05% halve spread en 0,25% kosten per kant. Ze veronderstelt voldoende volume en directe uitvoering. Deze berekening verandert de proeven hierboven niet.</p></article>`
 }
 const events=remote?.state.recent?.slice(-9).reverse()||[];
 $('compareView').innerHTML=title+`<div class="trialJump"><a href="#proef30">30-dagenproef <span>€500 fictief · 20 munten</span></a><a href="#account">Mijn Bitvavo <span>Alleen lezen</span></a><a href="#stocks">Stocks <span>10 aandelen</span></a><a href="#shorts">Shorttest <span>BTC &amp; ETH</span></a><a href="#nieuw" data-discovery>B2 &amp; B3 <span>Solana-onderzoek</span></a></div>
 <p class="small">Drie afzonderlijke proeven met elk €500 fictief. De bedragen zijn vergelijkbaar, je telt ze niet bij elkaar op. Je beoordeelt fictieve tickets hier in MZS. Er gaan geen orders naar Bitvavo.</p>
 <div class="bots">${cards}</div>
 <div class="between strip"><span>BTC/EUR &nbsp; <b>${money(quotes?.q.BTC.p)}</b></span><span>ETH/EUR &nbsp; <b>${money(quotes?.q.ETH.p)}</b></span><a class="text" href="#nieuw">Nieuwe munten bekijken</a></div>${chart}
 <article class="panel below"><div class="between"><h2>Centraal logboek</h2><button class="secondary" data-download="1">Exporteren</button></div>
 ${events.length?events.map(e=>`<div class="ev"><span class="small">${date(e.time)}</span><b>${dot(models.find(m=>m.id===e.model))}</b><span>${esc(e.title)} ${esc(e.id||'')} · ${esc(e.note)}</span></div>`).join(''):'<p>Nog geen opgeslagen controles.</p>'}
 <p class="small">De server bewaart controles en besluiten. De oorspronkelijke lokale proef blijft apart onder Simulator en Logboek. Gemiste uren worden niet achteraf verhandeld.</p></article>`
}
const intervalLabel=h=>Number(h)===168?'7 dagen':h+' uur';
function scoreboard(o){
 const all=o?.follow||{};
 const rows=[1,24,168].map(h=>{
  const r=all[h],label=intervalLabel(h);
  return [r?`<button class="text" data-horizon="${h}">${label} ↗</button>`:label,...(r?[r.n,r.up,r.down,r.flat,r.missing,r.x2,r.x10,r.x100]:Array(8).fill('–'))]
 });
 return `<article class="panel below"><h2>Wat gebeurde er na de eerste meting?</h2>
 <p class="small">Dezelfde Solana-pools worden na ongeveer 1 uur, 24 uur en 7 dagen opnieuw bekeken. Tik op een periode voor de laatste groep.</p>
 ${o?.partial?.length?'<p class="amber">Onvolledige meting · '+esc(o.partial.join(', '))+'</p>':''}
 ${datatable(['Na','Gevolgd','Gestegen','Gedaald','Gelijk','Onbekend','≥2×','≥10×','≥100×'],rows)}
 <p class="small">Totalen per meetperiode sinds de start. Eén pool kan in meerdere steekproeven voorkomen. De drempels overlappen. Een streepje betekent dat er nog geen vervolgmeting is. Bij onvoldoende gegevens, ontbrekende liquiditeit of geen bevestigde verkoop in het laatste uur telt de pool als onbekend. Volledig gemiste uurcontroles tellen niet mee. Koersverhoudingen in USD, zonder kosten of bewijs dat je voor €500 kunt verkopen.</p></article>`
}
function groupDetail(h){
 const r=remote?.obs?.follow?.[h];if(!r)return;
 open('Na '+intervalLabel(h),`<p>Van ${date(r.from)} tot ${date(r.at)} · USD</p>`+datatable(['Pool','Prijsfactor','Liquiditeit'],r.latest.map(p=>[`<b>${esc(p.name)}</b><br><small>${esc(p.id.slice(0,7))}…</small>`,p.ratio?rate(p.ratio)+'×':esc(p.why),usd(p.liquidity)]))+`<p class="small">Bij gelijke namen onderscheiden we pools aan de hand van het volledige pool- en tokenadres. Onder de naam staan de eerste tekens van het pooladres.</p>`)
}
function scanner(){
 const o=remote?.obs,coins=o?.coins||[],dex=o?.pools||[];
 const title=`<div class="pagehead"><h1>Nieuwe munten</h1>${status()}</div><p>Alleen onderzoek. De scanner volgt nieuwe markten zonder iets te kopen of je proefsaldo te wijzigen.</p>
 <div class="togglebar" style="max-width:100%;flex-wrap:wrap"><button data-ds="bv" class="${ds==='bv'?'active':''}">Bitvavo</button><button data-ds="sol" class="${ds==='sol'?'active':''}">Solana</button><button data-ds="study" class="${ds==='study'?'active':''}">B2 &amp; B3</button></div>`;
 if(ds==='study'){
  $('scoutView').innerHTML=title+discoveryView(remote,cohort,exitWindow);
  return;
 }
 const stale=ds==='bv'?o?.coinAt:o?.poolAt;
 let html=`<article class="panel below"><div class="between"><h2>${ds==='bv'?'Recente EUR-markten':'Nieuw gemelde handelspools'}</h2><span class="small ${stale&&hour(stale)===hour(Date.now())?'':'amber'}">${stale?'Momentopname '+date(stale):'Geen momentopname'}</span></div>`;
 if(ds==='bv'){
  html+=`<p class="small">Eerste handelsdag in de bekeken dagkoersen van Bitvavo, in UTC. De munt kan elders al langer bestaan. De kolom ‘Sinds meting’ vergelijkt met de eerste koers die onze scanner vastlegde.</p>`;
  html+=coins.length?datatable(['Markt','Eerste dag','Prijs','24 uur','Volume 24u','Spread','Sinds meting','Orderboek'],coins.map(c=>[`<b>${esc(c.sym)}</b>`,c.day?new Date(c.day).toISOString().slice(0,10):c.first?'Gezien '+date(c.first):'Onbekend',c.q?'€ '+rate(c.q.p):'–',c.q?change(c.q.p/c.q.o-1):'–',c.volume!=null?money(c.volume):'–',pct(c.q?.spread,false),c.change?round(c.change)+'×':'–',`<button class="secondary" data-book="${esc(c.sym)}" ${!c.q||c.category!=='A'?'disabled':''}>Test €500</button>`])):'<p>Nog geen markten beschikbaar.</p>';
  html+=`<p class="small">De eerste vijf munten komen van <a class="text" href="https://bitvavo.com/nl/markets/recently-added" target="_blank" rel="noopener noreferrer">Bitvavo</a> op 20 december 2026. Elk uur vergelijken we de EUR-markten met de vorige meting. Je ziet maximaal 15 markten, inclusief nieuw waargenomen paren uit de afgelopen 30 dagen. De orderboektest haalt apart actuele prijzen op.</p>`;
 }else{
  html+=`<p class="small">Steekproef van maximaal 20 recente Solana-pools per uur via GeckoTerminal. De datum hoort bij de pool. We kunnen niet bevestigen dat de munt zelf nieuw of verkoopbaar is. Gegevens en bedragen zijn in USD.</p>`;
  html+=dex.length?datatable(['Pool','Aangemaakt','Liquiditeit','Volume 1u','Koop / verkoop 1u','Verschillende verkopers','Blokkade'],dex.map((p,i)=>[`<button data-pool="${i}" class="text">${esc(p.name)}</button>`,clock(p.ts),usd(p.liq),usd(p.volume),(p.buys??'–')+' / '+(p.sells??'–'),p.sellers??'–',`<span class="amber">${esc(p.why)}</span>`])):'<p>Geen recente pools met bruikbare gegevens ontvangen.</p>';
  html+='<p class="small">Tik op de naam voor het tokenadres en de pool. Namen kunnen gekopieerd zijn. Liquiditeit onder $10.000, onvoldoende verkopers en ontbrekende gegevens zijn signalen voor extra controle. Ook daarboven blijven deze munten geblokkeerd.</p>'
 }
 $('scoutView').innerHTML=title+html+`</article>${ds==='sol'?scoreboard(o):''}<article class="panel below"><h2>Wat betekent 100×?</h2><p>Van €500 naar €50.000 is een stijging van 9.900% vóór kosten. Eén transactie op die koers bewijst niet dat je de hele positie voor dat bedrag kunt verkopen. Bij gebrek aan kopers kun je met onverkoopbare munten blijven zitten.</p><p class="small">Dit is een rekenvoorbeeld. De scanner voorspelt geen rendement. Een munt kan ook zijn volledige waarde verliezen.</p></article>`
}
function render(){if(current==='vergelijk')renderComparison();if(current==='nieuw')scanner()}
export function cloudView(view,rows,f){current=view;series=rows;quotes=f;render()}
async function refresh(force=false){
 if(inflight||!['vergelijk','nieuw'].includes(current))return;
 if(!force&&Date.now()-lastCheck<12000)return;
 inflight=true;lastCheck=Date.now();render();
 try{
   remote=await api('desk');
   problem=''
 }catch(e){problem=e.message}
 finally{inflight=false;render()}
}
export function showCloud(view){current=view;refresh(true)}
function rules(i){
 const m=models[i],s=remote?.state.sessions[i],stats=remote?.obs.signals[i];
 open(m.title,`<p>${m.rule}</p><p>De strategie beoordeelt BTC/EUR en ETH/EUR na elk afgesloten uur, met BTC als eerste bij gelijktijdige signalen. Per proef geldt maximaal één positie zonder hefboom. Elk koop- of verkoopvoorstel vraagt bevestiging.</p>
 <p>Ook bij −2% of +4% ten opzichte van de instap volgt een verkoopticket op het uurslot. Bij een geschatte nettoportefeuille van €475 of lager stopt de proef met kopen. Een verkoop kan lager uitvallen.</p>
 <p>De proef reserveert tweemaal 0,25% kosten op het instapbedrag. Bij aankoop telt de laatprijs, bij verkoop de biedprijs. De controle blokkeert bij onvolledige gegevens, te weinig volume of een spread boven 0,20%.</p>
 ${stats?datatable(['Markt','Uurslot','Instapregel'],['BTC','ETH'].map(k=>[k,money(stats[k].close),stats[k].up?'Voldaan':'Niet voldaan'])):''}
 ${s?`<p>Beschikbaar ${money(s.cash)} · ${s.pos?s.pos.sym+' gekocht op '+money(s.pos.price):'Geen positie'}</p>`:''}
 <p class="small">Een afgewezen ticket wijzigt je saldo niet. Een ticket vervalt op het volgende hele uur. Bij een onderbreking geeft de app geen goedkeuring achteraf.</p>`)
}
async function showBook(sym){
 open('Orderboek · '+sym,'<p>Actueel orderboek ophalen…</p>');
 if(!/^[A-Z0-9]{1,18}$/.test(sym))throw Error('Ongeldige markt.');
 const [book,all]=await Promise.all([market(sym+'-EUR/book?depth=100'),market('markets')]);
 const found=all.find(m=>m.market===sym+'-EUR'&&m.status==='trading'&&m.feeCategory==='A');
 if(!found)throw Error('Geen actieve markt met dit kostentarief.');
 const d={book,dec:found.quantityDecimals};
 if(!drawer.open||$('drawerTitle').textContent!=='Orderboek · '+sym)return;
 const r=depth(d.book,sym,d.dec,Date.now());
 const body=r.why?`<div class="notice stop">${esc(r.why)} binnen de opgehaalde niveaus. Geen betrouwbare uitkomst voor €500.</div>`:`<div class="botvalue">${money(r.net)} <span>${change((r.net-500)/500)}</span></div><p>Bij directe verkoop blijft er naar schatting ${money(r.net)} over van €500.</p>
 <dl>${[['Gemiddelde koopprijs','€ '+rate(r.avgBuy)],['Gemiddelde verkoopprijs','€ '+rate(r.avgSell)],['Handelskosten',money(r.fees)],['Prijsverschil en orderdiepte',money(r.loss-r.fees)],['Totaal verschil',money(r.loss)]].map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
 open('Orderboek · '+sym,body+`<p class="small">Momentopname ${clock(r.t)}. Fictieve koop met €500 inclusief 0,25% kosten, gevolgd door directe verkoop van dezelfde hoeveelheid tegen de beschikbare biedprijzen met 0,25% kosten. Maximaal 100 niveaus per zijde. Geen garantie op uitvoering.</p><button class="secondary" data-book="${sym}">Opnieuw berekenen</button>`)
}
async function inspect(i){
 const s=remote.state.sessions[i],p=s.pending;
 if(!p||!newer())throw Error('Dit ticket is verlopen.');
 const task={index:i,rev:remote.rev,ticket:p.id};
 open('Ticket '+p.id,'<p>Actuele prijzen controleren…</p>');
 const ev=await api('review',{...task});
 if(!drawer.open||$('drawerTitle').textContent!=='Ticket '+task.ticket)return;
 const buy=p.side==='buy',e=buy?entry(s.cash,ev.price):s.pos;
 review={...task,price:ev.price,shownAt:ev.at};
 open('Ticket '+p.id,`<h3>${models[i].title} · ${esc(ev.side)} ${esc(ev.market)}</h3><p>${esc(ev.rule)}. Alleen fictief.</p>
  <p>${clock(ev.at)} · ${money(ev.price)} per munt · ${rate(e.qty)} stuks. Kosten ${money(ev.fee)}.</p>
  <h2>${buy?'Af te boeken':'Te ontvangen'} ${money(buy?e.cost:liquidation(e,ev.price))}</h2>
  <p class="small">Je bevestigt uitsluitend dit fictieve ticket. De controle weigert een afwijking boven 0,10% of een getoonde prijs ouder dan 35 seconden.</p>
  <div class="actions"><button class="primary" data-decide="yes">Akkoord · ${p.id}</button><button class="secondary" data-decide="no">Afwijzen</button></div>`)
}
async function download(){
 const rows=await api('archive');
 const url=URL.createObjectURL(new Blob([JSON.stringify({proeven:'BTC/EUR en ETH/EUR · Fictief',rows},null,2)],{type:'application/json'}));
 const a=document.createElement('a');a.download='Trader-centraal.json';a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)
}
document.addEventListener('click',e=>{if(e.target.closest('[data-discovery]'))ds='study'},true);
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b||b.disabled)return;
 const d=b.dataset;
 try{
  if(d.days){days=+d.days;render()}
  if(d.ds){ds=d.ds;render()}
  if(d.cohort){cohort=d.cohort;render()}
  if(d.exitwindow){exitWindow=d.exitwindow;render()}
  if(d.explainStudy)studyDialog(remote,'rules',open);
  if(d.study)studyDialog(remote,d.study,open);
  if(d.hide)drawer.close();
  if(d.sync)await refresh(true);
  if(d.rule)rules(+d.rule);
  if(d.book)await showBook(d.book);
  if(d.horizon)groupDetail(d.horizon);
  if(d.pool){
    const p=remote.obs.pools[+d.pool];
    open('Pool · '+esc(p.name),`<p>${esc(p.dex)} · ${date(p.ts)} · USD ${rate(p.usd)}</p><h3>Tokenadres</h3><p class="addr">${esc(p.mint)}</p><h3>Pooladres</h3><p class="addr">${esc(p.id)}</p><div class="notice stop">${esc(p.why)}. Uitsluitend volgen. Contractrechten, eigendomsconcentratie en verkoopbaarheid zijn niet geverifieerd.</div>`)
  }
  if(d.review)await inspect(+d.review);
  if(d.decide&&review){
   const task=review;review=null;
   if(Date.now()-task.shownAt>35000)throw Error('Koers verlopen. Bekijk het ticket opnieuw.');
   open('Besluit controleren','<p>Laatste risicocontrole…</p>');
   remote=await api('decision',{...task,approve:d.decide==='yes'});
   const ev=remote.state.recent.at(-1);
   open(esc(ev.title),`<p>${esc(ev.note)}</p>`);render()
  }
  if(d.download){b.disabled=true;try{await download()}finally{b.disabled=false}}
 }catch(e){open('Controle geblokkeerd','<p>'+esc(e.message)+'</p><p>Controleer de actuele stand in het centrale logboek.</p>');refresh(true)}
});
drawer.addEventListener('close',()=>review=null);
setInterval(()=>{if(review&&Date.now()-review.shownAt>35000){review=null;open('Prijs verlopen','<p>Open het ticket opnieuw voor een actuele prijs.</p>')}},1000);
setInterval(()=>{if(!document.hidden)refresh()},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();else if(review)drawer.close()});
window.addEventListener('resize',render);
