'use client';
import { useState } from 'react';

export default function Login() {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErr('');
    const r = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: pw }) });
    if (r.ok) { window.location.href = '/'; return; }
    const j = await r.json().catch(() => ({}));
    setErr(j.error || 'Could not sign in.'); setBusy(false);
  }
  return (
    <main className="login">
      <form onSubmit={submit} className="card login-card">
        <h1>Weighbridge tracker</h1>
        <label>Password<input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus required /></label>
        <button className="btn primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        {err && <p className="msg bad">{err}</p>}
      </form>
    </main>
  );
}
