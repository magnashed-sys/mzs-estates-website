// The private host supplies the same Dutch formatters as the other Trader tabs.
export function createDiscoveryView({date,money,pct,hour}){

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const number=n=>Number.isFinite(n)?n.toLocaleString('nl-NL',{maximumFractionDigits:2}):'–';
const usd=n=>Number.isFinite(n)?'$ '+number(n):'–';
const price=n=>Number.isFinite(n)?n.toLocaleString('nl-NL',{maximumSignificantDigits:6}):'–';
const signed=n=>'<span class="'+(n>0?'pos':n<0?'neg':'')+'">'+pct(n)+'</span>';
const ratio=(a,b)=>a>0&&b>0?b/a-1:null;
const stamp=t=>Number.isFinite(t)?date(t):'–';
const metric=(label,value)=>`<div class="stat"><span class="small">${label}</span><strong>${value}</strong></div>`;
const table=(head,rows)=>`<div class="scroll"><table><thead><tr>${head.map(h=>'<th>'+h+'</th>').join('')}</tr></thead><tbody>${rows.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`;
const name=(r,key,i)=>`<button class="text" data-study="${key}:${i}">${esc(r.name)} ↗</button><br><small>${esc(r.id.slice(0,7))}…</small>`;
const tones={confirmed:'pos',unknown:'amber',rejected:'small',screened:'small'};
const label={direct:'Direct',24:'24 uur',168:'7 dagen'};
const styles=`<style>
.slab .metrics,.slab .amounts{display:grid;gap:16px;grid-template-columns:repeat(4,minmax(0,1fr));margin:18px 0}
.slab .amounts{grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.slab .amounts>div{border:1px solid var(--line);padding:12px;border-radius:12px;background:var(--base);overflow-wrap:anywhere}
.slab .amounts b,.slab .amounts small{display:block}.slab .amounts b{font-size:1.1rem;margin:6px 0}
.slab .stat{padding:0 0 0 14px;border-left:2px solid #2d514c}
.slab .stat:nth-child(3){border-color:var(--mint)}
.slab .between{flex-wrap:wrap}.slab .segments{flex-wrap:wrap}
.slab p{margin-top:9px}
.slab .spaced{margin:20px 0 5px}.slab .line{height:1px;background:var(--line);margin-top:18px}
.slab .muted{padding:12px 0;color:var(--gray)}
@media(max-width:640px){.slab .metrics{grid-template-columns:repeat(2,minmax(0,1fr))}
.slab .amounts{grid-template-columns:1fr}.slab .amounts>div{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.slab .amounts b{margin:0}.slab .amounts small:last-child{width:100%}}
</style>`;

function explanation(){
 return `<p class="small">B2 vereist bij de start en na één uur minstens $1.000 liquiditeit, $100 uurvolume en 3 verschillende verkopers. De koers moet stijgen en minstens 80% van de oorspronkelijke liquiditeit moet overblijven.</p>
 <p class="small">B3 rekent per koop en verkoop met 1% en €0,05 vaste kosten. De inleg is inclusief kosten. De omrekening gebruikt USDC als benadering van USD, tegen de laatprijs bij aankoop en de biedprijs bij verkoop op Bitvavo.</p>
 <p class="small">Het model schat de prijsimpact per stap op basis van een gelijk verdeelde pool met een constant product. Werkelijke reserves, kosten en tokenbeperkingen kunnen afwijken. Een waarschuwing verschijnt onder meer bij meer dan 5% prijsimpact of een bedrag boven 10% van het uurvolume. Zonder bruikbare gegevens blijft de uitkomst onbekend.</p>`;
}

function actions(key,items,selected){
 return '<div class="segments">'+items.map(([value,title])=>`<button class="${value===selected?'active':''}" aria-pressed="${value===selected}" data-${key}="${value}">${title}</button>`).join('')+'</div>';
}

function groups(d){
 return {
  last:[...d.last.rows].sort((a,b)=>['confirmed','unknown','rejected'].indexOf(a.status)-['confirmed','unknown','rejected'].indexOf(b.status)),
  preview:d.preview.filter(x=>x.status==='screened'),confirmed:d.recent,
  24:d.exits[24].recent,168:d.exits[168].recent
 };
}

function overview(d,g,cohort){
 const t=d.totals;
 const buttons=actions('cohort',[['last','Laatste uur'],['confirmed','Bevestigd'],['preview','Nieuwe selectie']],cohort);
 const rows=g[cohort],preview=cohort==='preview';
 const description=preview?'Eerste selectie op volume, liquiditeit en verkopers. Voor deze groep volgt de groeicontrole bij de volgende uurmeting.':
   cohort==='confirmed'?'Maximaal 24 bevestigingen, de meest recente bovenaan.':
   d.last.missing?'Geen bruikbare uurvergelijking voor deze groep.':stamp(d.last.from)+' tot '+stamp(d.last.at)+' · Bron GeckoTerminal';
 const list=rows.length?table(preview?['Pool','Liquiditeit','Uurvolume','Verkopers','Status']:['Pool','Uitkomst','Koers','Liquiditeit','Uurvolume','Verkopers','Start'],
  rows.map((r,i)=>{
   const a=r.first,b=r.entry,title=name(r,cohort,i);
   if(preview)return [title,usd(a.liq),usd(a.volume),number(a.sellers),'In afwachting'];
   return [title,`<span class="${tones[r.status]||'small'}">${esc(r.reason)}</span>`,
     signed(ratio(a.usd,b?.usd)),signed(ratio(a.liq,b?.liq)),usd(b?.volume),number(b?.sellers),stamp(a.at)];
  })):'<p class="muted">Geen pools in deze selectie.</p>';
 return `<article class="panel below">
 <div class="between"><h2>B2 · Bevestigde groei</h2><span class="pill">Solana · fictief</span></div>
 <p class="small">Sinds ${stamp(d.since)} · Per uur vergelijken we dezelfde pool met de eerste meting.</p>
 <div class="metrics">${metric('Onderzocht',number(t.seen))}${metric('Eerste selectie',number(t.screened))}${metric('Bevestigd',number(t.confirmed))}${metric('Onbekend',number(t.unknown))}</div>
 <p class="small">‘Onbekend’ telt mee in het totaal. Eén pool kan in meerdere groepen voorkomen. We konden ${number(t.missed)} uurvergelijkingen niet uitvoeren.</p>
 <div class="between spaced">${buttons}<button class="text" data-explain-study="1">Hoe werkt de selectie?</button></div>
 <p class="small">${description}</p><div style="max-height:360px;overflow:auto">${list}</div></article>`;
}

function outcomes(d,g,h){
 const buttons=actions('exitwindow',[['direct','Direct'],['24','24 uur'],['168','7 dagen']],h);
 let body='';
 if(h==='direct'){
   const key=g.confirmed.length?'confirmed':'preview';
   const list=g[key];
   body='<p class="small">'+(key==='confirmed'?'Directe koop en verkoop bij bevestigde groei.':'Voorlopige kostentest met de nieuwe selectie. De groei van deze pools is nog niet bevestigd.')+' Elk bedrag is een apart scenario. De tabel toont wat er na verkoop overblijft.</p>';
   body+=list.length?table(['Pool','Van €10','Van €25','Van €50','Gemeten'],list.map((r,i)=>[
     name(r,key,i),...r.direct.map(s=>money(s.net)+(s.flag?' <span class="amber">!</span>':'')),stamp((r.entry||r.first).at)])):
    '<p class="muted">Nog geen geschikte pool voor een kostentest.</p>';
 }else{
   const summary=d.exits[h],list=g[h],waiting=d.waiting?.filter(w=>String(w.h)===h).length;
   body=`<p class="small">Fictieve aankoop bij bevestiging na één uur. Verkoop ${label[h]} na de eerste waarneming. Bij ${number(summary.unknown)} van de ${number(summary.due)} controles ontbreekt een bruikbare verkoopprijs.</p>
   ${waiting?`<p class="amber">Voor ${waiting} poolmetingen ontbreken nog gegevens. We wachten tot het einde van dit uur.</p>`:""}
   <div class="amounts">${summary.sizes.map(s=>`<div><span>Inleg €${s.budget}</span><b>${s.priced?signed(s.pnl/(s.priced*s.budget)):'–'}</b><small>Gemiddeld netto</small><small>${s.priced} berekend · ${s.wins} winst · ${s.flags} met waarschuwing</small></div>`).join('')}</div>
   <p class="small">Alleen berekenbare uitkomsten tellen mee in het gemiddelde. Onverkoopbare pools kunnen daardoor buiten beeld blijven.</p>`;
   body+=list.length?table(['Pool','€10 netto','€25 netto','€50 netto','Meetmoment'],list.map((r,i)=>[
     name(r,h,i),...r.rows.map(s=>signed(s.ret)+(s.flag?' <span class="amber">!</span>':'')),stamp(r.exit?.at??r.target)])):
    '<p class="muted">Nog geen bevestigde pool met een verstreken meettermijn.</p>';
 }
 return `<article class="panel below"><div class="between"><h2>B3 · Verkoopbaarheid</h2>${buttons}</div>
 ${body}<div class="line"></div><p class="small">Tik op een pool voor kosten en prijsimpact. <span class="amber">!</span> betekent een waarschuwing of ontbrekend gegeven. Het model rekent met 1% en €0,05 per kant. Verkoop is niet gegarandeerd.</p></article>`;
}

function baseline(remote){
 const history=Object.values(remote?.state?.poolSamples||{}).flatMap(s=>s.list);
 if(!history.length)return '';
 const passing=history.filter(x=>x.volume>=100&&x.sellers>=3&&x.sells>=x.sellers&&x.usd>0);
 const rows=[1000,2000,5000].map(min=>{
  const count=passing.filter(x=>x.liq>=min).length;
  return [usd(min),number(count),pct(count/history.length,false)];
 });
 return `<h3 class="spaced">Startmetingen van de afgelopen 7 dagen</h3><p class="small">Van ${number(history.length)} poolmetingen voldoen de volgende aantallen aan de volume- en verkoperseisen. Elke hogere grens is een deel van de vorige groep. Deze selectie bevestigt nog geen groei.</p>
 ${table(['Min. liquiditeit','Eerste selectie','Aandeel'],rows)}`;
}

function discoveryView(remote,cohort,h){
 const o=remote?.obs,d=o?.discovery;
 if(!d||d.version!==1){
   return styles+`<div class="slab"><article class="panel below"><div class="between"><h2>B2 · Bevestigde groei</h2><span class="pill">Solana · fictief</span></div>
   <p>${o?.discoveryError?esc(o.discoveryError):'De eerste uurvergelijking voor B2 volgt bij de volgende centrale meting.'}</p>
   ${baseline(remote)}</article>
   <article class="panel below"><h2>B3 · Verkoopbaarheid</h2><p>Afzonderlijke simulaties voor €10, €25 en €50. De resultaten verschijnen zodra er geschikte meetgegevens zijn.</p>${explanation()}</article></div>`;
 }
 const g=groups(d);
 return styles+'<div class="slab">'+
  (o.discoveryError||hour(d.at)!==hour(Date.now())?`<div class="notice wait">${esc(o.discoveryError)} Laatste B2/B3-meting van ${stamp(d.at)}.</div>`:'')+
  (!d.fx?'<p class="amber">Geen bruikbare USDC/EUR-koers voor dit uur. Nieuwe eurobedragen blijven onbekend.</p>':'')+
  overview(d,g,cohort)+outcomes(d,g,h)+'</div>';
}

function studyDialog(remote,key,open){
 if(key==='rules'){open('Onderzoeksregels',explanation()+baseline(remote));return}
 const [group,index]=key.split(':');
 const r=groups(remote.obs.discovery)[group]?.[Number(index)];
 if(!r)return;
 const tests=r.direct||r.rows;
 const intro=r.rows?'Verkoop na '+label[group]+' vanaf de eerste waarneming':r.reason;
 const points=[['Eerste meting',r.first],['Na 1 uur',r.entry],['Verkoop',r.exit]].filter(([,x])=>x);
 let html=`<p>${esc(intro)}</p>`+table(['Meetpunt',...points.map(([t])=>t)],
  [['Tijd',x=>stamp(x.at)],['Prijs in USD',x=>price(x.usd)],['Liquiditeit',x=>usd(x.liq)],['Volume 1 uur',x=>usd(x.volume)],
   ['Verkopers',x=>number(x.sellers)],['Verkopen',x=>number(x.sells)],['USDC/EUR bied',x=>price(x.fx?.bid)],['USDC/EUR laat',x=>price(x.fx?.ask)]]
  .map(([t,fmt])=>[t,...points.map(([,x])=>fmt(x))]));
 if(tests){
   const metrics=[['Netto ontvangen',x=>money(x.net)],['Resultaat',x=>money(x.pnl)],['Rendement',x=>signed(x.ret)],
    ['Kosten',x=>money(x.fees)],['Prijsimpact',x=>money(x.impact)],['Impact koop',x=>pct(x.buyImpact,false)],['Impact verkoop',x=>pct(x.sellImpact,false)]];
   html+='<h3>'+(r.rows?'Fictieve uitkomsten':'Directe kostentest')+'</h3>'+
    table(['Inleg',...tests.map(x=>'€'+x.budget)],metrics.map(([t,fmt])=>[t,...tests.map(fmt)]))+
    tests.filter(x=>x.flag).map(x=>`<p class="amber">€${x.budget} · ${esc(x.flag)}</p>`).join('')+
    '<p class="small">Kosten en prijsimpact zijn per stap in euro gewaardeerd. Wisselkoersverschillen zitten in het nettoresultaat. Een streepje betekent onbekend.</p>';
 }
 html+=`<h3>Pooladres</h3><p class="addr">${esc(r.id)}</p><h3>Tokenadres</h3><p class="addr">${esc(r.mint)}</p><p class="small">Alleen onderzoek. Tokenrechten en verkoopbaarheid zijn niet geverifieerd.</p>`;
 open('Solana · '+r.name,html);
}

return {discoveryView,studyDialog};
}
