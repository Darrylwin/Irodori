import { describe, expect, it } from 'vitest';
import { hasLocale, negotiateLocale } from './locales';

describe('negotiateLocale', () => {
  it('matches a regional tag to its language', () => {
    expect(negotiateLocale('fr-TG,fr;q=0.9,en;q=0.8')).toBe('fr');
  });

  it('follows the quality values, not the order', () => {
    expect(negotiateLocale('fr;q=0.2, en-GB;q=0.9')).toBe('en');
  });

  it('skips unsupported and refused languages', () => {
    expect(negotiateLocale('de, en;q=0, fr;q=0.1')).toBe('fr');
  });

  it('falls back to English', () => {
    expect(negotiateLocale(null)).toBe('en');
    expect(negotiateLocale('*')).toBe('en');
  });
});

describe('hasLocale', () => {
  it('accepts only the supported languages', () => {
    expect(hasLocale('fr')).toBe(true);
    expect(hasLocale('api-docs')).toBe(false);
  });
});
