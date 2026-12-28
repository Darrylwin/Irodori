import Link from 'next/link';
import type { Dictionary } from '@/i18n/dictionaries';
import { apiDocsText } from '@/i18n/dictionaries/api-docs';
import type { Locale } from '@/i18n/locales';
import { repositoryUrl } from '@/lib/links';
import { LanguageSwitch } from './language-switch';
import { Logo } from './logo';

type Props = { locale: Locale; text: Dictionary['header'] };

const linkClass =
  'inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline';

export function SiteHeader({ locale, text }: Props) {
  return (
    <header className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-8">
      <Link
        href={`/${locale}`}
        aria-label={text.home}
        className="inline-flex min-h-11 items-center gap-3"
      >
        <Logo className="size-9" />
        <span className="font-display text-xl font-bold">Irodori</span>
      </Link>
      <nav className="flex flex-wrap gap-x-6">
        <LanguageSwitch
          target={locale === 'fr' ? 'en' : 'fr'}
          label={text.otherLanguage}
          className={linkClass}
        />
        <Link href={`/${locale}/api-docs`} className={linkClass}>
          {apiDocsText[locale].navLabel}
        </Link>
        <a href={repositoryUrl} className={linkClass}>
          {text.source}
        </a>
      </nav>
    </header>
  );
}
