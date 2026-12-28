import { describe, expect, it } from 'vitest';
import { pickMobileRelease } from './release';

function asset(name: string) {
  return { name, browser_download_url: `https://x/${name}` };
}

function release(tag: string, extra: object = {}) {
  return {
    tag_name: tag,
    draft: false,
    prerelease: false,
    published_at: '2026-12-01T10:00:00Z',
    assets: [asset(`${tag}.apk`)],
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

  it('prefers the arm64 APK among the architectures', () => {
    const assets = [
      asset('SHA256SUMS'),
      asset('app-armeabi-v7a.apk'),
      asset('app-arm64-v8a.apk'),
      asset('app-x86_64.apk'),
    ];
    const body = [release('mobile-v1.0.0', { assets })];
    expect(pickMobileRelease(body)?.apkUrl).toBe('https://x/app-arm64-v8a.apk');
  });

  it('skips drafts, prereleases and releases without a suitable APK', () => {
    const body = [
      release('mobile-v3.0.0', { draft: true }),
      release('mobile-v2.0.0', { prerelease: true }),
      release('mobile-v1.0.0', { assets: [asset('app-x86_64.apk')] }),
    ];
    expect(pickMobileRelease(body)).toBeNull();
  });

  it('rejects an unexpected answer', () => {
    expect(pickMobileRelease({ message: 'API rate limit' })).toBeNull();
  });
});
