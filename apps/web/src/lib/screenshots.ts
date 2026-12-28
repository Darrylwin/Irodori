import type { StaticImageData } from 'next/image';

export const screenshotNames = [
  'welcome',
  'puzzles',
  'game',
  'invite',
  'result',
  'timelapse',
] as const;

export type ScreenshotName = (typeof screenshotNames)[number];

// Real captures only. Each one is imported here once it is in docs/screenshots.
export const screenshots: Partial<Record<ScreenshotName, StaticImageData>> = {};
