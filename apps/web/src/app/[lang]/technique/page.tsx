import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Limits } from '@/components/limits';
import { UnderTheHood } from '@/components/under-the-hood';
import { dictionaries } from '@/i18n/dictionaries';
import { apiDocsText } from '@/i18n/dictionaries/api-docs';
import { hasLocale } from '@/i18n/locales';
import { repositoryUrl } from '@/lib/links';

type Props = PageProps<'/[lang]/technique'>;

const linkClass =
  'inline-flex min-h-11 items-center font-semibold text-link underline';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  return hasLocale(lang)
    ? { title: `${dictionaries[lang].technical.title} · Irodori` }
    : {};
}

export default async function Technique({ params }: Props) {
  const { lang } = await params;
  if (!hasLocale(lang)) {
    notFound();
  }
  const text = dictionaries[lang];
  return (
    <>
      <div className="py-10">
        <h1 className="mb-4 font-display text-4xl font-bold">
          {text.technical.title}
        </h1>
        <p className="mb-3 max-w-2xl text-lg">{text.technical.intro}</p>
        <div className="flex flex-wrap gap-6">
          <a href={repositoryUrl} className={linkClass}>
            {text.header.source}
          </a>
          <Link href={`/${lang}/api-docs`} className={linkClass}>
            {apiDocsText[lang].title}
          </Link>
        </div>
      </div>
      <UnderTheHood text={text.hood} />
      <Limits text={text.limits} />
    </>
  );
}
