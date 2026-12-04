import { NextResponse } from 'next/server';
import { sql, ensureDb, toRow, parseEntry } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await ensureDb();
    const rows = await sql`SELECT * FROM entries ORDER BY date DESC, rst DESC`;
    return NextResponse.json(rows.map(toRow));
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    await ensureDb();
    const { row, error } = parseEntry(await req.json());
    if (error) return NextResponse.json({ error }, { status: 400 });
    const dup = await sql`SELECT id FROM entries WHERE rst = ${row.rst} LIMIT 1`;
    if (dup.length) return NextResponse.json({ error: 'That RST number is already in the log. Use Edit on its row instead.' }, { status: 409 });
    const id = /^[0-9A-Za-z]+$/.test(row.rst) ? `rst-${row.rst}` : `e-${Date.now()}`;
    const [saved] = await sql`INSERT INTO entries (id, date, flow, rst, vehicle, party, material, tare, gross, net, unclear, note, source)
      VALUES (${id}, ${row.date}, ${row.flow}, ${row.rst}, ${row.vehicle}, ${row.party}, ${row.material}, ${row.tare}, ${row.gross}, ${row.net}, ${row.unclear}, ${row.note}, 'Manual entry')
      RETURNING *`;
    return NextResponse.json(toRow(saved), { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
