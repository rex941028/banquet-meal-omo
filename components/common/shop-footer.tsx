import Link from 'next/link';
import { PRICING_RULES } from '@/lib/orders/pricing';
import { DEFAULT_VENUE_NAME, formatTWD } from '@/lib/utils';

const FAQ_ITEMS = [
  {
    q: '冷凍調理包需要提前解凍嗎？怎麼加熱最好吃？',
    a: '湯品與主菜建議前一天放冷藏解凍 8–12 小時再倒入鍋中加熱；米糕類不需解凍直接放入電鍋，外鍋加 1.5–2 杯水蒸透即可呈現辦桌現做口感。',
  },
  {
    q: '冷凍宅配運費怎麼算？滿多少免運？',
    a: `黑貓 −18°C 冷凍宅配單筆運費 ${formatTWD(PRICING_RULES.deliveryFee)}，消費滿 ${formatTWD(PRICING_RULES.freeShippingThreshold)} 即享免運；選擇會館門市自取不限金額一律免運。`,
  },
  {
    q: '線上購物跟會館門市買的點數可以共用嗎？',
    a: `可以！只要綁定同一支手機號碼，線上結帳、喜宴桌卡下單與會館門市 POS 消費皆每滿 ${PRICING_RULES.twdPerPoint} 元累 1 點，1 點折 1 元，單筆最高可折抵 ${PRICING_RULES.pointsCapPercent}%。`,
  },
  {
    q: '掃描喜宴桌卡的優惠怎麼使用？',
    a: '掃描喜宴現場桌卡 QR 進入專屬菜單後，系統會自動記錄當場優惠，結帳時直接折抵 NT$100，並於會員訂單與評價留下專屬喜宴紀錄。',
  },
] as const;

export function ShopFooter() {
  return (
    <footer className="no-print mt-12 border-t border-border bg-card/80">
      <div className="mx-auto grid max-w-5xl grid-cols-1 gap-8 px-5 py-10 md:grid-cols-3">
        <div className="flex flex-col gap-2">
          <Link href="/" className="font-serif text-xl font-bold text-primary">
            喜宴好味
          </Link>
          <p className="text-sm text-muted">
            承襲 {DEFAULT_VENUE_NAME} 總舖師手藝，將喜宴上最受好評的功夫菜急凍鎖鮮，讓每一個平凡晚餐都能重溫宴席熱度。
          </p>
          <div className="mt-1 flex flex-wrap gap-3 text-xs font-bold text-primary-hover">
            <Link href="/products" className="hover:underline">全部招牌菜</Link>
            <Link href="/e/ajie-xiaowen" prefetch={false} className="hover:underline">體驗喜宴桌卡</Link>
            <Link href="/account" className="hover:underline">會員點數中心</Link>
          </div>
        </div>

        <div className="flex flex-col gap-2 text-sm">
          <h2 className="font-bold text-foreground">會館門市與配送資訊</h2>
          <p className="text-muted">門市自取：{DEFAULT_VENUE_NAME} 一樓伴手禮櫃檯</p>
          <p className="text-muted">營業時間：週二至週日 11:00–20:30（週一公休）</p>
          <p className="text-muted">
            冷凍宅配：運費 {formatTWD(PRICING_RULES.deliveryFee)}，滿 {formatTWD(PRICING_RULES.freeShippingThreshold)} 免運
          </p>
          <p className="text-muted">
            OMO 會員點數：滿 {PRICING_RULES.twdPerPoint} 元累 1 點，折抵上限 {PRICING_RULES.pointsCapPercent}%
          </p>
        </div>

        <div className="flex flex-col gap-2 text-sm">
          <h2 className="font-bold text-foreground">常見問題 FAQ</h2>
          <div className="flex flex-col divide-y divide-border rounded-xl border border-border bg-background/60 px-3">
            {FAQ_ITEMS.map((item) => (
              <details key={item.q} className="group py-2">
                <summary className="cursor-pointer list-none font-medium text-foreground marker:hidden">
                  <span className="flex items-center justify-between gap-2">
                    <span>{item.q}</span>
                    <span className="text-xs text-muted transition-transform group-open:rotate-180">▾</span>
                  </span>
                </summary>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </div>
      <div className="border-t border-border/70 px-5 py-4 text-center text-xs text-muted">
        © {new Date().getFullYear()} {DEFAULT_VENUE_NAME}・喜宴好味 OMO 冷凍調理包電商
      </div>
    </footer>
  );
}
