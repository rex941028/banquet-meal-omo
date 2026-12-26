import { requireRole } from '@/lib/auth/session';
import { issueTicket } from '@/app/actions/tickets';
import { Notice } from '@/components/ui/notice';
import { SubmitButton } from '@/components/common/submit-button';

const field = 'min-h-11 rounded-xl border border-border bg-card px-3';

/** 32.1: hand out redemption tickets (兌換券); members show them at the counter and staff redeem them at /store/tickets. */
export default async function AdminTicketsPage({ searchParams }: { searchParams: Promise<{ issued?: string; error?: string }> }) {
  await requireRole(['admin'], '/admin/tickets');
  const { issued, error } = await searchParams;
  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">兌換券</h1>
        <p className="text-sm text-muted">發出的兌換券會放進會員的票夾；顧客到門市出示 QR，門市在「兌換券核銷」掃碼，每張只能用一次。兌換券不會扣庫存，請門市自行準備兌換品。</p>
      </div>
      {issued ? <Notice tone="success">已發出 {issued} 張兌換券。</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <form action={issueTicket} className="flex max-w-lg flex-col gap-3 rounded-3xl border border-border bg-card p-4">
        <label className="flex flex-col gap-1 text-sm font-bold">
          名稱
          <input name="title" required maxLength={40} placeholder="例如：喜宴小菜兌換券" className={field} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-bold">
          兌換內容
          <textarea name="description" maxLength={200} rows={2} placeholder="到門市櫃檯兌換當日小菜一份" className="rounded-xl border border-border bg-card px-3 py-2" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-bold">
          有效天數（從今天起）
          <input name="days" type="number" min={1} max={365} defaultValue={30} required className={field} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-bold">
          發給哪位會員（留空就發給所有顧客）
          <input name="phone" inputMode="numeric" pattern="09\d{8}" maxLength={10} placeholder="0912345678" className={field} />
        </label>
        <SubmitButton pendingText="發送中…" className="self-start">
          發出兌換券
        </SubmitButton>
      </form>
    </>
  );
}
