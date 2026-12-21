// Traceability records (12.10, #45; read by 31.3). The database is the source of
// truth (trace_records, save_trace_record and the trace-docs bucket in
// supabase/migrations/20261219120000_traceability.sql); this module mirrors the
// checks for the upload form and the demo data driver. Change both together.

/** Provisional until the venue confirms the allowed formats and size. */
export const TRACE_DOC_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const;
export type TraceDocType = (typeof TRACE_DOC_TYPES)[number];
export const TRACE_DOC_MAX_BYTES = 5 * 1024 * 1024;

export function checkTraceDocument(file: { name: string; type: string; size: number }): string | null {
  if (file.size === 0) return '檔案是空的，請重新選擇';
  if (!(TRACE_DOC_TYPES as readonly string[]).includes(file.type)) return '只接受 PDF、JPG 或 PNG 檔';
  if (file.size > TRACE_DOC_MAX_BYTES) return '檔案超過 5 MB，請壓縮後再上傳';
  return null;
}

export const normalizeLot = (lotNo: string) => lotNo.trim().toUpperCase();

/** Storage path inside the trace-docs bucket: product, lot, then a unique file name. */
export function traceDocPath(productId: string, lotNo: string, fileId: string, type: TraceDocType): string {
  const ext = type === 'application/pdf' ? 'pdf' : type === 'image/png' ? 'png' : 'jpg';
  return `${productId}/${normalizeLot(lotNo).replace(/[^A-Z0-9-]/g, '_')}/${fileId}.${ext}`;
}

/** The address printed as the package QR code (31.3). */
export function tracePath(productSlug: string, lotNo: string): string {
  return `/trace/${encodeURIComponent(productSlug)}/${encodeURIComponent(normalizeLot(lotNo))}`;
}

/** Taipei date "YYYY-MM-DD" for comparing the receiving date with today. */
export function taipeiToday(now: Date): string {
  return new Date(now.getTime() + 8 * 60 * 60_000).toISOString().slice(0, 10);
}
