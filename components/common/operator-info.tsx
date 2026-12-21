import Link from 'next/link';
import { OPERATOR, SITE, orPending, telHref } from '@/lib/content/site';

/**
 * US-11.2: who runs the shop and how to reach them. Values the venue has not given us yet read
 * 「待確認」; the phone becomes a tap-to-call link once it is filled in.
 */
export function OperatorInfo({ className = '' }: { className?: string }) {
  const tel = telHref(OPERATOR.phone);
  return (
    <dl data-testid="operator-info" className={`grid grid-cols-[5.5em_minmax(0,1fr)] gap-x-2 gap-y-1 [&_dd]:[overflow-wrap:anywhere] ${className}`}>
      <dt className="opacity-75">公司名稱</dt>
      <dd>{orPending(OPERATOR.company)}</dd>
      <dt className="opacity-75">統一編號</dt>
      <dd>{orPending(OPERATOR.taxId)}</dd>
      <dt className="opacity-75">客服電話</dt>
      <dd>
        {tel ? (
          <a href={tel} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">
            {OPERATOR.phone}
          </a>
        ) : (
          orPending(OPERATOR.phone)
        )}
      </dd>
      <dt className="opacity-75">服務時間</dt>
      <dd>{OPERATOR.serviceHours}</dd>
      <dt className="opacity-75">門市地址</dt>
      <dd>{OPERATOR.address}</dd>
      <dt className="opacity-75">LINE 客服</dt>
      <dd>
        <Link href={SITE.lineUrl} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">
          {SITE.lineId}
        </Link>
      </dd>
    </dl>
  );
}
