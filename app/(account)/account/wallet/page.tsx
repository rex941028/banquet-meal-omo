import Link from 'next/link';
import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { WalletTabs } from '@/components/features/account/wallet-tabs';
import { buttonClass } from '@/components/ui/button';

export const metadata: Metadata = { title: '我的票夾' };

export default async function WalletPage() {
  const member = await requireRole(['customer', 'staff', 'admin'], '/account/wallet');
  const vouchers = await getRepo().listMemberVouchers(member.id);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-serif text-2xl font-bold">我的票夾</h1>
          <p className="text-sm text-muted">取貨憑證、兌換券與優惠券集中管理；到店出示對應 QR 即可核銷。</p>
        </div>
        <Link href="/account" className={buttonClass('secondary', 'sm')}>
          回會員中心
        </Link>
      </div>

      <WalletTabs vouchers={vouchers} />
    </div>
  );
}
