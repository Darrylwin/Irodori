import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { negotiateLocale } from '@/i18n/locales';
import { fontVariables } from '../fonts';
import '../globals.css';

export default async function InviteLayout({
  children,
}: {
  children: ReactNode;
}) {
  const locale = negotiateLocale((await headers()).get('accept-language'));
  return (
    <html lang={locale} className={fontVariables}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
