// 22.13: what 小約's chat log says, for the MCP chat_summary tool. Pure; questions are re-masked.
import type { ChatTurn } from '@/types/domain';
import { chatStats, UPGRADE_MISS_RATE } from '@/lib/chat/stats';
import { maskPii } from '@/lib/chat/security';

const DAY = 24 * 60 * 60 * 1000;

export function chatSummary(turns: readonly ChatTurn[], days: number, now = new Date()) {
  const recent = turns.filter((t) => now.getTime() - Date.parse(t.createdAt) <= days * DAY);
  const stats = chatStats(recent);
  const missed = new Map<string, number>();
  for (const t of recent) {
    if (t.intent !== 'unknown' && t.intent !== 'handoff') continue;
    const q = maskPii(t.question);
    missed.set(q, (missed.get(q) ?? 0) + 1);
  }
  return {
    days,
    ...stats,
    missRate: Number(stats.missRate.toFixed(3)),
    upgradeThreshold: UPGRADE_MISS_RATE,
    shouldProposeModelTier: stats.missRate > UPGRADE_MISS_RATE,
    topMissedQuestions: [...missed].map(([question, count]) => ({ question, count })).sort((a, b) => b.count - a.count).slice(0, 10),
    openFollowupTurns: recent.filter((t) => t.needsFollowup && !t.followedUpAt).map((t) => ({ at: t.createdAt, question: maskPii(t.question), intent: t.intent })),
  };
}
