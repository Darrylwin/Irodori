import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Demo } from '@/components/demo';
import { Download } from '@/components/download';
import { ProductStory } from '@/components/product-story';
import { Section } from '@/components/section';
import { heartBoard } from '@/demo/puzzle';
import { dictionaries } from '@/i18n/dictionaries';
import { hasLocale } from '@/i18n/locales';

export default async function Home({ params }: PageProps<'/[lang]'>) {
  const { lang } = await params;
  if (!hasLocale(lang)) {
    notFound();
  }
  const text = dictionaries[lang];
  return (
    <>
      <div className="grid items-center gap-10 py-10 lg:grid-cols-2">
        <div>
          <h1 className="mb-5 font-display text-4xl font-bold leading-tight text-balance sm:text-5xl">
            {text.hero.tagline}
          </h1>
          <p className="mb-6 max-w-lg text-lg">{text.hero.summary}</p>
          <a
            href="#download"
            className="inline-flex min-h-13 items-center rounded-control bg-accent px-6 font-semibold text-on-accent"
          >
            {text.hero.download}
          </a>
        </div>
        <Demo board={heartBoard} text={text.demo} />
      </div>
      <ProductStory text={text.story} screens={text.screens} />
      <Download locale={lang} text={text.download} />
      <Section id="built" title={text.built.title}>
        <p className="mb-3 max-w-xl">{text.built.body}</p>
        <Link
          href={`/${lang}/technique`}
          className="inline-flex min-h-11 items-center font-semibold text-link underline"
        >
          {text.built.link}
        </Link>
      </Section>
    </>
  );
}
