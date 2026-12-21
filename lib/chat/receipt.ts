// Stage 5: reading a bank-transfer screenshot. OCR runs in the shopper's browser; only the
// recognised text reaches the server, and it is matched read-only against the member's orders.
import type { Order } from '@/types/domain';

export interface TransferFields {
  amount: number | null;
  /** Last five digits of the paying account, when the screenshot shows them. */
  accountTail: string | null;
}

/** Normalises OCR noise: full-width digits, O/0 and l/1 confusions next to digits, stray spaces. */
function cleanOcr(text: string): string {
  return text
    .replace(/[\uFF10-\uFF19]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/(?<=\d)[Oo](?=\d)|(?<=\d)[Oo]\b/g, '0')
    .replace(/(?<=\d)[lI](?=\d)/g, '1')
    .replace(/(?<=\d)[ ,，](?=\d{3}\b)/g, '');
}

export function parseTransferText(raw: string): TransferFields {
  const text = cleanOcr(raw);
  const labelled = text.match(/(?:轉帳金額|交易金額|轉出金額|金額|amount)[^\d]{0,8}(\d{2,7})/i)?.[1];
  const currency = text.match(/(?:NT\$|NTD|TWD|\$)\s?(\d{2,7})/i)?.[1] ?? text.match(/(\d{2,7})\s?元/)?.[1];
  const amount = labelled ?? currency ?? null;
  const tail =
    text.match(/(?:末五碼|後五碼|帳號末|轉出帳號|付款帳號)[^\d]{0,10}(?:\d*[*xX＊]+)?(\d{5})(?!\d)/)?.[1] ??
    text.match(/[*xX＊]{3,}\s?(\d{5})(?!\d)/)?.[1] ??
    null;
  return { amount: amount ? Number(amount) : null, accountTail: tail };
}

/** The member's unpaid orders whose total equals the transferred amount. */
export function matchTransfer(fields: TransferFields, orders: readonly Order[]): Order[] {
  if (fields.amount === null) return [];
  return orders.filter((o) => o.status === 'pending_payment' && o.total === fields.amount);
}
