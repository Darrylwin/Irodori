import { NextResponse, type NextRequest } from 'next/server';
import { hasLocale, negotiateLocale } from './i18n/locales';

/** Sends a path without language prefix to the visitor's language. */
export function proxy(request: NextRequest): NextResponse | undefined {
  const { pathname } = request.nextUrl;
  if (hasLocale(pathname.split('/')[1] ?? '')) {
    return undefined;
  }
  const url = request.nextUrl.clone();
  const locale = negotiateLocale(request.headers.get('accept-language'));
  url.pathname = `/${locale}${pathname === '/' ? '' : pathname}`;
  const response = NextResponse.redirect(url);
  response.headers.set('Vary', 'Accept-Language');
  return response;
}

export const config = {
  // Skips Next.js internals, files (they have an extension) and invite links,
  // whose path the application expects unchanged.
  matcher: ['/((?!_next|i/|.*\\..*).*)'],
};
