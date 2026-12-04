// Shared-password login. The cookie holds an HMAC of a fixed label keyed by APP_PASSWORD,
// so changing the password signs everyone out. Works in both Edge middleware and Node routes.
export const COOKIE = 'wb_session';

export async function sessionToken() {
  const secret = process.env.APP_PASSWORD || '';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('weighbridge-session-v1'));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function isAuthed(req) {
  if (!process.env.APP_PASSWORD) return false;
  const v = req.cookies.get(COOKIE)?.value;
  return !!v && v === (await sessionToken());
}
