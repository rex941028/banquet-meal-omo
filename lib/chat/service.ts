import 'server-only';
import { getSession } from '@/lib/auth/session';
import { getRepo } from '@/lib/data';
import { answerChat, type ChatInput } from './router';
import { maskPii } from './security';
import type { ChatReply } from './types';

/**
 * Answers one message for the signed-in visitor (or a guest) and logs the turn.
 * Logging failures never block the answer: the shopper still gets a reply.
 */
export async function handleChat(sessionId: string, input: ChatInput): Promise<ChatReply> {
  const started = Date.now();
  const repo = getRepo();
  const member = await getSession();
  const reply = await answerChat(input, {
    member,
    listProducts: () => repo.listProducts(),
    listMemberOrders: (id) => repo.listMemberOrders(id),
    listPointEntries: (id) => repo.listPointEntries(id),
  });
  const question = input.ocrText ? `[轉帳截圖] ${input.ocrText}` : input.text;
  try {
    await repo.logChatTurn({
      sessionId,
      memberId: member?.id ?? null,
      question: maskPii(question),
      answer: maskPii(reply.text),
      intent: reply.intent,
      tier: reply.tier,
      needsFollowup: reply.needsFollowup,
      latencyMs: Date.now() - started,
    });
  } catch (err) {
    console.error('chat log failed', err instanceof Error ? err.message : err);
  }
  return reply;
}
