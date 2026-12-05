import { NextResponse } from 'next/server';
import { saveRows } from '@/lib/bulk';

// Machine import for rows transcribed outside the app. Needs header
// "Authorization: Bearer <IMPORT_TOKEN>"; the site password is not used here.
async function tokenOk(req) {
  const expected = process.env.IMPORT_TOKEN || '';
  const got = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (expected.length < 16 || !got) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([got, expected].map((s) => crypto.subtle.digest('SHA-256', enc.encode(s))));
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export async function POST(req) {
  if (!process.env.IMPORT_TOKEN || process.env.IMPORT_TOKEN.length < 16) {
    return NextResponse.json({ error: 'Import is not set up. Add IMPORT_TOKEN (16+ characters) in Vercel, then redeploy.' }, { status: 503 });
  }
  if (!(await tokenOk(req))) {
    await new Promise((r) => setTimeout(r, 600));
    return NextResponse.json({ error: 'Wrong or missing import token.' }, { status: 401 });
  }
  try {
    const { rows, source } = await req.json();
    const { status, body } = await saveRows(rows, typeof source === 'string' && source.trim() ? source.trim().slice(0, 80) : 'Register import');
    return NextResponse.json(body, { status });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
