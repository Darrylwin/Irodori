export const locales = ['fr', 'en'] as const;

export type Locale = (typeof locales)[number];

const fallbackLocale: Locale = 'en';

export function hasLocale(value: string): value is Locale {
  return locales.some((locale) => locale === value);
}

/** The supported language the `Accept-Language` header ranks highest. */
export function negotiateLocale(header: string | null): Locale {
  const ranked = (header ?? '')
    .split(',')
    .map((entry) => {
      const [tag = '', ...parameters] = entry.trim().split(';');
      const quality = parameters
        .map((parameter) => parameter.trim())
        .find((parameter) => parameter.startsWith('q='));
      return {
        language: tag.toLowerCase().split('-')[0] ?? '',
        quality: quality === undefined ? 1 : Number(quality.slice(2)),
      };
    })
    .filter(({ quality }) => quality > 0)
    .sort((a, b) => b.quality - a.quality);

  for (const { language } of ranked) {
    if (hasLocale(language)) {
      return language;
    }
  }
  return fallbackLocale;
}
