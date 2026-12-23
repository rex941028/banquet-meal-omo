import type { Metadata, Viewport } from 'next';
import './globals.css';
import { TourRunner } from '@/components/features/tour/tour-runner';

export const metadata: Metadata = {
  title: { default: '喜宴好味｜喜宴招牌菜冷凍調理包', template: '%s｜喜宴好味' },
  description: '婚宴會館的招牌菜做成冷凍調理包，線上訂購、轉帳付款，到會館門市自取。',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#A4462B' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant-TW">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Huninn&family=Noto+Sans+TC:wght@400;500;700&display=swap" rel="stylesheet" />
      </head>
      <body className="min-h-dvh antialiased">
        {children}
        {/* 補充 US-14.2: the back-office tour can lead across shop, store and admin pages. */}
        <TourRunner />
      </body>
    </html>
  );
}
