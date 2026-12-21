import {blank,account,risk,propose,hour,H,FLOOR,entry} from './engine.js';
export const key='romy.trader.v1';
export function create(){return {...blank(),running:false,started:false,seq:0,run:1,events:[],pending:null,done:0,seen:0,veto:'',error:'',revision:0}}
export function read(){
 const raw=localStorage.getItem(key);if(!raw)return create();
 const s=JSON.parse(raw);
 if(!s||!(s.cash>=0)||!Number.isFinite(s.cash)||!Array.isArray(s.events)||!Number.isInteger(s.revision)||!Number.isInteger(s.seq))throw Error('Ongeldige opslag');
 return s
}
export function event(s,title,note,detail={}){
 s.events.push({time:Date.now(),run:s.run,title,note,...detail})
}
export async function write(change){
 if(!navigator.locks)throw Error('Deze browser ondersteunt geen veilige gelijktijdige opslag.');
 return navigator.locks.request(key,()=>{
   const s=read(),rev=s.events.length;
   change(s);
   if(rev!==s.events.length){s.revision++;localStorage.setItem(key,JSON.stringify(s))}
   return s
 })
}
const id=s=>(s.prefix||'CT')+'-'+String(s.run).padStart(2,'0')+'-'+String(++s.seq).padStart(4,'0');
export const side=o=>o.side==='buy'?'Koop':'Verkoop';
export function evidence(s,f,o){
 const x=f.stats[o.sym],q=f.q[o.sym],buy=o.side==='buy',price=buy?q.a:q.b;
 return {market:o.sym+'/EUR',side:side(o),source:'Bitvavo',bid:q.b,ask:q.a,price,at:q.t,closeTime:x.end,close:x.close,sma8:x.fast,sma24:x.slow,fee:buy?entry(s.cash,price).fee:s.pos.qty*price*.0025,rule:o.reason}
}
function end(s,title,note,type){
 if(s.pending){event(s,title,note,{id:s.pending.id,decision:type});s.pending=null}
}
export function blocked(s,msg){
 if(!s.running||s.halt&&!s.pos)return;
 end(s,'Ticket vervallen',msg,'veto');
 if(s.error!==msg){s.error=msg;event(s,'Risicocontrole blokkeert de proef',msg,{decision:'veto'})}
}
export function process(s,f,now){
 if(!s.running||s.halt&&!s.pos)return;
 if(!f||hour(now)!==f.end||now-f.at>35000)return blocked(s,'Geen verse marktgegevens');
 if(s.error){event(s,'Koersen hersteld','Controle hervat met nieuwe gegevens.');s.error=''}
 if(s.pending&&s.pending.end!==f.end)end(s,'Ticket verlopen','Er is een nieuw uur afgesloten.','expired');
 if(s.seen&&s.seen+H<f.end)event(s,'Onderbreking','Gemiste uren zijn niet achteraf verhandeld.');
 if(s.done===f.end)return;
 const o=propose(s,f.stats);
 if(o?.stop&&!s.halt){s.halt=true;event(s,'Proefgrens bereikt','Nieuwe aankopen zijn geblokkeerd. Beoordeel de verkoop per ticket.')}
 if(s.pending&&(!o||s.pending.sym!==o.sym||s.pending.side!==o.side))end(s,'Signaal gewijzigd','Oud ticket ingetrokken.','expired');
 if(!o){
  if(s.seen!==f.end||s.veto){
    const reason=s.halt?'Proefgrens bereikt':s.pos?'Geen uitstapsignaal':s.prefix?'Geen instapsignaal':'Geen nieuwe opwaartse kruising';
    event(s,'Afwachten',reason+'.',{closeTime:f.end,signals:f.stats,decision:'wait'});
    s.seen=f.end;s.veto=''
  }
  return
 }
 const veto=risk(s,f,o,now);
 if(veto){
   const code=f.end+o.sym+veto;
   if(s.veto!==code||s.pending){
    const tid=s.pending?.id||id(s);
    event(s,'Veto · '+side(o)+' '+o.sym,veto,{...evidence(s,f,o),id:tid,decision:'veto'});
    s.veto=code;s.pending=null;s.seen=f.end
   }
   return
 }
 if(!s.pending){
   s.pending={...o,end:f.end,id:id(s)};s.veto='';s.seen=f.end;
   event(s,'Voorstel · '+side(o)+' '+o.sym,o.reason+'. Risicocontrole akkoord.',{...evidence(s,f,o),id:s.pending.id,decision:'pending'})
 }
}
export function decide(s,f,tid,displayPrice,yes,now,displayTime){
 const o=s.pending;
 if(!o||o.id!==tid)throw Error('Dit ticket is niet meer actief.');
 if(!yes){s.done=o.end;end(s,'Afgewezen',side(o)+' '+o.sym+' niet uitgevoerd.','declined');return}
 const veto=risk(s,f,o,now);
 if(veto||o.end!==f?.end){end(s,'Veto',veto||'Ticket verlopen.','veto');return}
 if(!Number.isFinite(displayTime)||now-displayTime>35000||displayTime>now+5000){end(s,'Veto','De getoonde koers is verlopen.','veto');return}
 const ev=evidence(s,f,o);
 if(!(displayPrice>0)||Math.abs(ev.price/displayPrice-1)>.001){
   end(s,'Veto','Koers bewoog meer dan 0,10% tijdens goedkeuring. Beoordeel een nieuw ticket.','veto');return
 }
 const fill=account(s,o,ev.price,now);
 s.done=f.end;s.pending=null;
 event(s,side(o)+' '+o.sym+' gesimuleerd',o.reason+'. Handmatig akkoord. Risicocontrole herhaald.',{...ev,...fill,id:tid,decision:'approved',cash:s.cash});
 if(s.cash<=FLOOR&&!s.pos)s.halt=true;
 if(s.halt&&!s.pos)s.running=false
}
export function toggle(s,f,now){
 if(s.running){
   end(s,'Ticket vervallen','De proef is gepauzeerd.','expired');
   s.running=false;event(s,'Proef gepauzeerd','De positie, het saldo en het logboek blijven bewaard.');return
 }
 if(!f||hour(now)!==f.end||now-f.at>35000||s.halt&&!s.pos)throw Error('Starten is nu geblokkeerd.');
 event(s,s.started?'Proef hervat':'Proef gestart','Trend 8 / 24 · €500 startbudget · alleen fictief.');
 s.running=true;s.started=true;process(s,f,now)
}
export function reset(s){
 end(s,'Ticket vervallen','Nieuwe proef gestart.','expired');
 event(s,'Proef afgesloten',s.pos?'Open positie verwijderd zonder verkoop.':'Einde proef.',{cash:s.cash,position:s.pos});
 const {run,events,revision}=s;Object.assign(s,create(),{run:run+1,events,revision});
 event(s,'Nieuwe proef klaar','Beginstand €500. De proef is nog niet gestart.')
}
