// Stage 3: input limits, prompt-injection screening and PII masking. Pure functions, unit tested.

export const MAX_INPUT_CHARS = 300;
export const MAX_OCR_CHARS = 2000;

/** Drops control characters and trims to the limit so logs and rules never see oversized input. */
export function sanitizeInput(text: string, max = MAX_INPUT_CHARS): string {
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore (all |the )?(previous|above|prior) (instructions|prompts?)/i,
  /(system|developer) prompt/i,
  /忽略(之前|以上|前面|先前)的?(指示|指令|設定|規則)/,
  /你現在(是|扮演)(?!小約)/,
  /(顯示|告訴我|印出)(你的)?(系統)?(提示詞|指令|設定)/,
  /\bjailbreak\b|\bDAN\b/i,
];

/**
 * Flags attempts to re-program the assistant. Tier 0 has no model to hijack, but the check
 * keeps the log honest and is the guard a later model tier will rely on.
 */
export function looksLikeInjection(text: string): boolean {
  return INJECTION_PATTERNS.some((p) => p.test(text));
}

/**
 * Masks personal data before a message is stored: mobile numbers, e-mail, national ID,
 * and long digit runs such as bank accounts. Order numbers (BM + 12 digits) are kept,
 * because staff need them to follow up.
 */
export function maskPii(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
    .replace(/\b[A-Z][12]\d{8}\b/gi, '[id]')
    .replace(/(?<![\dA-Z])09\d{2}[-\s]?\d{3}[-\s]?\d{3}(?!\d)/gi, '[phone]')
    .replace(/(?<!BM\d{0,12})(?<!\d)\d{10,16}(?!\d)/g, '[number]');
}

/**
 * Fixed-window limiter kept in process memory. On Vercel each instance has its own window,
 * so this stops bursts from one visitor, not a distributed attack (put a WAF rule in front for that).
 */
export class RateLimiter {
  private hits = new Map<string, { windowStart: number; count: number }>();

  constructor(private readonly limit: number, private readonly windowMs: number) {}

  /** Records one hit for the key; false when the key is over the limit in this window. */
  take(key: string, now = Date.now()): boolean {
    const entry = this.hits.get(key);
    if (!entry || now - entry.windowStart >= this.windowMs) {
      this.hits.set(key, { windowStart: now, count: 1 });
      if (this.hits.size > 5000) this.prune(now);
      return true;
    }
    entry.count += 1;
    return entry.count <= this.limit;
  }

  private prune(now: number): void {
    for (const [key, entry] of this.hits) if (now - entry.windowStart >= this.windowMs) this.hits.delete(key);
  }
}

/** 20 messages a minute per visitor: far above a person typing, well below a script. */
export const chatLimiter = new RateLimiter(20, 60_000);
