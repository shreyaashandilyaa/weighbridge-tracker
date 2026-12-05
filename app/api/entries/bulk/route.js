import { NextResponse } from 'next/server';
import { ensureDb, parseEntry, upsertRow, newId } from '@/lib/db';

// Saves rows confirmed on the photo review screen. Rows whose RST is already logged are skipped,
// except a row that was only waiting for its gross weight, which is completed.
export async function POST(req) {
  try {
    await ensureDb();
    const { rows } = await req.json();
    if (!Array.isArray(rows) || !rows.length || rows.length > 100) return NextResponse.json({ error: 'Send 1 to 100 rows.' }, { status: 400 });
    const parsed = rows.map((b, i) => ({ i, ...parseEntry(b) }));
    const bad = parsed.filter((p) => p.error);
    if (bad.length) return NextResponse.json({ error: bad.map((p) => `Row ${p.i + 1}: ${p.error}`).join(' ') }, { status: 400 });
    const result = { inserted: [], completed: [], duplicate: [] };
    for (const { row } of parsed) result[await upsertRow(row, newId(row.rst), 'Photo upload')].push(row.rst);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
