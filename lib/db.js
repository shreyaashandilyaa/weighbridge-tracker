import { neon } from '@neondatabase/serverless';
import seed from '@/data/seed.json';

// Neon's Vercel integration may add a custom prefix (e.g. STORAGE_DATABASE_URL), so accept any of these.
const envKey = ['DATABASE_URL', 'POSTGRES_URL'].find((k) => process.env[k])
  || Object.keys(process.env).find((k) => /(^|_)(DATABASE_URL|POSTGRES_URL)$/.test(k) && process.env[k]);
const url = envKey ? process.env[envKey] : null;
export const sql = url ? neon(url) : null;

let ready = null;
// Creates the table on first use and loads the register rows once, if the table is empty.
export function ensureDb() {
  if (!sql) throw new Error('No database connected. In Vercel, connect a Neon database under Storage, then redeploy.');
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
      const [{ n }] = await sql`SELECT count(*)::int AS n FROM entries`;
      if (n === 0) {
        for (const r of seed) {
          await sql`INSERT INTO entries (id, date, flow, rst, vehicle, party, material, tare, gross, net, unclear, note, source)
            VALUES (${r.id}, ${r.date}, ${r.flow}, ${r.rst}, ${r.vehicle}, ${r.party}, ${r.material}, ${r.tare}, ${r.gross}, ${r.net}, ${r.unclear || ''}, ${r.note || ''}, ${r.source})
            ON CONFLICT (id) DO NOTHING`;
        }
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

const FLOWS = ['Dispatch', 'Stock boulder to hopper', 'Mines boulder to hopper'];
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
