import type { Locale } from '../locales';

export const releaseText: Record<
  Locale,
  { apk: string; published: string; others: string }
> = {
  fr: {
    apk: 'Télécharger l’APK {version}',
    published: 'Publiée le {date}.',
    others: 'Toutes les versions de l’application',
  },
  en: {
    apk: 'Download APK {version}',
    published: 'Released on {date}.',
    others: 'All app releases',
  },
};
