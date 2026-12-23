'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import type { ChatLink, ChatReply } from '@/lib/chat/types';
import { DEFAULT_QUICK_REPLIES, LINE_OA_URL } from '@/lib/chat/types';

interface Bubble {
  id: number;
  from: 'user' | 'bot';
  text: string;
  links?: ChatLink[];
  quickReplies?: string[];
}

const SESSION_KEY = 'bmo_chat_session';
const HISTORY_KEY = 'bmo_chat_history';
const WELCOME: Bubble = {
  id: 0,
  from: 'bot',
  text: '您好，我是小約！可以問我菜色、加熱方式、取貨、付款或訂單的問題。轉完帳也可以傳截圖給我核對。',
  quickReplies: DEFAULT_QUICK_REPLIES,
};

function sessionId(): string {
  let id = localStorage.getItem(SESSION_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

/** Runs OCR in the browser; the image never leaves the device, only the recognised text does. */
async function readScreenshot(file: File): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(['chi_tra', 'eng']);
  try {
    const { data } = await worker.recognize(file);
    return data.text;
  } finally {
    await worker.terminate();
  }
}

/** 22.1 / 22.5: floating 小約 button and chat panel on every storefront page. */
export function ChatWidget() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [bubbles, setBubbles] = useState<Bubble[]>([WELCOME]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<false | 'answer' | 'ocr'>(false);
  const [unknownStreak, setUnknownStreak] = useState(0);
  const listRef = useRef<HTMLOListElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);

  useEffect(() => {
    const saved = sessionStorage.getItem(HISTORY_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as Bubble[];
        setBubbles(parsed);
        nextId.current = Math.max(0, ...parsed.map((b) => b.id)) + 1;
      } catch {
        sessionStorage.removeItem(HISTORY_KEY);
      }
    }
  }, []);

  useEffect(() => {
    sessionStorage.setItem(HISTORY_KEY, JSON.stringify(bubbles.slice(-40)));
    listRef.current?.lastElementChild?.scrollIntoView({ block: 'end' });
  }, [bubbles]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  // The button shrinks to the avatar while the member scrolls down (reading) and at
  // the footer, so it covers as little of the page as possible; scrolling up or
  // going back to the top shows 「問小約」 again.
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const footer = document.querySelector('[data-site-footer]');
    let frame = 0;
    let lastY = window.scrollY;
    let down = false;
    let atFooter = false;
    const update = () => setCompact(atFooter || (down && window.scrollY > 120));
    const check = () => {
      frame = 0;
      const y = window.scrollY;
      if (Math.abs(y - lastY) > 4) {
        down = y > lastY;
        lastY = y;
      }
      update();
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    // An observer, not a one-off measure: the page can still grow after it loads (a streamed list), which moves the footer without a scroll.
    const io = footer
      ? new IntersectionObserver(
          ([entry]) => {
            atFooter = Boolean(entry?.isIntersecting);
            update();
          },
          { rootMargin: '0px 0px -40px 0px' },
        )
      : null;
    if (footer) io?.observe(footer);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      io?.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [pathname]);

  // Checkout pages keep their pay button free; product pages lift the button above the add-to-cart bar.
  if (pathname.startsWith('/checkout') || pathname.startsWith('/cart')) return null;
  const lifted = pathname.startsWith('/products/');

  const push = (b: Omit<Bubble, 'id'>) => setBubbles((prev) => [...prev, { ...b, id: nextId.current++ }]);

  async function send(question: string, ocrText?: string) {
    if (busy) return;
    if (!ocrText && !question.trim()) return;
    push({ from: 'user', text: ocrText ? '（傳送了一張轉帳截圖）' : question });
    setText('');
    setBusy('answer');
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: sessionId(), text: question, ocrText, unknownStreak }),
      });
      const data = (await res.json()) as Partial<ChatReply> & { text?: string };
      if (!res.ok || !data.text) {
        push({ from: 'bot', text: data.text ?? '小約暫時連不上，請稍後再試，或直接用 LINE 找我們。', links: [{ label: 'LINE 官方帳號', href: LINE_OA_URL }] });
        return;
      }
      setUnknownStreak(data.intent === 'unknown' ? unknownStreak + 1 : 0);
      push({ from: 'bot', text: data.text, links: data.links, quickReplies: data.quickReplies });
    } catch {
      push({ from: 'bot', text: '網路好像斷了，請檢查連線後再試一次。' });
    } finally {
      setBusy(false);
    }
  }

  async function onFile(file: File | undefined) {
    if (!file || busy) return;
    setBusy('ocr');
    try {
      const ocr = await readScreenshot(file);
      setBusy(false);
      await send('', ocr || ' ');
    } catch {
      setBusy(false);
      push({ from: 'bot', text: '這張圖片讀不出來，可以換一張清楚的截圖，或直接告訴我轉帳金額。' });
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  return (
    <div className="no-print">
      {open ? (
        <section
          role="dialog"
          aria-label="小約客服"
          className="fixed inset-x-0 bottom-0 z-40 flex h-[min(640px,85dvh)] flex-col rounded-t-3xl border border-border bg-card shadow-xl md:inset-x-auto md:right-6 md:bottom-6 md:w-[380px] md:rounded-3xl"
        >
          <header className="flex items-center gap-3 rounded-t-3xl bg-kraft px-4 py-3">
            <Image src="/brand/cupid-avatar-sm-128.png" alt="" width={40} height={40} className="rounded-full bg-card" />
            <div className="flex-1">
              <p className="font-serif text-lg text-primary">小約</p>
              <p className="text-xs text-muted">喜宴好味客服・回答都來自網站資料</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="關閉客服" className="min-h-11 min-w-11 rounded-full text-2xl text-muted hover:bg-subtle">
              ×
            </button>
          </header>

          <ol ref={listRef} aria-live="polite" className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
            {bubbles.map((b, i) => (
              <li key={b.id} className={cn('flex flex-col gap-2', b.from === 'user' ? 'items-end' : 'items-start')}>
                <p
                  className={cn(
                    'max-w-[85%] whitespace-pre-line rounded-3xl px-4 py-2.5 text-[15px] leading-relaxed',
                    b.from === 'user' ? 'bg-primary text-white' : 'bg-subtle text-foreground',
                  )}
                >
                  {b.text}
                </p>
                {b.links?.length ? (
                  <div className="flex max-w-[85%] flex-wrap gap-2">
                    {b.links.map((l) =>
                      l.href.startsWith('/') ? (
                        <Link key={l.href + l.label} href={l.href} className="rounded-full border border-primary-line px-3 py-1 text-sm text-primary hover:bg-primary-soft">
                          {l.label}
                        </Link>
                      ) : (
                        <a key={l.href + l.label} href={l.href} {...(l.href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="rounded-full border border-primary-line px-3 py-1 text-sm text-primary hover:bg-primary-soft">
                          {l.label}
                        </a>
                      ),
                    )}
                  </div>
                ) : null}
                {i === bubbles.length - 1 && b.quickReplies?.length ? (
                  <div className="flex flex-wrap gap-2">
                    {b.quickReplies.map((q) => (
                      <button key={q} type="button" onClick={() => send(q)} disabled={Boolean(busy)} className="min-h-9 rounded-full bg-card px-3 text-sm text-foreground ring-1 ring-border hover:ring-primary">
                        {q}
                      </button>
                    ))}
                  </div>
                ) : null}
              </li>
            ))}
            {busy ? (
              <li className="text-sm text-muted">{busy === 'ocr' ? '正在讀取截圖，第一次會比較久…' : '小約想一下…'}</li>
            ) : null}
          </ol>

          <form
            className="flex items-center gap-2 border-t border-border px-3 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
            onSubmit={(e) => {
              e.preventDefault();
              void send(text);
            }}
          >
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={Boolean(busy)}
              aria-label="傳轉帳截圖"
              title="傳轉帳截圖（只在您的裝置上辨識文字）"
              className="min-h-11 min-w-11 shrink-0 rounded-full text-xl text-muted hover:bg-subtle"
            >
              📷
            </button>
            <label htmlFor="chat-input" className="sr-only">輸入問題</label>
            <input
              id="chat-input"
              ref={inputRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={300}
              placeholder="例如：佛跳牆怎麼加熱"
              className="min-h-11 min-w-0 flex-1 rounded-full border border-input bg-background px-4 text-[15px] outline-none focus:border-primary"
            />
            <button type="submit" disabled={Boolean(busy) || !text.trim()} className="min-h-11 shrink-0 whitespace-nowrap rounded-full bg-primary px-4 text-sm font-bold text-white disabled:opacity-50">
              送出
            </button>
          </form>
        </section>
      ) : null}

      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="開啟小約客服"
          className={cn(
            'fixed right-4 z-40 flex items-center gap-2 rounded-full bg-card py-1.5 pl-1.5 shadow-lg ring-1 ring-border hover:ring-primary md:right-6 md:bottom-6',
            compact ? 'pr-1.5' : 'pr-4',
            lifted && !compact ? 'bottom-[calc(150px+env(safe-area-inset-bottom))]' : 'bottom-[calc(72px+env(safe-area-inset-bottom))]',
          )}
        >
          <Image src="/brand/cupid-avatar-sm-128.png" alt="" width={44} height={44} className="rounded-full" priority={false} />
          {compact ? null : <span className="font-serif text-primary">問小約</span>}
        </button>
      ) : null}
    </div>
  );
}
