import { ImageResponse } from 'next/og';
import { dictionaries } from '@/i18n/dictionaries';
import { hasLocale } from '@/i18n/locales';

export const alt = 'Irodori';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

// Same drawing as the application logo.
const glyph = ['..o..', '.....', '.rr..', '..r..', '.rrr.'];
const fills: Record<string, string> = {
  o: '#e9a23b',
  r: '#c8401f',
  '.': '#efe7da',
};

export default async function Image({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const { hero } = dictionaries[hasLocale(lang) ? lang : 'en'];
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        gap: 72,
        padding: 80,
        background: '#fbf7f0',
        color: '#1f1b16',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {glyph.map((line, row) => (
          <div key={row} style={{ display: 'flex', gap: 8 }}>
            {Array.from(line, (key, column) => (
              <div
                key={column}
                style={{
                  width: 60,
                  height: 60,
                  borderRadius: 11,
                  background: fills[key],
                }}
              />
            ))}
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
        <div style={{ display: 'flex', fontSize: 88 }}>Irodori</div>
        <div style={{ display: 'flex', fontSize: 38, marginTop: 24 }}>
          {hero.tagline}
        </div>
      </div>
    </div>,
    size,
  );
}
