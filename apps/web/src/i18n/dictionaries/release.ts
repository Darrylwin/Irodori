import type { Locale } from '../locales';

export const releaseText: Record<
  Locale,
  { apk: string; published: string; others: string }
> = {
  fr: {
    apk: 'Télécharger l’APK {version}',
    published: 'Publiée le {date}, pour les téléphones 64 bits (arm64).',
    others: 'Autres architectures et versions',
  },
  en: {
    apk: 'Download APK {version}',
    published: 'Released on {date}, for 64 bit phones (arm64).',
    others: 'Other architectures and releases',
  },
};
