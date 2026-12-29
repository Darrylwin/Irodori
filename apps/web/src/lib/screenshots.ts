import type { StaticImageData } from 'next/image';
import game from '../../../../docs/screenshots/welcome.png';
import invite from '../../../../docs/screenshots/invite.png';
import puzzles from '../../../../docs/screenshots/puzzles.png';
import result from '../../../../docs/screenshots/result.png';
import timelapse from '../../../../docs/screenshots/timelapse.png';
import welcome from '../../../../docs/screenshots/welcome.png';

export const screenshotNames = [
  'welcome',
  'puzzles',
  'game',
  'invite',
  'result',
  'timelapse',
] as const;

export type ScreenshotName = (typeof screenshotNames)[number];

// Real captures only.
export const screenshots: Partial<Record<ScreenshotName, StaticImageData>> = {
  welcome,
  puzzles,
  game,
  invite,
  result,
  timelapse,
};
