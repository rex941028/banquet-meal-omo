import { NextResponse } from 'next/server';
import { getRepo } from '@/lib/data';

/** 12.10: the certificate of a published traceability record (a short-lived signed link with Supabase). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const doc = await getRepo().getTraceDocument(id);
  if (!doc) return NextResponse.json({ error: 'not found' }, { status: 404 });
  if (doc.kind === 'url') return NextResponse.redirect(doc.url, 302);
  return new NextResponse(Buffer.from(doc.bytes), {
    headers: {
      'content-type': doc.type,
      'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(doc.name)}`,
      'cache-control': 'private, max-age=600',
      'x-content-type-options': 'nosniff',
    },
  });
}
