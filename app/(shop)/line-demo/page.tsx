import Link from 'next/link';
import type { Metadata } from 'next';
import { SITE } from '@/lib/content/site';
import { buttonClass } from '@/components/ui/button';

export const metadata: Metadata = { title: 'LINE 官方帳號（示意）', robots: { index: false } };

/**
 * Where every 「LINE 官方帳號」 link on the site goes for now. 喜宴好味 has no LINE official account
 * of its own yet, so this screen shows what the hand-off will look like instead of sending people
 * to another brand's account. Nothing here leaves the site.
 */
export default function LineDemoPage() {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-5">
      <p role="note" className="rounded-2xl border border-primary-line bg-primary-soft px-4 py-3 text-[15px] leading-6 text-primary-hover">
        這是示意畫面。喜宴好味的 LINE 官方帳號還沒開通，這裡不會連到任何真的 LINE 帳號。
      </p>
      <section aria-labelledby="line-demo-title" className="overflow-hidden rounded-3xl border border-border bg-card shadow-[0_1px_0_var(--border)]">
        <header className="flex items-center gap-3 bg-[#06c755] px-4 py-3 text-white">
          <span aria-hidden className="flex size-10 items-center justify-center rounded-full bg-white font-serif text-lg font-bold text-[#06c755]">喜</span>
          <div>
            <h1 id="line-demo-title" className="text-lg font-bold text-white">喜宴好味</h1>
            <p className="text-[13px] opacity-90">{SITE.lineId}</p>
          </div>
        </header>
        <div className="flex flex-col gap-3 bg-[#8cabd9]/25 px-4 py-5 text-[15px] leading-6">
          <p className="max-w-[85%] self-start rounded-2xl rounded-tl-sm bg-white px-3.5 py-2.5">您好，這裡是喜宴好味門市。請告訴我們訂單編號和想詢問的事，門市同仁會在營業時間內回覆。</p>
          <p className="max-w-[85%] self-end rounded-2xl rounded-tr-sm bg-[#a8e27c] px-3.5 py-2.5">我想詢問大量訂購（示意對話）</p>
          <p className="max-w-[85%] self-start rounded-2xl rounded-tl-sm bg-white px-3.5 py-2.5">收到，請留下需要的份數與取貨日期，我們確認門市庫存後回覆您。</p>
        </div>
      </section>
      <div className="flex flex-col gap-2 text-[15px] leading-6 text-muted">
        <p>正式上線後，按「LINE 官方帳號」會加入喜宴好味的好友，由真人客服回覆；現在請先使用網站右下角的小約，或查看常見問題。</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href="/faq" className={buttonClass('primary')}>看常見問題</Link>
        <Link href="/" className={buttonClass('ghost')}>回首頁</Link>
      </div>
    </div>
  );
}
