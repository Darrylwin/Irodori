import { notFound } from 'next/navigation';
import { dictionaries } from '@/i18n/dictionaries';
import { hasLocale } from '@/i18n/locales';

export default async function Home({ params }: PageProps<'/[lang]'>) {
  const { lang } = await params;
  if (!hasLocale(lang)) {
    notFound();
  }
  const { hero } = dictionaries[lang];
  return (
    <h1 className="max-w-2xl py-16 font-display text-4xl font-bold leading-tight text-balance sm:text-5xl">
      {hero.tagline}
    </h1>
  );
}
