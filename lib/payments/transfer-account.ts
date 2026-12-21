import 'server-only';

export interface TransferAccount {
  bank: string;
  account: string;
  /** False while the venue has not supplied real details; the page then hides the copy buttons. */
  configured: boolean;
}

/** The venue's receiving account, from TRANSFER_BANK and TRANSFER_ACCOUNT (server-only env). */
export function transferAccount(): TransferAccount {
  const bank = process.env.TRANSFER_BANK?.trim();
  const account = process.env.TRANSFER_ACCOUNT?.trim();
  if (bank && account) return { bank, account, configured: true };
  return { bank: '[會館往來銀行]', account: '[會館匯款帳號]', configured: false };
}
