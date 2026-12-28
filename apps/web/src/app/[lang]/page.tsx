import { notFound } from 'next/navigation';
import { Demo } from '@/components/demo';
import { Download } from '@/components/download';
import { HowToPlay } from '@/components/how-to-play';
import { Limits } from '@/components/limits';
import { ScreenshotList } from '@/components/screenshot-list';
import { UnderTheHood } from '@/components/under-the-hood';
import { heartBoard } from '@/demo/puzzle';
import { dictionaries } from '@/i18n/dictionaries';
import { hasLocale } from '@/i18n/locales';
import { repositoryUrl } from '@/lib/links';

const ctaClass =
  'inline-flex min-h-13 items-center rounded-control px-6 font-semibold';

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
          <div className="flex flex-wrap gap-3">
            <a
              href="#download"
              className={`${ctaClass} bg-accent text-on-accent`}
            >
              {text.hero.download}
            </a>
            <a
              href={repositoryUrl}
              className={`${ctaClass} border border-field-border`}
            >
              {text.header.source}
            </a>
          </div>
        </div>
        <Demo board={heartBoard} text={text.demo} />
      </div>
      <HowToPlay text={text.play} />
      <ScreenshotList text={text.screens} />
      <UnderTheHood text={text.hood} />
      <Limits text={text.limits} />
      <Download locale={lang} text={text.download} />
    </>
  );
}
