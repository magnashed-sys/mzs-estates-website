import {trend,replay} from './engine.js';
function channel(rows,i=rows.length-1){
 const tr=trend(rows,i),prev=rows.slice(i-20,i);
 const high=Math.max(...prev.map(r=>r[2])),low=Math.min(...prev.slice(-8).map(r=>r[3]));
 return {...tr,high,low,up:tr.close>high,down:tr.close<low,entryText:'Slot boven het hoogste punt van de vorige 20 uur',exitText:'Slot onder het laagste punt van de vorige 8 uur'}
}
function rsi(rows,i){
 let g=0,l=0;
 for(let j=i-13;j<=i;j++){const delta=rows[j][4]-rows[j-1][4];g+=Math.max(0,delta);l+=Math.max(0,-delta)}
 return g+l===0?50:100*g/(g+l)
}
function rebound(rows,i=rows.length-1){
 const tr=trend(rows,i),rs=rsi(rows,i),before=rsi(rows,i-1);
 return {...tr,rs,before,up:before<=30&&rs>30,down:rs>=60,entryText:'RSI herstelt van 30 of lager naar boven 30',exitText:'RSI bereikt 60'}
}
export const models=[
 {id:'TR',title:'Trend 8 / 24',color:'#61e5be',measure:trend,rule:'Instap als het 8-uursgemiddelde boven het 24-uursgemiddelde kruist. Uitstap zodra het weer gelijk of lager is.'},
 {id:'UK',title:'Uitbraak 20 / 8',color:'#a2b6ff',measure:channel,rule:'Instap bij een uurslot boven de hoogste koers van de vorige 20 uur. Uitstap onder de laagste koers van de vorige 8 uur.'},
 {id:'RS',title:'RSI-herstel',color:'#ffce7e',measure:rebound,rule:'Instap als de RSI van 30 of lager naar boven 30 gaat. Uitstap vanaf 60. We gebruiken de som van stijgingen en dalingen over de laatste 14 uur, zonder afvlakking.'}
];
export function compare(series,hours=720){
 return models.map(m=>({...replay(series,hours,m.measure),id:m.id,title:m.title,color:m.color}))
}
