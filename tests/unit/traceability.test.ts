import { beforeEach, describe, expect, it } from 'vitest';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS } from '@/lib/data/seed';
import { checkTraceDocument, traceDocPath, tracePath } from '@/lib/trace/rules';
import type { SaveTraceInput } from '@/types/contracts';

const staff = DEMO_MEMBERS[1]!;
const admin = DEMO_MEMBERS[2]!;
const pdf = { name: '檢驗報告.pdf', type: 'application/pdf', bytes: new Uint8Array([37, 80, 68, 70]) };
const input = (over: Partial<SaveTraceInput> = {}): SaveTraceInput => ({
  productSlug: 'hong-xun-mi-gao',
  lotNo: 'hxm-s01',
  origin: '屏東東港',
  supplier: '東港海產行',
  receivedOn: '2026-12-01',
  allergens: ['甲殼類', ' 大豆 ', ''],
  published: true,
  document: pdf,
  staffId: admin.id,
  ...over,
});

beforeEach(() => resetMemoryStore());

describe('traceability rules (12.10)', () => {
  it('[12.10][AC-2] accepts PDF, JPG and PNG up to 5 MB only', () => {
    expect(checkTraceDocument({ name: 'a.pdf', type: 'application/pdf', size: 1000 })).toBeNull();
    expect(checkTraceDocument({ name: 'a.exe', type: 'application/x-msdownload', size: 1000 })).toBe('只接受 PDF、JPG 或 PNG 檔');
    expect(checkTraceDocument({ name: 'a.png', type: 'image/png', size: 6 * 1024 * 1024 })).toBe('檔案超過 5 MB，請壓縮後再上傳');
    expect(checkTraceDocument({ name: 'a.png', type: 'image/png', size: 0 })).toBe('檔案是空的，請重新選擇');
  });

  it('[12.10][AC-1] the package QR and the stored file are keyed by product and lot', () => {
    expect(tracePath('hong-xun-mi-gao', 'hxm-s01')).toBe('/trace/hong-xun-mi-gao/HXM-S01');
    expect(traceDocPath('p1', 'hxm s01', 'f1', 'image/png')).toBe('p1/HXM_S01/f1.png');
  });
});

describe('demo data driver mirrors save_trace_record', () => {
  it('[12.10][AC-1] an admin saves a lot record that the package QR then shows', async () => {
    const res = await memoryRepo.saveTraceRecord(input());
    expect(res.ok).toBe(true);
    const found = await memoryRepo.findPublishedTrace('hong-xun-mi-gao', 'HXM-S01');
    expect(found).toMatchObject({ lotNo: 'HXM-S01', origin: '屏東東港', supplier: '東港海產行', receivedOn: '2026-12-01', allergens: ['甲殼類', '大豆'] });
    const doc = await memoryRepo.getTraceDocument(found!.id);
    expect(doc && doc.kind === 'bytes' && doc.type).toBe('application/pdf');
  });

  it('[12.10][AC-2] refuses unknown lots, other products\u2019 lots, a missing file and future dates, leaving nothing behind', async () => {
    expect(await memoryRepo.saveTraceRecord(input({ lotNo: 'NOPE-1' }))).toMatchObject({ ok: false, code: 'LOT_NOT_FOUND' });
    expect(await memoryRepo.saveTraceRecord(input({ lotNo: 'DPR-A01' }))).toMatchObject({ ok: false, code: 'LOT_NOT_FOUND' });
    expect(await memoryRepo.saveTraceRecord(input({ document: null }))).toMatchObject({ ok: false, code: 'DOCUMENT_REQUIRED' });
    expect(await memoryRepo.saveTraceRecord(input({ receivedOn: '2999-01-01' }))).toMatchObject({ ok: false, code: 'INVALID' });
    expect(await memoryRepo.saveTraceRecord(input({ document: { ...pdf, type: 'text/html' } }))).toMatchObject({ ok: false, code: 'UPLOAD_FAILED' });
    expect(await memoryRepo.listTraceRecords()).toEqual([]);
  });

  it('[12.10][AC-3] drafts stay hidden, other lots never mix in, and only admins can save', async () => {
    await memoryRepo.saveTraceRecord(input({ published: false }));
    expect(await memoryRepo.findPublishedTrace('hong-xun-mi-gao', 'HXM-S01')).toBeNull();
    await memoryRepo.saveTraceRecord(input({ published: true, document: null }));
    expect(await memoryRepo.findPublishedTrace('hong-xun-mi-gao', 'HXM-A01')).toBeNull();
    expect(await memoryRepo.findPublishedTrace('dong-po-rou', 'HXM-S01')).toBeNull();
    expect((await memoryRepo.findPublishedTrace('hong-xun-mi-gao', 'HXM-S01'))?.documentName).toBe('檢驗報告.pdf');
    await expect(memoryRepo.saveTraceRecord(input({ staffId: staff.id }))).rejects.toThrow('forbidden');
  });
});
