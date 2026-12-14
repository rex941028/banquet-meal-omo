'use client';
import Link from 'next/link';
import { useState } from 'react';
import type { Voucher, VoucherKind } from '@/types/domain';
import { sortWalletVouchers } from '@/lib/vouchers/rules';
import { cn, DEFAULT_VENUE_NAME, formatDateTime } from '@/lib/utils';
import { QrCode } from '@/components/common/qr-code';
import { Badge } from '@/components/ui/badge';
import { buttonClass } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

const TABS: { kind: VoucherKind; label: string }[] = [
  { kind: 'pickup', label: '取貨憑證' },
  { kind: 'redemption', label: '兌換券' },
  { kind: 'coupon', label: '優惠券' },
];

const STATUS_BADGE: Record<Voucher['status'], { label: string; tone: 'success' | 'neutral' | 'warning' | 'danger' }> = {
  active: { label: '可使用', tone: 'success' },
  used: { label: '已使用', tone: 'neutral' },
  expired: { label: '已過期', tone: 'warning' },
  void: { label: '已作廢', tone: 'danger' },
  issue_failed: { label: '發券異常（請洽門市補發）', tone: 'danger' },
};

export function WalletTabs({ vouchers }: { vouchers: readonly Voucher[] }) {
  const [activeTab, setActiveTab] = useState<VoucherKind>('pickup');
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const firstActive = sortWalletVouchers(vouchers.filter((v) => v.kind === 'pickup')).find((v) => v.status === 'active');
    return firstActive?.id ?? null;
  });

  const sorted = sortWalletVouchers(vouchers.filter((v) => v.kind === activeTab));
  const counts = Object.fromEntries(
    TABS.map((t) => [t.kind, vouchers.filter((v) => v.kind === t.kind && v.status === 'active').length]),
  ) as Record<VoucherKind, number>;

  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" aria-label="票夾分類" className="grid grid-cols-3 gap-2 rounded-xl border border-border bg-subtle/60 p-1">
        {TABS.map((tab) => {
          const isSelected = activeTab === tab.kind;
          return (
            <button
              key={tab.kind}
              role="tab"
              type="button"
              aria-selected={isSelected}
              onClick={() => {
                setActiveTab(tab.kind);
                const first = sortWalletVouchers(vouchers.filter((v) => v.kind === tab.kind))[0];
                setSelectedId(first?.id ?? null);
              }}
              className={cn(
                'min-h-10 rounded-lg px-2 text-sm font-bold transition-colors',
                isSelected ? 'bg-card text-primary-hover shadow-xs' : 'text-muted hover:text-foreground',
              )}
            >
              {tab.label}
              {counts[tab.kind] > 0 ? <span className="ml-1 text-xs">({counts[tab.kind]})</span> : null}
            </button>
          );
        })}
      </div>

      {sorted.length === 0 ? (
        <Card className="items-center gap-2 py-10 text-center">
          <p className="font-bold text-foreground">目前沒有{TABS.find((t) => t.kind === activeTab)?.label}</p>
          <p className="text-sm text-muted">選擇「會館門市自取」並由門市確認轉帳入帳後，取貨憑證會自動發放至此。</p>
          <Link href="/products" className={buttonClass('secondary', 'sm', 'mt-2')}>
            逛逛喜宴招牌菜
          </Link>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {sorted.map((v) => {
            const isExpired = v.status === 'active' && new Date(v.validUntil).getTime() < Date.now();
            const effectiveStatus = isExpired ? 'expired' : v.status;
            const badge = STATUS_BADGE[effectiveStatus];
            const expanded = selectedId === v.id || (selectedId === null && effectiveStatus === 'active');

            return (
              <li key={v.id}>
                <Card className="gap-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-foreground">{v.title}</p>
                      <p className="text-xs text-muted">
                        適用門市：{v.locationName ?? DEFAULT_VENUE_NAME}・時段：{v.slotLabel}
                      </p>
                    </div>
                    <Badge tone={badge.tone}>{badge.label}</Badge>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                    <span>憑證碼：<strong className="font-mono text-foreground">{v.code}</strong></span>
                    <span>有效期限：{formatDateTime(v.validUntil)}</span>
                  </div>

                  {v.usedAt ? (
                    <p className="text-xs text-muted">
                      核銷時間：{formatDateTime(v.usedAt)}{v.boundLotNo ? `・批號：${v.boundLotNo}` : ''}
                    </p>
                  ) : null}

                  {effectiveStatus === 'active' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setSelectedId(expanded ? '' : v.id)}
                        className={buttonClass('secondary', 'sm', 'self-start')}
                      >
                        {expanded ? '收合取貨 QR' : '出示取貨 QR'}
                      </button>

                      {expanded ? (
                        <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-subtle/40 p-4 text-center">
                          <QrCode value={v.code} label={`取貨 QR code，憑證碼 ${v.code}`} />
                          <p className="text-sm">
                            憑證碼 <strong className="tracking-[0.15em]">{v.code}</strong>
                          </p>
                          {v.rules ? <p className="text-xs text-muted">{v.rules}</p> : null}
                        </div>
                      ) : null}
                    </>
                  ) : null}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
