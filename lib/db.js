import { neon } from '@neondatabase/serverless';
import seedDec1to3 from '@/data/seed.json';
import seedDec4 from '@/data/seed-2026-12-04.json';

// Each batch of transcribed register rows is loaded once, tracked in seed_batches.
// A row already in the table is left alone, unless it was waiting for its gross weight.
const SEED_BATCHES = [['register-2026-12-01-to-03', seedDec1to3], ['register-2026-12-04', seedDec4]];

// Find the database address whatever name the Vercel/Neon integration gave it:
// DATABASE_URL, POSTGRES_URL, a prefixed version (STORAGE_DATABASE_URL), any variable holding a postgres:// address,
// or the separate PGHOST/PGUSER/PGPASSWORD/PGDATABASE parts.
function findDbUrl() {
  const env = process.env;
  const names = Object.keys(env).filter((k) => env[k]);
  const pick = ['DATABASE_URL', 'POSTGRES_URL'].find((k) => env[k])
    || names.find((k) => /(DATABASE_URL|POSTGRES_URL)$/i.test(k) && !/UNPOOLED|NON_POOLING/i.test(k))
    || names.find((k) => /^postgres(ql)?:\/\//.test(env[k]));
  if (pick) return env[pick];
  const host = env.PGHOST || env.POSTGRES_HOST, user = env.PGUSER || env.POSTGRES_USER;
  const pw = env.PGPASSWORD || env.POSTGRES_PASSWORD, db = env.PGDATABASE || env.POSTGRES_DATABASE;
  if (host && user && pw && db) return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(pw)}@${host}/${db}?sslmode=require`;
  return null;
}
// Names only (never values), to help diagnose a missing connection.
export const dbEnvNames = () => Object.keys(process.env).filter((k) => /^PG|POSTGRES|DATABASE|NEON/i.test(k)).sort();
const url = findDbUrl();
export const sql = url ? neon(url) : null;

let ready = null;
// Creates the table on first use and loads the register rows once, if the table is empty.
export function ensureDb() {
  if (!sql) throw new Error(`No database connected. In Vercel, connect a Neon database to this project under Storage (tick Production), then redeploy. Database settings found: ${dbEnvNames().join(', ') || 'none'}.`);
  if (!ready) {
    ready = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS entries (
        id TEXT PRIMARY KEY,
        date DATE NOT NULL,
        flow TEXT NOT NULL,
        rst TEXT NOT NULL,
        vehicle TEXT NOT NULL DEFAULT '',
        party TEXT NOT NULL DEFAULT '',
        material TEXT NOT NULL DEFAULT '',
        tare NUMERIC(10,3),
        gross NUMERIC(10,3),
        net NUMERIC(10,3),
        unclear TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '',
        source TEXT NOT NULL DEFAULT 'Manual entry',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`;
      await sql`CREATE TABLE IF NOT EXISTS seed_batches (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
      const done = new Set((await sql`SELECT name FROM seed_batches`).map((r) => r.name));
      for (const [name, rows] of SEED_BATCHES) {
        if (done.has(name)) continue;
        for (const r of rows) await upsertRow(r, r.id, r.source);
        await sql`INSERT INTO seed_batches (name) VALUES (${name}) ON CONFLICT DO NOTHING`;
      }
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

const num = (v) => (v === null || v === undefined ? null : Number(v));
export function toRow(r) {
  const d = r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date).slice(0, 10);
  return { ...r, date: d, tare: num(r.tare), gross: num(r.gross), net: num(r.net) };
}

export const FLOWS = ['Dispatch', 'Stock boulder to hopper', 'Mines boulder to hopper', 'Mines boulder to plant stock'];
const n3 = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const x = Number(v);
  return Number.isFinite(x) && x >= 0 && x < 1000 ? Math.round(x * 1000) / 1000 : NaN;
};
const txt = (v, max = 200) => String(v ?? '').trim().slice(0, max);

// Validates a body from the form. Returns { row } or { error }.
export function parseEntry(b) {
  const row = {
    date: txt(b.date, 10), flow: txt(b.flow, 40), rst: txt(b.rst, 20), vehicle: txt(b.vehicle, 40).toUpperCase(),
    party: txt(b.party, 80), material: txt(b.material, 20), tare: n3(b.tare), gross: n3(b.gross), net: n3(b.net),
    unclear: txt(b.unclear, 300), note: txt(b.note, 300),
  };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date)) return { error: 'Pick a date.' };
  if (!FLOWS.includes(row.flow)) return { error: 'Pick a movement type.' };
  if (!row.rst) return { error: 'RST number is required.' };
  if (!row.vehicle) return { error: 'Vehicle number is required.' };
  if ([row.tare, row.gross, row.net].some((x) => Number.isNaN(x))) return { error: 'Weights must be numbers in tonnes.' };
  if (row.tare !== null && row.gross !== null && row.gross <= row.tare) return { error: 'Gross must be more than tare.' };
  if (row.net === null && row.tare !== null && row.gross !== null) row.net = Math.round((row.gross - row.tare) * 1000) / 1000;
  return { row };
}

// Inserts a row, or completes an existing row with the same id/RST that has no gross yet.
// Returns 'inserted', 'completed' or 'duplicate'.
export async function upsertRow(r, id, source = 'Manual entry') {
  const existing = await sql`SELECT id, gross FROM entries WHERE id = ${id} OR rst = ${r.rst} LIMIT 1`;
  if (existing.length) {
    if (existing[0].gross !== null || r.gross === null || r.gross === undefined) return 'duplicate';
    await sql`UPDATE entries SET tare=${r.tare}, gross=${r.gross}, net=${r.net}, unclear=${r.unclear || ''}, updated_at=now() WHERE id=${existing[0].id}`;
    return 'completed';
  }
  await sql`INSERT INTO entries (id, date, flow, rst, vehicle, party, material, tare, gross, net, unclear, note, source)
    VALUES (${id}, ${r.date}, ${r.flow}, ${r.rst}, ${r.vehicle}, ${r.party || ''}, ${r.material || ''}, ${r.tare}, ${r.gross}, ${r.net}, ${r.unclear || ''}, ${r.note || ''}, ${source})`;
  return 'inserted';
}
export const newId = (rst) => (/^[0-9A-Za-z]+$/.test(rst) ? `rst-${rst}` : `e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
