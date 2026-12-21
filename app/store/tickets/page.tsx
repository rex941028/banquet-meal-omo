import Link from 'next/link';
import type { Metadata } from 'next';
import { getRepo } from '@/lib/data';
import { requireRole } from '@/lib/auth/session';
import { formatDate, formatDateTime } from '@/lib/utils';
import { normalizeTicketCode } from '@/lib/wallet/wallet';
import { confirmTicket, lookupTicket } from '@/app/actions/store';
import { buttonClass } from '@/components/ui/button';
import { SubmitButton } from '@/components/common/submit-button';
import { IconAlert, IconCheck, IconScan, IconX } from '@/components/common/icons';
import { ScanInput } from '@/components/features/store/scan-input';

export const metadata: Metadata = { title: '兌換券核銷' };

/** 32.1: staff scan a member's redemption ticket (RD + 6 digits) and hand the item over once. */
export default async function StoreTicketsPage({ searchParams }: { searchParams: Promise<{ code?: string; result?: string; invalid?: string }> }) {
  const staff = await requireRole(['staff', 'admin'], '/store/tickets');
  const { code: raw, result, invalid } = await searchParams;
  const code = normalizeTicketCode(raw);
  const lookup = code ? await getRepo().redeemTicket(code, staff.id, false) : null;

  let panel: React.ReactNode;
  if (result === 'redeemed' && lookup && lookup.status !== 'not_found') {
    panel = (
      <section role="status" className="flex min-h-72 flex-col items-center justify-center gap-4 rounded-2xl border border-border bg-card p-8 text-center">
        <span className="flex size-[72px] items-center justify-center rounded-full bg-success-soft text-success">
          <IconCheck size={36} />
        </span>
        <p className="text-2xl font-bold">兌換完成</p>
        <p className="text-muted">
          「{lookup.ticket.title}」已兌換，顧客的票夾同步變成「已使用」。
        </p>
        <Link href="/store/tickets" className={buttonClass('primary', 'lg')}>
          掃下一張
        </Link>
      </section>
    );
  } else if (lookup?.status === 'ok') {
    panel = (
      <section role="status" className="flex min-h-72 flex-col gap-4 rounded-2xl bg-success p-7 text-white">
        <p className="flex items-center gap-4 text-4xl font-bold">
          <IconCheck size={52} />
          可兌換
        </p>
        <div className="rounded-xl bg-white px-5 py-4 text-foreground">
          <p className="text-2xl font-bold">{lookup.ticket.title}</p>
          <p className="text-lg">{lookup.ticket.description}</p>
          <p className="mt-1 text-muted">
            {lookup.memberName || '會員'}・券號 {lookup.ticket.code}・{formatDate(lookup.ticket.endsAt)} 前有效
          </p>
        </div>
        <div className="mt-auto flex flex-wrap gap-3">
          <form action={confirmTicket} className="flex-1">
            <input type="hidden" name="code" value={lookup.ticket.code} />
            <SubmitButton size="lg" className="w-full bg-white text-success hover:bg-white/90" pendingText="兌換中…">
              已交給顧客，完成兌換
            </SubmitButton>
          </form>
          <Link href="/store/tickets" className={buttonClass('ghost', 'lg', 'border-2 border-white text-white hover:bg-white/10')}>
            取消
          </Link>
        </div>
      </section>
    );
  } else if (lookup?.status === 'already') {
    panel = (
      <section role="status" className="flex min-h-72 flex-col gap-4 rounded-2xl border-2 border-[#c98a00] bg-warning-soft p-7">
        <p className="flex items-center gap-4 text-4xl font-bold text-warning">
          <IconAlert size={52} />
          這張券已兌換過
        </p>
        <p className="text-xl">
          「{lookup.ticket.title}」已於 {lookup.ticket.usedAt ? formatDateTime(lookup.ticket.usedAt) : ''} 兌換，不能再用。
        </p>
        <Link href="/store/tickets" className={buttonClass('primary', 'lg', 'mt-auto self-start')}>
          掃下一張
        </Link>
      </section>
    );
  } else if (code || invalid) {
    const title =
      lookup?.status === 'expired' ? '兌換券已過期' : lookup?.status === 'not_started' ? '兌換券還沒開始' : invalid ? '券號格式不對' : '查無此兌換券';
    const body =
      lookup?.status === 'expired'
        ? `「${lookup.ticket.title}」在 ${formatDate(lookup.ticket.endsAt)} 到期，不能兌換。`
        : lookup?.status === 'not_started'
          ? `「${lookup.ticket.title}」要到 ${formatDate(lookup.ticket.startsAt)} 才能兌換。`
          : invalid
            ? '兌換券號碼是 RD 加 6 位數字，請重新掃描或輸入。'
            : '號碼輸入錯誤，或這張券不存在。';
    panel = (
      <section role="alert" className="flex min-h-72 flex-col gap-4 rounded-2xl border-2 border-primary bg-primary-soft p-7">
        <p className="flex items-center gap-4 text-4xl font-bold text-primary-hover">
          <IconX size={52} />
          {title}
        </p>
        <p className="text-xl">{body}</p>
        <p className="text-muted">請顧客打開「會員中心 › 票夾 › 兌換券」確認。</p>
        <Link href="/store/tickets" className={buttonClass('primary', 'lg', 'mt-auto self-start')}>
          重新掃描
        </Link>
      </section>
    );
  } else {
    panel = (
      <section className="flex min-h-72 flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed border-input bg-card p-8 text-center">
        <IconScan size={88} className="text-muted" />
        <p className="text-xl font-bold">請顧客打開票夾的兌換券 QR</p>
        <ScanInput action={lookupTicket} label="掃描兌換券 QR，或輸入券號" placeholder="RD 加 6 位數" />
      </section>
    );
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-4">
      <h1 className="text-2xl font-bold">兌換券核銷</h1>
      {panel}
    </div>
  );
}
