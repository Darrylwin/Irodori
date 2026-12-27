import type { Locale } from '../locales';
import { en } from './en';
import { fr, type Dictionary } from './fr';

export type { Dictionary };

export const dictionaries: Record<Locale, Dictionary> = { fr, en };
