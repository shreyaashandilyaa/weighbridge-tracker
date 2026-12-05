import { NextResponse } from 'next/server';
import { isAuthed } from '@/lib/auth';

export async function middleware(req) {
  const { pathname } = req.nextUrl;
  // /api/import checks its own token instead of the login cookie.
  if (pathname === '/login' || pathname.startsWith('/api/login') || pathname === '/api/import') return NextResponse.next();
  if (await isAuthed(req)) return NextResponse.next();
  if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = '/login';
  url.search = '';
  return NextResponse.redirect(url);
}

export const config = { matcher: ['/((?!_next/|favicon.ico).*)'] };
