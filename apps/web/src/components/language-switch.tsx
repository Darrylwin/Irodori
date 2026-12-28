'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Locale } from '@/i18n/locales';

type Props = { target: Locale; label: string; className: string };

/** Links to the current page in the other language. */
export function LanguageSwitch({ target, label, className }: Props) {
  const [, , ...rest] = usePathname().split('/');
  return (
    <Link
      href={['', target, ...rest].join('/')}
      hrefLang={target}
      lang={target}
      className={className}
    >
      {label}
    </Link>
  );
}
