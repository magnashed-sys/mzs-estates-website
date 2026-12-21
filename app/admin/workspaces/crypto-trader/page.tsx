import {notFound} from 'next/navigation';
import {requireEstateAdmin} from '../../../../lib/security/estate-properties';
import {canOpenTrader} from './access';
export const dynamic='force-dynamic';
export default async function TraderWorkspace(){
 const {db,user}=await requireEstateAdmin();
 if(!await canOpenTrader(db,user.id)) notFound();
 return <iframe title="Crypto Trader" src="/admin/workspaces/crypto-trader/view/index.html"
   referrerPolicy="no-referrer" style={{width:'100%',height:'85dvh',minHeight:560,border:0,display:'block',background:'#090f12'}}/>;
}
