'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import PhotoScan from './PhotoScan';

const FLOWS = ['Dispatch', 'Stock boulder to hopper', 'Mines boulder to hopper', 'Mines boulder to plant stock'];
const isHopper = (f) => f === 'Stock boulder to hopper' || f === 'Mines boulder to hopper';
const SIZES = ['Dust', '10mm', '20mm', 'Boulder', 'Other'];
const SERIES = [
  { key: 'dust', label: 'Dust', color: 'var(--c0)' },
  { key: 'mm10', label: '10mm', color: 'var(--c1)' },
  { key: 'mm20', label: '20mm', color: 'var(--c2)' },
  { key: 'stock', label: 'Stock boulder → hopper', color: 'var(--c3)' },
  { key: 'mines', label: 'Mines boulder → hopper', color: 'var(--c4)' },
  { key: 'plant', label: 'Mines boulder → plant stock', color: 'var(--c5)' },
];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const t3 = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 }));
const dayLabel = (s, year = true) => {
  const [y, m, d] = String(s).split('-');
  return y ? `${+d} ${MONTHS[+m - 1]}${year ? ` ${y}` : ''}` : s;
};
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const r3 = (x) => Math.round(x * 1000) / 1000;
const sum = (rows) => r3(rows.reduce((a, r) => a + (r.net ?? 0), 0));

function enrich(e) {
  const calcNet = e.gross !== null && e.tare !== null ? r3(e.gross - e.tare) : null;
  const diff = calcNet !== null && e.net !== null ? r3(e.net - calcNet) : null;
  const status = e.gross === null || e.net === null ? 'Pending' : Math.abs(diff) > 0.0005 ? 'Check' : e.unclear ? 'Unclear' : 'OK';
  const why = [diff ? `Written net is ${diff > 0 ? '+' : ''}${Math.round(diff * 1000)} kg off gross − tare` : '', e.unclear, e.note].filter(Boolean).join('. ');
  return { ...e, calcNet, diff, status, why };
}

function group(rows, keyFn) {
  const m = new Map();
  for (const r of rows) {
    const k = keyFn(r) || '(none)';
    const g = m.get(k) || { name: k, net: 0, trips: 0 };
    g.net = r3(g.net + (r.net ?? 0)); g.trips += 1; m.set(k, g);
  }
  return [...m.values()];
}

