export type MobileRelease = {
  version: string;
  publishedAt: string;
  apkUrl: string;
};

const mobileTag = /^mobile-v(\d+)\.(\d+)\.(\d+)$/;
const otherAbi = /armeabi-v7a|x86/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** The arm64 APK, or else a universal one. */
function apkUrl(assets: unknown): string | undefined {
  if (!Array.isArray(assets)) return undefined;
  const apks = (assets as unknown[]).flatMap((asset) => {
    if (!isRecord(asset)) return [];
    const { name, browser_download_url: url } = asset;
    return typeof name === 'string' &&
      name.endsWith('.apk') &&
      typeof url === 'string'
      ? [{ name, url }]
      : [];
  });
  const chosen =
    apks.find((apk) => apk.name.includes('arm64-v8a')) ??
    apks.find((apk) => !otherAbi.test(apk.name));
  return chosen?.url;
}

/** The highest published mobile version that has a suitable APK. */
export function pickMobileRelease(body: unknown): MobileRelease | null {
  if (!Array.isArray(body)) return null;
  let best: { parts: number[]; release: MobileRelease } | null = null;

  for (const item of body as unknown[]) {
    if (!isRecord(item) || item.draft === true || item.prerelease === true) {
      continue;
    }
    const match =
      typeof item.tag_name === 'string' ? mobileTag.exec(item.tag_name) : null;
    const url = apkUrl(item.assets);
    if (!match || !url || typeof item.published_at !== 'string') continue;

    const parts = match.slice(1).map(Number);
    if (!best || isHigher(parts, best.parts)) {
      best = {
        parts,
        release: {
          version: parts.join('.'),
          publishedAt: item.published_at,
          apkUrl: url,
        },
      };
    }
  }
  return best?.release ?? null;
}

function isHigher(left: number[], right: number[]): boolean {
  const index = left.findIndex((part, i) => part !== right[i]);
  return index >= 0 && (left[index] ?? 0) > (right[index] ?? 0);
}
