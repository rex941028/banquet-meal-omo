// E-invoice choice at checkout (11.10, #43). The database is the source of
// truth (_order_invoice and the invoice_shape check in supabase/migrations);
// this module mirrors it so the form can point at the problem while typing and
// the demo data driver stores the same thing. Change both together.

export type InvoiceType = 'member' | 'mobile' | 'citizen' | 'company' | 'donation';

export interface InvoiceInput {
  type: InvoiceType;
  /** Mobile barcode, citizen certificate number, business ID or donation code, depending on type. */
  value?: string;
}

/** What is stored with the order: only the field that belongs to the chosen type. */
export interface InvoiceInfo {
  type: InvoiceType;
  carrier: string | null;
  taxId: string | null;
  donationCode: string | null;
}

export const INVOICE_TYPE_LABEL: Record<InvoiceType, string> = {
  member: '會員載具',
  mobile: '手機條碼',
  citizen: '自然人憑證',
  company: '公司統編',
  donation: '捐贈發票',
};

export const INVOICE_FIELD: Record<Exclude<InvoiceType, 'member'>, { label: string; placeholder: string; hint: string }> = {
  mobile: { label: '手機條碼', placeholder: '/ABC1234', hint: '「/」加 7 碼英數字' },
  citizen: { label: '自然人憑證條碼', placeholder: 'AB12345678901234', hint: '2 個英文字母加 14 個數字' },
  company: { label: '統一編號', placeholder: '12345675', hint: '8 位數字' },
  donation: { label: '受贈團體代碼', placeholder: '25885', hint: '3 到 7 位數字，可在財政部電子發票平台查詢' },
};

export const MEMBER_INVOICE: InvoiceInfo = { type: 'member', carrier: null, taxId: null, donationCode: null };

const WEIGHTS = [1, 2, 1, 2, 1, 2, 4, 1];

/** Taiwan business ID checksum (rule in force since 2023): weighted digit sum divisible by 5; 7th digit 7 may add 1. */
export function isValidTaxId(id: string): boolean {
  if (!/^\d{8}$/.test(id)) return false;
  const sum = WEIGHTS.reduce((acc, w, i) => {
    const p = Number(id[i]) * w;
    return acc + Math.floor(p / 10) + (p % 10);
  }, 0);
  return sum % 5 === 0 || (id[6] === '7' && (sum + 1) % 5 === 0);
}

export type InvoiceCheck = { ok: true; invoice: InvoiceInfo } | { ok: false; message: string };

export function checkInvoice(input: InvoiceInput): InvoiceCheck {
  const value = (input.value ?? '').trim().toUpperCase();
  switch (input.type) {
    case 'member':
      return { ok: true, invoice: MEMBER_INVOICE };
    case 'mobile':
      return /^\/[0-9A-Z.+-]{7}$/.test(value)
        ? { ok: true, invoice: { ...MEMBER_INVOICE, type: 'mobile', carrier: value } }
        : { ok: false, message: '手機條碼格式是「/」加 7 碼英數字' };
    case 'citizen':
      return /^[A-Z]{2}\d{14}$/.test(value)
        ? { ok: true, invoice: { ...MEMBER_INVOICE, type: 'citizen', carrier: value } }
        : { ok: false, message: '自然人憑證條碼是 2 個英文字母加 14 個數字' };
    case 'company':
      return isValidTaxId(value)
        ? { ok: true, invoice: { ...MEMBER_INVOICE, type: 'company', taxId: value } }
        : { ok: false, message: '統一編號是 8 位數字，請再確認一次' };
    case 'donation':
      return /^\d{3,7}$/.test(value)
        ? { ok: true, invoice: { ...MEMBER_INVOICE, type: 'donation', donationCode: value } }
        : { ok: false, message: '受贈團體代碼是 3 到 7 位數字' };
    default:
      return { ok: false, message: '請選擇發票類型' };
  }
}

export function describeInvoice(invoice: InvoiceInfo): string {
  const label = INVOICE_TYPE_LABEL[invoice.type];
  const value = invoice.carrier ?? invoice.taxId ?? invoice.donationCode;
  return value ? `${label}・${value}` : label;
}
