import type { Dictionary } from '@/i18n/dictionaries';
import { releaseText } from '@/i18n/dictionaries/release';
import type { Locale } from '@/i18n/locales';
import { latestMobileRelease } from '@/lib/latest-release';
import { mobileReleasesUrl } from '@/lib/links';
import { Section } from './section';

type Props = { locale: Locale; text: Dictionary['download'] };

const buttonClass =
  'inline-flex min-h-13 items-center rounded-control bg-accent px-6 font-semibold text-on-accent';

export async function Download({ locale, text }: Props) {
  const release = await latestMobileRelease();
  const labels = releaseText[locale];
  return (
    <Section id="download" title={text.title}>
      <p className="mb-4 max-w-xl">{text.body}</p>
      {release ? (
        <>
          <a href={release.apkUrl} className={buttonClass}>
            {labels.apk.replace('{version}', release.version)}
          </a>
          <p className="mt-3">
            {labels.published.replace(
              '{date}',
              new Intl.DateTimeFormat(locale, {
                dateStyle: 'long',
                timeZone: 'UTC',
              }).format(new Date(release.publishedAt)),
            )}{' '}
            <a href={mobileReleasesUrl} className="text-link underline">
              {labels.others}
            </a>
          </p>
        </>
      ) : (
        <a href={mobileReleasesUrl} className={buttonClass}>
          {text.button}
        </a>
      )}
      <p className="mt-4 text-sm text-muted">{text.license}</p>
    </Section>
  );
}
