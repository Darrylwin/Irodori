import { PHASE_PRODUCTION_BUILD } from 'next/constants';
import { repository } from './links';
import { pickMobileRelease, type MobileRelease } from './release';

const url = `https://api.github.com/repos/${repository}/releases?per_page=100`;

export async function latestMobileRelease(): Promise<MobileRelease | null> {
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/vnd.github+json' },
      next: { revalidate: 3600 },
    });
    if (!response.ok) {
      throw new Error(`GitHub answered ${response.status}`);
    }
    return pickMobileRelease(await response.json());
  } catch (error) {
    // While revalidating, throwing keeps the last page that was generated.
    // A build or a development server falls back to the releases page.
    if (
      process.env.NODE_ENV === 'production' &&
      process.env.NEXT_PHASE !== PHASE_PRODUCTION_BUILD
    ) {
      throw error;
    }
    return null;
  }
}
