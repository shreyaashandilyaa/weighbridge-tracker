import { NextResponse } from 'next/server';
import { saveRows } from '@/lib/bulk';

export async function POST(req) {
  try {
    const { rows } = await req.json();
    const { status, body } = await saveRows(rows, 'Photo upload');
    return NextResponse.json(body, { status });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
