import { ensureDb, parseEntry, upsertRow, newId } from '@/lib/db';

// Validates and saves a list of rows. Rows whose RST is already logged are skipped,
// except one that was only waiting for its gross weight, which is completed.
export async function saveRows(rows, source) {
  await ensureDb();
  if (!Array.isArray(rows) || !rows.length || rows.length > 200) return { status: 400, body: { error: 'Send 1 to 200 rows.' } };
  const parsed = rows.map((b, i) => ({ i, ...parseEntry(b || {}) }));
  const bad = parsed.filter((p) => p.error);
  if (bad.length) return { status: 400, body: { error: bad.map((p) => `Row ${p.i + 1} (RST ${rows[p.i]?.rst ?? '?'}): ${p.error}`).join(' ') } };
  const result = { inserted: [], completed: [], duplicate: [] };
  for (const { row } of parsed) result[await upsertRow(row, newId(row.rst), source)].push(row.rst);
  return { status: 200, body: result };
}
