import 'server-only';

/**
 * 補充 US-13.8: reserved connection points. Each interface is what the rest of the code will
 * call; the default implementation says "not configured" so callers can already be written
 * against it. To connect a provider, implement the interface and return it from the getter
 * when its environment variables (see registry.ts) are present.
 */

export type NotConfigured = { ok: false; reason: 'not_configured' };
const notConfigured: NotConfigured = { ok: false, reason: 'not_configured' };

/** LINE (or SMS) push for pickup and points notifications. */
export interface MessageChannel {
  push(memberId: string, text: string): Promise<{ ok: true } | NotConfigured | { ok: false; reason: 'failed'; message: string }>;
}

/** Incoming transfers from the bank, matched against pending orders by amount and last five digits. */
export interface BankTransfer {
  receivedAt: string;
  amount: number;
  last5: string;
  memo: string;
}
export interface BankStatementSource {
  listTransfers(sinceIso: string): Promise<{ ok: true; transfers: BankTransfer[] } | NotConfigured>;
}

/** Electronic invoice issued after pickup (#43). */
export interface EInvoiceRequest {
  orderId: string;
  amount: number;
  carrier?: string;
  taxId?: string;
}
export interface EInvoiceProvider {
  issue(req: EInvoiceRequest): Promise<{ ok: true; invoiceNo: string } | NotConfigured>;
}

export function messageChannel(): MessageChannel {
  return { push: async () => notConfigured };
}

export function bankStatementSource(): BankStatementSource {
  return { listTransfers: async () => notConfigured };
}

export function eInvoiceProvider(): EInvoiceProvider {
  return { issue: async () => notConfigured };
}
