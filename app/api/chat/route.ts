import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleChat } from '@/lib/chat/service';
import { MAX_INPUT_CHARS, MAX_OCR_CHARS, chatLimiter, sanitizeInput } from '@/lib/chat/security';

const Body = z.object({
  sessionId: z.uuid(),
  text: z.string().max(MAX_INPUT_CHARS * 2).default(''),
  ocrText: z.string().max(MAX_OCR_CHARS * 2).optional(),
  unknownStreak: z.number().int().min(0).max(10).default(0),
});

/** 22.1: one chat message in, one Tier 0 answer out. Read-only apart from the conversation log. */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  const { sessionId, unknownStreak } = parsed.data;

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  if (!chatLimiter.take(`${ip}:${sessionId}`) || !chatLimiter.take(`ip:${ip}`)) {
    return NextResponse.json({ error: 'rate_limited', text: '訊息有點多，請稍等一分鐘再問我。' }, { status: 429 });
  }

  const text = sanitizeInput(parsed.data.text);
  const ocrText = parsed.data.ocrText ? sanitizeInput(parsed.data.ocrText, MAX_OCR_CHARS) : undefined;
  const reply = await handleChat(sessionId, { text, ocrText, unknownStreak });
  return NextResponse.json(reply);
}
