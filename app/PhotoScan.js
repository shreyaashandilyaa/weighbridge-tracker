'use client';
import { useRef, useState } from 'react';

const FLOWS = ['Dispatch', 'Stock boulder to hopper', 'Mines boulder to hopper', 'Mines boulder to plant stock'];
const SIZES = ['Dust', '10mm', '20mm', 'Boulder', 'Other'];
const r3 = (x) => Math.round(x * 1000) / 1000;
const n = (v) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));

// Shrinks a phone photo to at most 2000px on the long side so it uploads quickly and stays under Vercel's 4.5 MB limit.
async function toJpeg(file) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', 0.85);
  return { url, data: url.split(',')[1] };
}

export function checkRow(r, existing) {
  const tare = n(r.tare), gross = n(r.gross), net = n(r.net);
  const calc = tare !== null && gross !== null ? r3(gross - tare) : null;
  const diff = calc !== null && net !== null ? r3(net - calc) : null;
  const ex = existing.find((e) => String(e.rst) === String(r.rst).trim());
  const flags = [];
  if (ex && ex.gross !== null) flags.push({ k: 'dup', t: 'Already in the log' });
  if (ex && ex.gross === null) flags.push({ k: 'fill', t: 'Completes a pending entry' });
  if (diff) flags.push({ k: 'bad', t: `Net is ${diff > 0 ? '+' : ''}${Math.round(diff * 1000)} kg off gross − tare` });
  if (r.unclear) flags.push({ k: 'warn', t: r.unclear });
  if (!r.rst || !r.vehicle || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) flags.push({ k: 'bad', t: 'Needs date, RST and vehicle' });
  return { calc, flags, dup: !!(ex && ex.gross !== null) };
}

