import Link from 'next/link';
import { buttonClass } from '@/components/ui/button';

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="font-serif text-2xl font-bold">找不到這個頁面</p>
      <p className="text-muted">網址可能打錯了，或商品已下架。</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link href="/products" className={buttonClass('primary')}>
          看菜單
        </Link>
        <Link href="/" className={buttonClass('secondary')}>
          回到首頁
        </Link>
      </div>
    </main>
  );
}
