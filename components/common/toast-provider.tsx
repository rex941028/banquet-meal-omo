'use client';
import Link from 'next/link';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

export interface ToastPayload {
  message: string;
  tone?: 'success' | 'danger';
  href?: string;
  actionLabel?: string;
}

interface ToastContextValue {
  showToast: (payload: ToastPayload) => void;
}

const ToastContext = createContext<ToastContextValue>({ showToast: () => {} });

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<(ToastPayload & { id: number }) | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((payload: ToastPayload) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setToast({ ...payload, id: Date.now() });
    timerRef.current = setTimeout(() => {
      setToast(null);
    }, 3600);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className="no-print pointer-events-none fixed right-4 bottom-20 left-4 z-50 flex justify-center md:bottom-6 md:left-auto md:justify-end"
        >
          <div
            className={cn(
              'pointer-events-auto flex max-w-md items-center gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg',
              toast.tone === 'danger'
                ? 'border-primary-line bg-primary-soft text-primary-hover'
                : 'border-foreground/15 bg-foreground text-white',
            )}
          >
            <span className="font-medium">{toast.message}</span>
            {toast.href && toast.actionLabel ? (
              <Link
                href={toast.href}
                onClick={() => setToast(null)}
                className={cn(
                  'shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold underline-offset-2 hover:underline',
                  toast.tone === 'danger' ? 'bg-card text-primary-hover' : 'bg-primary text-white',
                )}
              >
                {toast.actionLabel}
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
    </ToastContext.Provider>
  );
}
