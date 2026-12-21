import 'server-only';
import type { SendOutcome } from './delivery';
import { NOT_LINKED } from './delivery';

/**
 * Send one LINE push message (Messaging API). Without LINE_CHANNEL_ACCESS_TOKEN
 * the send is skipped, not failed, so a site without a LINE official account
 * keeps working and nothing piles up for retry.
 */
export async function sendLinePush(lineUserId: string | null, text: string): Promise<SendOutcome> {
  if (!lineUserId) return { status: 'skipped', error: NOT_LINKED };
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token) return { status: 'skipped', error: '尚未設定 LINE 官方帳號（LINE_CHANNEL_ACCESS_TOKEN）' };
  try {
    const res = await fetch('https://api.line.me/v2/bot/message/push', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ to: lineUserId, messages: [{ type: 'text', text }] }),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return { status: 'sent' };
    const body = (await res.text()).slice(0, 200);
    return { status: 'failed', error: `LINE 回應 ${res.status}${body ? `：${body}` : ''}` };
  } catch (e) {
    return { status: 'failed', error: `無法連線到 LINE：${e instanceof Error ? e.message : String(e)}`.slice(0, 200) };
  }
}
