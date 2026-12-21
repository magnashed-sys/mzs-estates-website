import {requireEstateAdmin} from '../../../../../lib/security/estate-properties';
import {canOpenTrader} from '../access';
export const dynamic='force-dynamic';
export const runtime='nodejs';

// Private per-user data, never shared with the research service or simulation.
// Only these three read operations can be signed. No caller-supplied path.
const paths = Object.freeze({
  balance: '/v2/balance',
  history: '/v2/account/history?maxItems=25',
  fees: '/v2/account/fees?market=BTC-EUR'
});
const enc = new TextEncoder();
const hex = data => Array.from(new Uint8Array(data), b => b.toString(16).padStart(2, '0')).join('');
const bytes = str => Uint8Array.from(str.match(/../g), b => parseInt(b, 16));
const respond = (body, status=200) => Response.json(body, {status, headers:{
  'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff',
  'Cross-Origin-Resource-Policy':'same-origin'
}});
const fail = (status, error) => respond({error},status);
const validPair = p => typeof p?.key==='string' && /^[!-~]{64}$/.test(p.key)
  && typeof p?.secret==='string' && /^[!-~]{16,256}$/.test(p.secret);

async function vault(key, owner, pair, cipher) {
  const operation = pair ? 'encrypt' : 'decrypt';
  const aes = await crypto.subtle.importKey('raw',bytes(key),'AES-GCM',false,[operation]);
  const iv = pair ? crypto.getRandomValues(new Uint8Array(12)) : bytes(cipher.slice(0,24));
  const alg = {name:'AES-GCM',iv,additionalData:enc.encode('bitvavo-link-v1:'+owner),tagLength:128};
  if(pair) return hex(iv)+hex(await crypto.subtle.encrypt(alg,aes,enc.encode(JSON.stringify(pair))));
  const plain = await crypto.subtle.decrypt(alg,aes,bytes(cipher.slice(24)));
  return JSON.parse(new TextDecoder().decode(plain));
}