// The dashboard shows 1 Dec 2026 up to yesterday in India time (D-1); today's entries appear from tomorrow.
const MIN_DATE = '2026-12-01';
const yesterdayIST = () => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const d = new Date(`${parts}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};
const clampDate = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

const emptyForm = () => ({ id: '', date: todayStr(), flow: 'Dispatch', rst: '', vehicle: '', party: '', material: 'Dust', tare: '', gross: '', net: '', note: '', unclear: '' });

export default function Dashboard() {
  const [entries, setEntries] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const maxDate = useMemo(() => (yesterdayIST() < MIN_DATE ? MIN_DATE : yesterdayIST()), []);
  const [from, setFrom] = useState(MIN_DATE);
  const [to, setTo] = useState(maxDate);
  const [flow, setFlow] = useState('');
  const [q, setQ] = useState('');
  const [onlyCheck, setOnlyCheck] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [netTouched, setNetTouched] = useState(false);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState('');
  const formRef = useRef(null);
  const [photoReading, setPhotoReading] = useState(false);
  useEffect(() => { fetch('/api/config').then((r) => r.json()).then((j) => setPhotoReading(!!j.photoReading)).catch(() => {}); }, []);

  async function load() {
    try {
      const r = await fetch('/api/entries', { cache: 'no-store' });
      if (r.status === 401) { window.location.href = '/login'; return; }
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Could not load entries');
      setEntries(j.map(enrich)); setLoadErr('');
    } catch (e) { setLoadErr(e.message); }
  }
  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(t); window.removeEventListener('focus', onFocus); };
  }, []);

  const all = entries || [];
  const inRange = (r) => r.date >= from && r.date <= to;
  const rows = useMemo(() => all.filter((r) => inRange(r) && (!flow || r.flow === flow)), [all, from, to, flow]);
  const done = rows.filter((r) => r.net !== null);
  const disp = done.filter((r) => r.flow === 'Dispatch');
  const hop = done.filter((r) => isHopper(r.flow));
  const plant = done.filter((r) => r.flow === 'Mines boulder to plant stock');
  const toCheck = rows.filter((r) => r.status === 'Check').length;

  const latest = useMemo(() => {
    const d = all.filter((r) => r.net !== null && r.date >= MIN_DATE && r.date <= maxDate);
    if (!d.length) return null;
    const last = d.reduce((m, r) => (r.date > m ? r.date : m), '');
    const on = d.filter((r) => r.date === last);
    const ds = on.filter((r) => r.flow === 'Dispatch');
    return { day: last, dispatch: sum(ds), trips: ds.length, hopper: sum(on.filter((r) => isHopper(r.flow))) };
  }, [all]);

  const byDay = useMemo(() => {
    const ds = [...new Set(rows.map((r) => r.date))].sort();
    return ds.map((d) => {
      const on = rows.filter((r) => r.date === d && r.net !== null);
      const s = (f) => sum(on.filter(f));
      return {
        date: d, trips: on.length,
        dust: s((r) => r.flow === 'Dispatch' && r.material === 'Dust'),
        mm10: s((r) => r.flow === 'Dispatch' && r.material === '10mm'),
        mm20: s((r) => r.flow === 'Dispatch' && r.material !== 'Dust' && r.material !== '10mm'),
        stock: s((r) => r.flow === 'Stock boulder to hopper'),
        mines: s((r) => r.flow === 'Mines boulder to hopper'),
        plant: s((r) => r.flow === 'Mines boulder to plant stock'),
      };
    });
  }, [rows]);
  const byParty = useMemo(() => group(disp, (r) => r.party).sort((a, b) => b.net - a.net), [rows]);
  const bySize = useMemo(() => group(done, (r) => r.material || 'Other').sort((a, b) => b.net - a.net), [rows]);
  const byVehicle = useMemo(() => group(done, (r) => r.vehicle).sort((a, b) => b.trips - a.trips || b.net - a.net).slice(0, 10), [rows]);

  const log = rows
    .filter((r) => (!onlyCheck || r.status === 'Check' || r.status === 'Unclear'))
    .filter((r) => !q || `${r.vehicle} ${r.party} ${r.rst}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : String(b.rst).localeCompare(String(a.rst), undefined, { numeric: true })));

  const vehicles = useMemo(() => [...new Set(all.map((r) => r.vehicle).filter(Boolean))].sort(), [all]);
  const parties = useMemo(() => [...new Set(all.map((r) => r.party).filter(Boolean))].sort(), [all]);

  function setField(k, v) {
    setForm((f) => {
      const n = { ...f, [k]: v };
      if (k === 'flow' && v !== 'Dispatch') n.material = 'Boulder';
      if ((k === 'tare' || k === 'gross') && !netTouched) {
        const t = parseFloat(n.tare), g = parseFloat(n.gross);
        n.net = Number.isFinite(t) && Number.isFinite(g) ? (g - t).toFixed(3) : '';
      }
      return n;
    });
    if (k === 'net') setNetTouched(v !== '');
  }

  function edit(r) {
    setForm({ id: r.id, date: r.date, flow: r.flow, rst: r.rst, vehicle: r.vehicle, party: r.party, material: r.material || 'Other',
      tare: r.tare ?? '', gross: r.gross ?? '', net: r.net ?? '', note: r.note || '', unclear: r.unclear || '' });
    setNetTouched(true);
    setMsg({ kind: 'info', text: `Editing RST ${r.rst}. Save replaces it.` });
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function clear() { setForm(emptyForm()); setNetTouched(false); setMsg(null); }

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    const body = { ...form, party: form.party || (form.flow === 'Dispatch' ? '' : 'Internal (hopper)') };
    const r = await fetch(form.id ? `/api/entries/${encodeURIComponent(form.id)}` : '/api/entries', {
      method: form.id ? 'PUT' : 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r || !r.ok) { setMsg({ kind: 'bad', text: j.error || 'That wasn’t saved. Check your connection and try again.' }); return; }
    setForm(emptyForm()); setNetTouched(false);
    setMsg({ kind: 'ok', text: `Saved RST ${j.rst}.` });
    load();
  }

  async function remove(r) {
    if (armed !== r.id) { setArmed(r.id); return; }
    setArmed('');
    const res = await fetch(`/api/entries/${encodeURIComponent(r.id)}`, { method: 'DELETE' }).catch(() => null);
    if (!res || !res.ok) setMsg({ kind: 'bad', text: `RST ${r.rst} was not deleted.` });
    load();
  }

  async function logout() {
    await fetch('/api/logout', { method: 'POST' });
    window.location.href = '/login';
  }

  return (
    <main className="wb">
      <header className="top">
        <div>
          <h1>Weighbridge tracker</h1>
          {latest ? (
            <p className="lead">On <b>{dayLabel(latest.day)}</b>, <b>{t3(latest.dispatch)} t</b> left the gate in <b>{latest.trips}</b> dispatch trips, and <b>{t3(latest.hopper)} t</b> of boulder went to the hopper.</p>
          ) : (
            <p className="lead">{entries ? 'No completed weighings yet. Add the first one below.' : loadErr ? '' : 'Loading entries…'}</p>
          )}
          <p className="sub">All weights in tonnes. Data runs from 1 Dec 2026 to yesterday; today&apos;s entries show here from tomorrow.</p>
        </div>
        <button className="btn ghost" onClick={logout}>Sign out</button>
      </header>
      {loadErr && <p className="msg bad">Entries could not load: {loadErr}</p>}

      <div className="bar">
        <label className="range">From
          <input type="date" value={from} min={MIN_DATE} max={to}
            onChange={(e) => e.target.value && setFrom(clampDate(e.target.value, MIN_DATE, to))} />
        </label>
        <label className="range">To
          <input type="date" value={to} min={from} max={maxDate}
            onChange={(e) => e.target.value && setTo(clampDate(e.target.value, from, maxDate))} />
        </label>
        <button className="chip" onClick={() => { setFrom(maxDate); setTo(maxDate); }} aria-pressed={from === maxDate && to === maxDate}>Yesterday</button>
        <button className="chip" onClick={() => { setFrom(MIN_DATE); setTo(maxDate); }} aria-pressed={from === MIN_DATE && to === maxDate}>All days</button>
        <select value={flow} onChange={(e) => setFlow(e.target.value)} aria-label="Movement type">
          <option value="">All movements</option>
          {FLOWS.map((f) => <option key={f} value={f}>{f === 'Dispatch' ? 'Dispatch only' : f}</option>)}
        </select>
      </div>

      <div className="tiles">
        <Tile k="Dispatched (net)" v={t3(sum(disp))} u="t" />
        <Tile k="Dispatch trips" v={disp.length} />
        <Tile k="To hopper (net)" v={t3(sum(hop))} u="t" />
        <Tile k="Hopper trips" v={hop.length} />
        {plant.length > 0 && <Tile k="To plant stock (net)" v={t3(sum(plant))} u="t" />}
        <Tile k="Rows to check" v={toCheck} warn />
      </div>

      <section className="card">
        <h2>Net tonnes by day</h2>
        <div className="legend">{SERIES.map((s) => <span key={s.key}><i style={{ background: s.color }} />{s.label}</span>)}</div>
        <DayChart data={byDay} />
      </section>

      <div className="two">
        <section className="card"><h2>Dispatch by party</h2><Bars data={byParty} color="var(--c0)" /></section>
        <section className="card">
          <h2>Net by size</h2><Bars data={bySize} color="var(--c2)" />
          <h2 className="gap">Busiest vehicles</h2><Bars data={byVehicle} color="var(--c3)" />
        </section>
      </div>

      {photoReading && <PhotoScan existing={all} onSaved={load} />}

      <section className="card" ref={formRef}>
        <h2>{form.id ? 'Edit entry' : photoReading ? 'Or add one entry by hand' : 'Add a weighbridge entry'}</h2>
        <p className="sub">Net fills itself as gross minus tare. Type over it if the slip says something else; the row is then flagged to check.</p>
        <form className="form" onSubmit={save} autoComplete="off">
          <label>Date<input type="date" value={form.date} onChange={(e) => setField('date', e.target.value)} required /></label>
          <label>Movement<select value={form.flow} onChange={(e) => setField('flow', e.target.value)}>{FLOWS.map((f) => <option key={f}>{f}</option>)}</select></label>
          <label>RST no.<input value={form.rst} onChange={(e) => setField('rst', e.target.value)} inputMode="numeric" required /></label>
          <label>Vehicle no.<input value={form.vehicle} onChange={(e) => setField('vehicle', e.target.value)} list="veh" placeholder="JH05BD-6820" required /></label>
          <label>Party<input value={form.party} onChange={(e) => setField('party', e.target.value)} list="party" placeholder="Dhiraj Singh" /></label>
          <label>Size<select value={form.material} onChange={(e) => setField('material', e.target.value)}>{SIZES.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label>Tare (t)<input type="number" step="0.001" min="0" inputMode="decimal" value={form.tare} onChange={(e) => setField('tare', e.target.value)} /></label>
          <label>Gross (t)<input type="number" step="0.001" min="0" inputMode="decimal" value={form.gross} onChange={(e) => setField('gross', e.target.value)} /></label>
          <label>Net (t)<input type="number" step="0.001" min="0" inputMode="decimal" value={form.net} onChange={(e) => setField('net', e.target.value)} /></label>
          <label className="wide">Note<input value={form.note} onChange={(e) => setField('note', e.target.value)} placeholder="Optional" /></label>
          <div className="actions">
            <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : form.id ? 'Save changes' : 'Save entry'}</button>
            <button type="button" className="btn" onClick={clear}>Clear</button>
            {msg && <p className={`msg ${msg.kind}`}>{msg.text}</p>}
          </div>
          <datalist id="veh">{vehicles.map((v) => <option key={v} value={v} />)}</datalist>
          <datalist id="party">{parties.map((v) => <option key={v} value={v} />)}</datalist>
        </form>
      </section>

      <section>
        <h2>Entry log</h2>
        <div className="bar">
          <input className="search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search vehicle, party, RST" aria-label="Search entries" />
          <label className="check"><input type="checkbox" checked={onlyCheck} onChange={(e) => setOnlyCheck(e.target.checked)} /> Only rows to check</label>
          <span className="sub">{log.length} rows</span>
        </div>
        <div className="scroll">
          <table>
            <thead><tr>
              <th>Date</th><th>RST</th><th>Movement</th><th>Vehicle</th><th>Party</th><th>Size</th>
              <th className="num">Tare</th><th className="num">Gross</th><th className="num">Net (written)</th><th className="num">Gross − tare</th>
              <th>Check</th><th>Why</th><th />
            </tr></thead>
            <tbody>
              {log.map((r) => (
                <tr key={r.id} className={`st-${r.status}`}>
                  <td>{dayLabel(r.date)}</td><td>{r.rst}</td><td>{r.flow.replace(' to hopper', ' → hopper').replace(' to plant stock', ' → plant stock')}</td>
                  <td>{r.vehicle}</td><td>{r.party}</td><td>{r.material}</td>
                  <td className="num">{t3(r.tare)}</td><td className="num">{t3(r.gross)}</td><td className="num">{t3(r.net)}</td><td className="num">{t3(r.calcNet)}</td>
                  <td><span className={`pill ${r.status}`}>{r.status}</span></td>
                  <td><div className="why">{r.why}</div></td>
                  <td>
                    <button className="mini" onClick={() => edit(r)}>Edit</button>
                    <button className="mini" onClick={() => remove(r)}>{armed === r.id ? 'Sure?' : 'Delete'}</button>
                  </td>
                </tr>
              ))}
              {entries && !log.length && <tr><td colSpan={13} className="sub">No entries match.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

function Tile({ k, v, u, warn }) {
  return (
    <div className={`card tile${warn ? ' warn' : ''}`}>
      <div className="k">{k}</div>
      <div className="v">{v}{u && <span className="u">{u}</span>}</div>
    </div>
  );
}

function Bars({ data, color }) {
  if (!data.length) return <p className="sub">Nothing for this filter.</p>;
  const max = Math.max(...data.map((d) => d.net)) || 1;
  return (
    <div className="bars">
      {data.map((d) => (
        <div className="brow" key={d.name}>
          <span className="n" title={d.name}>{d.name}</span>
          <span className="t"><b style={{ width: `${(d.net / max) * 100}%`, background: color }} /></span>
          <span className="x">{t3(d.net)}<small> t · {d.trips}</small></span>
        </div>
      ))}
    </div>
  );
}

function DayChart({ data }) {
  const box = useRef(null);
  const [w, setW] = useState(600);
  const [tip, setTip] = useState(null);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, e.contentRect.width)));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  if (!data.length) return <div ref={box} className="fig"><p className="sub">No data for this filter.</p></div>;
  const h = 300, m = { t: 24, r: 8, b: 28, l: 44 };
  const tot = (d) => SERIES.reduce((a, s) => a + d[s.key], 0);
  const maxRaw = Math.max(...data.map(tot)) || 1;
  const rawStep = maxRaw / 5, p10 = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const stepY = [1, 2, 5, 10].map((x) => x * p10).find((s) => s >= rawStep);
  const max = Math.ceil(maxRaw / stepY) * stepY;
  const y = (v) => h - m.b - (v / max) * (h - m.t - m.b);
  const ticks = []; for (let v = 0; v <= max + 1e-9; v += stepY) ticks.push(v);
  const step = (w - m.l - m.r) / data.length;
  const bw = Math.min(90, step * 0.62);
  return (
    <div ref={box} className="fig" onPointerLeave={() => setTip(null)}>
      <svg width={w} height={h} role="img" aria-label="Stacked bars of net tonnes per day by size and hopper transfer">
        {ticks.map((v) => (
          <g key={v}>
            <line x1={m.l} x2={w - m.r} y1={y(v)} y2={y(v)} className="grid" />
            <text x={m.l - 6} y={y(v) + 4} textAnchor="end">{v.toLocaleString('en-IN')}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = m.l + step * i + (step - bw) / 2;
          let acc = 0;
          return (
            <g key={d.date}>
              {SERIES.map((s) => {
                const y0 = y(acc), y1 = y(acc + d[s.key]); acc += d[s.key];
                return d[s.key] ? <rect key={s.key} x={x} width={bw} y={y1} height={Math.max(0, y0 - y1)} style={{ fill: s.color }} /> : null;
              })}
              {tot(d) > 0 && <text x={x + bw / 2} y={y(tot(d)) - 6} textAnchor="middle" className="val">{t3(tot(d))}</text>}
              <text x={x + bw / 2} y={h - 8} textAnchor="middle">{dayLabel(d.date, false)}</text>
              <rect x={m.l + step * i} width={step} y={m.t} height={h - m.t - m.b} fill="transparent"
                onPointerMove={(e) => { const b = box.current.getBoundingClientRect(); setTip({ d, x: e.clientX - b.left, y: e.clientY - b.top }); }} />
            </g>
          );
        })}
      </svg>
      {tip && (
        <div className="tip" style={{ left: Math.min(tip.x + 12, w - 200), top: Math.max(0, tip.y - 50) }}>
          <div><b>{dayLabel(tip.d.date)}</b></div>
          {SERIES.filter((s) => tip.d[s.key]).map((s) => <div key={s.key}>{s.label}: {t3(tip.d[s.key])} t</div>)}
          <div>{tip.d.trips} trips</div>
        </div>
      )}
    </div>
  );
}