export default function PhotoScan({ existing, onSaved }) {
  const fileRef = useRef(null);
  const [preview, setPreview] = useState('');
  const [state, setState] = useState('idle');
  const [err, setErr] = useState('');
  const [page, setPage] = useState(null);
  const [rows, setRows] = useState([]);
  const [result, setResult] = useState(null);

  async function pick(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErr(''); setResult(null); setRows([]); setPage(null);
    try {
      const img = await toJpeg(file);
      setPreview(img.url); setState('reading');
      const r = await fetch('/api/extract', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ image: img.data, mediaType: 'image/jpeg' }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'The photo could not be read.');
      setPage(j);
      setRows(j.rows.map((x) => {
        const ex = existing.find((e) => String(e.rst) === String(x.rst));
        return { ...x, keep: !(ex && ex.gross !== null) };
      }));
      setState('review');
    } catch (e2) { setErr(e2.message); setState('idle'); }
  }

  function set(i, k, v) { setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r))); }

  async function save() {
    const keep = rows.filter((r) => r.keep).map(({ keep, ...r }) => ({ ...r, tare: n(r.tare), gross: n(r.gross), net: n(r.net) }));
    if (!keep.length) return;
    setState('saving'); setErr('');
    const r = await fetch('/api/entries/bulk', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rows: keep }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r || !r.ok) { setErr(j.error || 'Nothing was saved. Check your connection and try again.'); setState('review'); return; }
    setResult(j); setState('done'); setRows([]); setPreview(''); onSaved?.();
  }

  const kept = rows.filter((r) => r.keep).length;
  return (
    <section className="card scan">
      <h2>Add entries from a register photo</h2>
      <p className="sub">Take a photo of one register page. The rows are read for you to check, and nothing is saved until you tap Save.</p>
      <div className="actions" style={{ marginTop: 12 }}>
        <button className="btn primary" type="button" onClick={() => fileRef.current?.click()} disabled={state === 'reading' || state === 'saving'}>
          {state === 'reading' ? 'Reading the page…' : 'Take or choose photo'}
        </button>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
        {state === 'reading' && <span className="sub">This takes about 30 to 60 seconds.</span>}
        {err && <p className="msg bad">{err}</p>}
        {result && (
          <p className="msg ok">
            Saved {result.inserted.length} new {result.inserted.length === 1 ? 'entry' : 'entries'}
            {result.completed.length ? `, completed ${result.completed.length} pending` : ''}
            {result.duplicate.length ? `. Skipped RST ${result.duplicate.join(', ')} (already in the log)` : ''}.
          </p>
        )}
      </div>

      {(state === 'review' || state === 'saving') && (
        <div className="review">
          {preview && <img src={preview} alt="The register page you photographed" className="thumb" />}
          <p className="sub">
            Read as a <b>{page?.pageType}</b> page with {rows.length} rows. {page?.pageTotals ? `Totals on the page: ${page.pageTotals}` : ''}
          </p>
          <p className="sub">Check each row against the photo. Red rows don&apos;t add up, amber rows were hard to read. Untick a row to leave it out.</p>
          <div className="scroll">
            <table className="edit">
              <thead><tr>
                <th>Save</th><th>Date</th><th>RST</th><th>Movement</th><th>Vehicle</th><th>Party</th><th>Size</th>
                <th className="num">Tare</th><th className="num">Gross</th><th className="num">Net</th><th className="num">Gross − tare</th><th>Check</th>
              </tr></thead>
              <tbody>
                {rows.map((r, i) => {
                  const c = checkRow(r, existing);
                  const cls = c.flags.some((f) => f.k === 'bad') ? 'st-Check' : c.flags.some((f) => f.k === 'warn') ? 'st-Unclear' : c.dup ? 'st-Pending' : '';
                  return (
                    <tr key={i} className={cls}>
                      <td><input type="checkbox" checked={r.keep} onChange={(e) => set(i, 'keep', e.target.checked)} aria-label={`Save RST ${r.rst}`} /></td>
                      <td><input type="date" value={r.date} onChange={(e) => set(i, 'date', e.target.value)} /></td>
                      <td><input className="w5" value={r.rst} onChange={(e) => set(i, 'rst', e.target.value)} /></td>
                      <td><select value={r.flow} onChange={(e) => set(i, 'flow', e.target.value)}>{FLOWS.map((f) => <option key={f}>{f}</option>)}</select></td>
                      <td><input className="w9" value={r.vehicle} onChange={(e) => set(i, 'vehicle', e.target.value.toUpperCase())} /></td>
                      <td><input className="w9" value={r.party} onChange={(e) => set(i, 'party', e.target.value)} /></td>
                      <td><select value={r.material} onChange={(e) => set(i, 'material', e.target.value)}>{SIZES.map((s) => <option key={s}>{s}</option>)}</select></td>
                      <td><input className="w6 num" type="number" step="0.001" inputMode="decimal" value={r.tare ?? ''} onChange={(e) => set(i, 'tare', e.target.value)} /></td>
                      <td><input className="w6 num" type="number" step="0.001" inputMode="decimal" value={r.gross ?? ''} onChange={(e) => set(i, 'gross', e.target.value)} /></td>
                      <td><input className="w6 num" type="number" step="0.001" inputMode="decimal" value={r.net ?? ''} onChange={(e) => set(i, 'net', e.target.value)} /></td>
                      <td className="num">{c.calc === null ? '—' : c.calc.toFixed(3)}</td>
                      <td><div className="why">{c.flags.map((f) => f.t).join('. ') || 'OK'}</div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="actions" style={{ marginTop: 12 }}>
            <button className="btn primary" type="button" onClick={save} disabled={!kept || state === 'saving'}>
              {state === 'saving' ? 'Saving…' : `Save ${kept} ${kept === 1 ? 'row' : 'rows'}`}
            </button>
            <button className="btn" type="button" onClick={() => { setRows([]); setState('idle'); setPreview(''); }}>Discard</button>
          </div>
        </div>
      )}
    </section>
  );
}
