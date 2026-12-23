import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isDemo } from '@/lib/env';
import { Card } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { buttonClass } from '@/components/ui/button';

export const metadata: Metadata = { title: '模擬 LINE 授權' };

/** Demo mode only: stands in for LINE's consent screen, so LINE Login can be tried without channel keys. */
export default async function LineDemoConsent({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  if (!isDemo()) notFound();
  const { state = '' } = await searchParams;
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <h1 className="text-xl font-bold">模擬 LINE 授權</h1>
      <Notice tone="info">展示模式沒有連到 LINE，這頁代替 LINE 的授權畫面。正式環境會開啟 LINE 的登入頁。</Notice>
      <Card className="gap-3">
        <form action="/auth/line/callback" method="get" className="flex flex-col gap-3">
          <input type="hidden" name="state" value={state} />
          <div className="flex flex-col gap-1">
            <Label htmlFor="line-user">LINE 帳號（展示用 ID）</Label>
            <Input id="line-user" name="line_user" defaultValue="U-demo-xiaomei" required maxLength={64} autoComplete="off" />
            <p className="text-xs text-muted">U-demo-xiaomei 已綁定展示會員陳小美；輸入其他 ID 會當成第一次用 LINE 登入。</p>
          </div>
          <button type="submit" className={buttonClass('primary', 'md', 'bg-[#06C755] text-white hover:bg-[#05b14c]')}>
            同意並登入
          </button>
          <button type="submit" name="error" value="access_denied" formNoValidate className={buttonClass('secondary')}>
            取消
          </button>
        </form>
      </Card>
    </div>
  );
}
