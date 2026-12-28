import { describe, expect, it } from 'vitest';
import { pickMobileRelease } from './release';

function release(tag: string, extra: object = {}) {
  return {
    tag_name: tag,
    draft: false,
    prerelease: false,
    published_at: '2026-12-01T10:00:00Z',
    assets: [{ name: `${tag}.apk`, browser_download_url: `https://x/${tag}` }],
    ...extra,
  };
}

describe('pickMobileRelease', () => {
  it('ignores the releases of the other components', () => {
    const body = [release('api-v9.0.0'), release('mobile-v0.1.0')];
    expect(pickMobileRelease(body)?.version).toBe('0.1.0');
  });

  it('compares versions as numbers, whatever the order', () => {
    const body = [release('mobile-v0.10.0'), release('mobile-v0.9.0')];
    expect(pickMobileRelease(body)?.version).toBe('0.10.0');
  });

  it('skips drafts, prereleases and releases without APK', () => {
    const body = [
      release('mobile-v3.0.0', { draft: true }),
      release('mobile-v2.0.0', { prerelease: true }),
      release('mobile-v1.0.0', { assets: [] }),
    ];
    expect(pickMobileRelease(body)).toBeNull();
  });

  it('rejects an unexpected answer', () => {
    expect(pickMobileRelease({ message: 'API rate limit' })).toBeNull();
  });
});
