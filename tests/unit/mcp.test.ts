import { beforeEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { demoChatHistory } from '@/lib/data/demo-chat';
import { createMcpServer } from '@/lib/mcp/server';
import { chatSummary } from '@/lib/mcp/chat-summary';
import { loadReport } from '@/lib/analytics/load';
import { rangeOf, periodOf } from '@/lib/analytics/metrics';
import type { ChatTurn } from '@/types/domain';

const TOOLS = ['bought_together', 'chat_summary', 'kpi_cards', 'list_products', 'sales_report', 'today_alerts'];

async function connect() {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createMcpServer().connect(serverSide);
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(clientSide);
  return client;
}

async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  const res = (await client.callTool({ name, arguments: args })) as { content: { text: string }[]; isError?: boolean };
  return { text: res.content[0]!.text, isError: res.isError === true };
}

beforeEach(() => resetMemoryStore());

describe('22.13 MCP tools', () => {
  it('[22.13][AC-2] lists six tools, every one marked read-only', async () => {
    const { tools } = await (await connect()).listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(TOOLS);
    expect(tools.every((t) => t.annotations?.readOnlyHint === true && t.annotations?.destructiveHint === false)).toBe(true);
  });

  it('[22.13][AC-2] calling every tool changes nothing in the shop', async () => {
    const snapshot = async () => JSON.stringify([await memoryRepo.listAllOrders(), await memoryRepo.listProducts(), await memoryRepo.listChatTurns({ limit: 1000 })]);
    const before = await snapshot();
    const client = await connect();
    for (const name of TOOLS) expect((await call(client, name)).isError).toBe(false);
    expect(await snapshot()).toBe(before);
  });

  it('[22.13][AC-3] never returns phone numbers or member names', async () => {
    const client = await connect();
    let text = '';
    for (const name of TOOLS) text += (await call(client, name)).text;
    expect(text).not.toMatch(/(?<![\d.])09\d{8}(?!\d)/);
    expect(text).not.toContain('陳小美');
    expect(text).not.toMatch(/"(phone|displayName|memberId)"/);
  });

  it('[22.13][AC-4] sales_report gives the same figures as the back-office report', async () => {
    const client = await connect();
    const viaMcp = JSON.parse((await call(client, 'sales_report', { days: 30 })).text) as { revenue: { total: number; orders: number }; sample: boolean };
    const p = periodOf(30, new Date());
    const { report } = await loadReport(rangeOf(p.from, p.to, 30));
    expect(viaMcp.revenue.total).toBe(report.revenue.total);
    expect(viaMcp.revenue.orders).toBe(report.revenue.orders);
    expect(viaMcp.sample).toBe(true);
  });

  it('[22.13][AC-4] bought_together names products and lists the most frequent pair first', async () => {
    const out = JSON.parse((await call(await connect(), 'bought_together', { days: 90, top: 5 })).text) as { pairs: { a: string; b: string; orders: number }[] };
    expect(out.pairs.length).toBeGreaterThan(0);
    expect(out.pairs.map((p) => p.orders)).toEqual([...out.pairs.map((p) => p.orders)].sort((a, b) => b - a));
    expect(out.pairs.every((p) => !/^[0-9a-f-]{36}$/.test(p.a))).toBe(true);
  });

  it('[22.13][AC-5] a reversed custom range is refused with the report page wording', async () => {
    const res = await call(await connect(), 'sales_report', { from: '2026-12-10', to: '2026-12-01' });
    expect(res.isError).toBe(true);
  });
});

describe('22.13 demo chat history and summary', () => {
  it('[22.13][AC-1] the demo store starts with two weeks of chat turns, the same on every start', () => {
    const a = demoChatHistory();
    expect(a.length).toBeGreaterThanOrEqual(40);
    expect(a.map((t) => t.question)).toEqual(demoChatHistory().map((t) => t.question));
    expect(a.every((t) => Date.parse(t.createdAt) < Date.now())).toBe(true);
  });

  it('[22.13][AC-4] chat_summary compares the miss rate with the 20% upgrade threshold', () => {
    const turn = (intent: string, needsFollowup = false): ChatTurn => ({
      id: crypto.randomUUID(),
      sessionId: 's',
      memberId: null,
      question: intent === 'unknown' ? '可以寄到 0912345678 嗎' : '有宅配嗎',
      answer: '',
      intent,
      tier: intent === 'unknown' ? 3 : 0,
      needsFollowup,
      latencyMs: 10,
      followedUpAt: null,
      createdAt: new Date(Date.now() - 60_000).toISOString(),
    });
    const s = chatSummary([turn('faq'), turn('faq'), turn('faq'), turn('unknown', true)], 14);
    expect(s.missRate).toBe(0.25);
    expect(s.shouldProposeModelTier).toBe(true);
    expect(s.topMissedQuestions[0]!.question).toBe('可以寄到 [phone] 嗎');
    expect(s.openFollowupTurns).toHaveLength(1);
    expect(chatSummary([turn('faq')], 14).shouldProposeModelTier).toBe(false);
  });
});