class UpstreamError extends Error {
  constructor(status){super();this.status=status}
}
async function reader(pair) {
  const signing = await crypto.subtle.importKey('raw',enc.encode(pair.secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return async name => {
    const path = paths[name], time = String(Date.now());
    const signature = hex(await crypto.subtle.sign('HMAC',signing,enc.encode(time+'GET'+path)));
    const response = await fetch('https://api.bitvavo.com'+path,{
      // Never forward signed headers.
      method:'GET', redirect:'manual', cache:'no-store', credentials:'omit',
      signal:AbortSignal.timeout(9000),
      headers:{'Accept':'application/json','Bitvavo-Access-Key':pair.key,
        'Bitvavo-Access-Timestamp':time,'Bitvavo-Access-Signature':signature,
        'Bitvavo-Access-Window':'10000'}
    });
    if(response.status!==200) throw new UpstreamError(response.status);
    return response.json();
  };
}

function check(condition){ if(!condition) throw new Error() }
const amount = x => (typeof x==='number'||(typeof x==='string'&&x.trim()))&&Number.isFinite(Number(x)) ? Number(x) : null;
const symbol = x => typeof x==='string' && /^[A-Z0-9._-]{1,24}$/.test(x) ? x : null;
function balances(rows) {
  check(Array.isArray(rows));
  return rows.map(row=>{
    const ticker=symbol(row.symbol), available=amount(row.available), inOrder=amount(row.inOrder);
    check(ticker && available!==null && inOrder!==null);
    return {symbol:ticker,available,inOrder};
  });
}
function fees(row) {
  const maker=amount(row.maker), taker=amount(row.taker);
  check(maker!==null && taker!==null && Math.abs(maker)<1 && Math.abs(taker)<1);
  return {maker,taker,market:'BTC-EUR'};
}
function history(data) {
  check(Array.isArray(data.items));
  return data.items.map(row=>{
    const timestamp = typeof row.executedAt==='number' ? row.executedAt : Date.parse(row.executedAt);
    check(Number.isSafeInteger(timestamp) && timestamp>0 && timestamp<8640000000000000);
    const type = typeof row.type==='string' && /^[a-z_]{1,48}$/.test(row.type) ? row.type : 'onbekend';
    const sentCurrency=symbol(row.sentCurrency), receivedCurrency=symbol(row.receivedCurrency);
    const sentAmount=amount(row.sentAmount), receivedAmount=amount(row.receivedAmount);
    const priceCurrency=symbol(row.priceCurrency);
    const sell=type==='sell'||type==='convert_sell'||type==='withdrawal';
    const first=sentCurrency && (!receivedCurrency || sell);
    const asset=first ? sentCurrency : receivedCurrency;
    return {timestamp,type,symbol:asset,amount:first?sentAmount:receivedAmount,
      market:asset && priceCurrency && asset!==priceCurrency ? asset+'-'+priceCurrency : null,
      price:amount(row.priceAmount),priceCurrency,fee:amount(row.feesAmount),
      feeCurrency:symbol(row.feesCurrency),sentCurrency,sentAmount,receivedCurrency,receivedAmount};
  }).sort((a,b)=>b.timestamp-a.timestamp).slice(0,25);
}

async function accountRoute(request) {
  const {db,user}=await requireEstateAdmin();
  const owner=user.id;
  if(!await canOpenTrader(db,owner))return fail(404,'Niet beschikbaar.');
  const url=new URL(request.url);
  if(url.search) return fail(400,'Ongeldig verzoek.');
  const vaultKey=process.env.MZS_TRADER_VAULT_KEY;
  const ready=/^[0-9a-f]{64}$/i.test(vaultKey||'');
  const lookup=async()=>{
    const {data,error}=await db.from('mzs_trader_bitvavo').select('cipher').eq('owner_id',owner).maybeSingle();
    check(!error);
    return data;
  };
  try {
    if(request.method==='GET') return respond({ready,connected:!!await lookup()});
    if(request.method!=='POST') return fail(405,'Onbekende actie.');
    if(!['https://mzsgroup.com','https://www.mzsgroup.com'].includes(url.origin) || request.headers.get('origin')!==url.origin ||
       request.headers.get('X-Trader-Operation')!=='account' ||
       request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')
      return fail(403,'Open de koppeling vanuit Trader.');
    if(Number(request.headers.get('content-length'))>2048) return fail(413,'Te grote invoer.');
    let body;
    try {
      const raw=await request.text();
      check(raw.length<=2048);
      body=JSON.parse(raw);
      check(['connect','read','disconnect'].includes(body.action));
    } catch {return fail(400,'Ongeldige invoer.')}
    if(body.action==='disconnect'){
      const {error}=await db.from('mzs_trader_bitvavo').delete().eq('owner_id',owner);
      check(!error);
      return respond({ready,connected:false});
    }
    if(!ready)return fail(503,'Versleutelde opslag is nog niet beschikbaar.');
    const saved=await lookup(), connecting=body.action==='connect';
    let pair;
    if(connecting){
      if(saved)return fail(409,'Er is al een koppeling. Ontkoppel deze eerst.');
      pair={key:body.key,secret:body.secret};
      if(!validPair(pair))return fail(400,'Controleer de API-sleutel en het geheim.');
    }else{
      if(!saved)return fail(409,'Koppel eerst je Bitvavo-account.');
      try {
        pair=await vault(vaultKey,owner,null,saved.cipher);
        check(validPair(pair));
      } catch {return fail(503,'Kan de koppeling niet openen. Ontkoppel en verbind opnieuw.')}
    }
    const get=await reader(pair);
    const balanceFailure=(status,error)=>respond(connecting?{error,saved:false}:{error},status);
    let rows, list;
    try {rows=await get('balance')}
    catch(e){
      if(e instanceof UpstreamError && e.status===429)return balanceFailure(429,'Bitvavo vraagt om een pauze. Probeer het later opnieuw.');
      if(e instanceof UpstreamError && [400,401,403].includes(e.status))
        return balanceFailure(403,'Bitvavo weigerde toegang. Controleer de sleutel, de leesrechten en eventuele IP-beperkingen.');
      if(e instanceof UpstreamError && e.status>=300 && e.status<400)
        return balanceFailure(502,'Het saldoverzoek is gestopt. De app volgt geen doorverwijzingen van Bitvavo.');
      if(e instanceof UpstreamError)
        return balanceFailure(502,'De saldocontrole bij Bitvavo is mislukt (HTTP '+e.status+'). Probeer het later opnieuw.');
      if(e?.name==='TimeoutError'||e?.name==='AbortError')
        return balanceFailure(504,'Bitvavo reageerde niet op tijd. Probeer het later opnieuw.');
      if(e instanceof SyntaxError)return balanceFailure(502,'De app kon het antwoord van Bitvavo niet lezen.');
      return balanceFailure(502,'De server kon geen verbinding maken met Bitvavo. Probeer het later opnieuw.');
    }
    try {list=balances(rows)}
    catch {return balanceFailure(502,'De app kon de ontvangen saldogegevens niet verwerken.')}
    const at=Date.now();
    const [tx,fee]=await Promise.allSettled([get('history').then(history),get('fees').then(fees)]);
    if(connecting){
      const cipher=await vault(vaultKey,owner,pair);
      const {error}=await db.from('mzs_trader_bitvavo').insert({owner_id:owner,cipher});
      if(error && error.code!=='23505')return fail(503,'Opslaan mislukt. Controleer de status.');
      if(error)return fail(409,'De koppeling is intussen gewijzigd. Vernieuw de pagina.');
    }else if((await lookup())?.cipher!==saved.cipher){
      return fail(409,'De koppeling is intussen gewijzigd. Vernieuw de pagina.');
    }
    const partial=[];
    if(tx.status==='rejected')partial.push('Historie');
    if(fee.status==='rejected')partial.push('Tarieven');
    return respond({connected:true,ready,at,balances:list,history:tx.value??[],fees:fee.value??null,partial});
  } catch {return fail(503,'De koppeling kon niet worden verwerkt. Vernieuw de pagina.')}
}

export {accountRoute as GET, accountRoute as POST};
