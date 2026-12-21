import 'server-only';
import type {createClient} from '../../../../lib/supabase/server';

// User-scoped client only. RLS independently checks the active profile and owner.
export async function canOpenTrader(db: Awaited<ReturnType<typeof createClient>>, id: string) {
  try {
    const {data,error}=await db.from('mzs_trader_files').select('name')
      .eq('owner_id',id).eq('name','index.html').maybeSingle();
    return !error && data?.name === 'index.html';
  } catch { return false; }
}
