import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth/session';
import { isDemo } from '@/lib/env';
import { Card } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { OtpForm } from '@/components/features/account/otp-form';
import { DEMO_MEMBERS } from '@/lib/data/seed';
import { BrandPhoto } from '@/components/common/brand-photo';
import { hasPendingLine, lineLoginAvailable } from '@/lib/auth/line';
import { LINE_FAILURE_TEXT, isLineFailure } from '@/lib/auth/line-text';

export const metadata: Metadata = { title: '登入' };

const ROLE_LABEL = { customer: '會員', staff: '門市人員', admin: '管理者' } as const;

import { safeNext } from '@/lib/auth/line-rules';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; denied?: string; line?: string; line_error?: string }> }) {
  const { next, denied, line_error: lineError } = await searchParams;
  const member = await getSession();
  const target = safeNext(next);
  if (member && !denied) redirect(target);
  // 1.5 (#93) AC-2: LINE said who this is, but no member is bound yet; the phone check binds it.
  const bindingLine = !member && (await hasPendingLine());
  const showLine = lineLoginAvailable() && !bindingLine;

  return (
    <div className="mx-auto grid w-full max-w-md gap-6 md:max-w-4xl md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:items-start">
      <BrandPhoto photo="giftBox" fill className="order-last aspect-[3/1] rounded-3xl md:order-first md:aspect-[4/5]" sizes="(min-width: 768px) 400px, 100vw" />
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-bold">登入或加入會員</h1>
      {denied ? (
        <Notice tone="danger" title="這個頁面需要其他權限">
          {member ? `目前登入的是${ROLE_LABEL[member.role]}帳號，請改用有權限的帳號登入。` : '請先登入。'}
        </Notice>
      ) : null}
      {isLineFailure(lineError) ? (
        <Notice tone="danger" title="沒有登入">
          {LINE_FAILURE_TEXT[lineError]}
        </Notice>
      ) : null}
      {bindingLine ? (
        <Notice tone="success" title="LINE 授權成功，還差一步">
          第一次用 LINE 登入，請驗證手機號碼完成綁定。已經是會員的話會綁到原本的帳號，點數與訂單都沿用，不會多一個帳號。
        </Notice>
      ) : null}
      <Card>
        {showLine ? (
          <>
            {/* A plain link: the route handler sets the state cookie and leaves for LINE. */}
            <a
              href={`/auth/line?next=${encodeURIComponent(target)}`}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#06C755] px-5 text-base font-bold text-white hover:bg-[#05b14c]"
            >
              使用 LINE 登入
            </a>
            <p className="text-center text-sm text-muted">或用手機號碼</p>
          </>
        ) : null}
        <p className="text-sm text-muted">線上與門市消費都累積到同一個點數帳戶。</p>
        <OtpForm next={target} demo={isDemo()} />
        <p className="text-[13px] leading-5 text-muted" data-testid="privacy-notice">
          手機號碼只用來驗證身分、通知取貨與累積點數，不會提供給第三方行銷。詳見
          <Link href="/privacy" className="mx-1 font-bold underline underline-offset-4">
            隱私權政策
          </Link>
          。
        </p>
      </Card>
      {isDemo() ? (
        <Card className="gap-2">
          <h2 className="font-bold">展示帳號</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {DEMO_MEMBERS.map((m) => (
              <li key={m.id} className="flex justify-between">
                <span>
                  {ROLE_LABEL[m.role]}・{m.displayName}
                </span>
                <span className="font-mono">{m.phone.replace(/(\d{4})(\d{3})(\d{3})/, '$1 $2 $3')}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted">驗證碼輸入任意 6 位數。其他手機號碼會建立新的一般會員。</p>
        </Card>
      ) : null}
      </div>
    </div>
  );
}
