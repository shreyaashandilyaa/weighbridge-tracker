import { NextResponse } from 'next/server';
import { sql, ensureDb, toRow, parseEntry } from '@/lib/db';

export async function PUT(req, { params }) {
  try {
    await ensureDb();
    const { id } = await params;
    const { row, error } = parseEntry(await req.json());
    if (error) return NextResponse.json({ error }, { status: 400 });
    const dup = await sql`SELECT id FROM entries WHERE rst = ${row.rst} AND id <> ${id} LIMIT 1`;
    if (dup.length) return NextResponse.json({ error: 'Another entry already has that RST number.' }, { status: 409 });
    const [saved] = await sql`UPDATE entries SET date=${row.date}, flow=${row.flow}, rst=${row.rst}, vehicle=${row.vehicle}, party=${row.party},
      material=${row.material}, tare=${row.tare}, gross=${row.gross}, net=${row.net}, unclear=${row.unclear}, note=${row.note}, updated_at=now()
      WHERE id=${id} RETURNING *`;
    if (!saved) return NextResponse.json({ error: 'Entry not found.' }, { status: 404 });
    return NextResponse.json(toRow(saved));
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

export async function DELETE(_req, { params }) {
  try {
    await ensureDb();
    const { id } = await params;
    await sql`DELETE FROM entries WHERE id=${id}`;
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
