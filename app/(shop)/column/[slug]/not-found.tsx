import Link from 'next/link';
import { buttonClass } from '@/components/ui/button';

export default function ColumnNotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center justify-center gap-4 py-16 text-center">
      <h1 className="font-serif text-2xl font-bold">找不到這篇文章</h1>
      <p className="text-muted">文章可能已經下架，或網址打錯了。</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link href="/column" className={buttonClass('primary')}>
          回到專欄列表
        </Link>
        <Link href="/" className={buttonClass('secondary')}>
          回到首頁
        </Link>
      </div>
    </div>
  );
}
