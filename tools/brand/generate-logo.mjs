// Generates every logo asset from one definition. No dependency: node tools/brand/generate-logo.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

const root = new URL('../../', import.meta.url);
const res = 'apps/mobile/android/app/src/main/res';

// Keep in sync with apps/mobile/lib/shared/irodori_logo.dart.
const GLYPH = ['..o..', '.....', '.rr..', '..r..', '.rrr.'];
const GAP = 0.12;
const RADIUS = 0.18;
const LIGHT = { background: '#FBF7F0', '.': '#EFE7DA', o: '#E9A23B', r: '#C8401F' };
const DARK = { background: '#1F1B16', '.': '#3A342C', o: '#E9A23B', r: '#C8401F' };

const round = (value) => Number(value.toFixed(3));

function cells(x, y, side, colors, { filledOnly = false } = {}) {
  const cell = side / (GLYPH.length + (GLYPH.length - 1) * GAP);
  const step = cell * (1 + GAP);
  return GLYPH.flatMap((line, row) =>
    [...line].flatMap((key, column) =>
      filledOnly && key === '.'
        ? []
        : [
            {
              x: x + column * step,
              y: y + row * step,
              size: cell,
              radius: cell * RADIUS,
              color: colors[key],
            },
          ],
    ),
  );
}

const square = (size, radius, color) => ({ x: 0, y: 0, size, radius, color });

/** Full icon on a 108 unit canvas, for legacy launchers and previews. */
const icon = (colors, radius) => [
  square(108, radius, colors.background),
  ...cells(18, 18, 72, colors),
];

function png(shapes, pixels) {
  const samples = 4;
  const wide = pixels * samples;
  const scale = wide / 108;
  const canvas = Buffer.alloc(wide * wide * 4);
  for (const shape of shapes) {
    const rgb = [1, 3, 5].map((i) => parseInt(shape.color.slice(i, i + 2), 16));
    const left = shape.x * scale;
    const top = shape.y * scale;
    const size = shape.size * scale;
    const radius = shape.radius * scale;
    for (let y = Math.floor(top); y < Math.min(wide, Math.ceil(top + size)); y++) {
      for (let x = Math.floor(left); x < Math.min(wide, Math.ceil(left + size)); x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        if (px < left || py < top || px > left + size || py > top + size) continue;
        const dx = Math.max(left + radius - px, px - (left + size - radius), 0);
        const dy = Math.max(top + radius - py, py - (top + size - radius), 0);
        if (dx * dx + dy * dy > radius * radius) continue;
        canvas.set([...rgb, 255], (y * wide + x) * 4);
      }
    }
  }
  const rows = Buffer.alloc(pixels * (pixels * 4 + 1));
  for (let y = 0; y < pixels; y++) {
    for (let x = 0; x < pixels; x++) {
      const sum = [0, 0, 0];
      let covered = 0;
      for (let j = 0; j < samples; j++) {
        for (let i = 0; i < samples; i++) {
          const at = ((y * samples + j) * wide + x * samples + i) * 4;
          if (canvas[at + 3] === 0) continue;
          covered++;
          for (let c = 0; c < 3; c++) sum[c] += canvas[at + c];
        }
      }
      const at = y * (pixels * 4 + 1) + 1 + x * 4;
      if (covered > 0) {
        for (let c = 0; c < 3; c++) rows[at + c] = Math.round(sum[c] / covered);
        rows[at + 3] = Math.round((covered / (samples * samples)) * 255);
      }
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(pixels, 0);
  header.writeUInt32BE(pixels, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const svgRects = (shapes) =>
  shapes
    .map(
      (s) =>
        `<rect x="${round(s.x)}" y="${round(s.y)}" width="${round(s.size)}" height="${round(s.size)}" rx="${round(s.radius)}" fill="${s.color}"/>`,
    )
    .join('\n');

const svg = (width, height, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">\n${body}\n</svg>\n`;

function vector(shapes) {
  const paths = shapes.map(({ x, y, size, radius: r, color }) => {
    const side = round(size - 2 * r);
    const c = round(r);
    const d =
      `M${round(x + r)},${round(y)}h${side}a${c},${c} 0 0 1 ${c},${c}` +
      `v${side}a${c},${c} 0 0 1 -${c},${c}h-${side}a${c},${c} 0 0 1 -${c},-${c}` +
      `v-${side}a${c},${c} 0 0 1 ${c},-${c}z`;
    return `  <path android:fillColor="${color}" android:pathData="${d}" />`;
  });
  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
  android:width="108dp"
  android:height="108dp"
  android:viewportWidth="108"
  android:viewportHeight="108">
${paths.join('\n')}
</vector>
`;
}

function write(path, content) {
  const file = fileURLToPath(new URL(path, root));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
  console.log(path);
}

for (const [density, pixels] of Object.entries({
  mdpi: 48,
  hdpi: 72,
  xhdpi: 96,
  xxhdpi: 144,
  xxxhdpi: 192,
})) {
  write(`${res}/mipmap-${density}/ic_launcher.png`, png(icon(LIGHT, 24), pixels));
}

// Adaptive icon: the grid (46 units) stays inside the safe zone of the masks.
write(`${res}/drawable/ic_launcher_foreground.xml`, vector(cells(31, 31, 46, LIGHT)));
write(
  `${res}/drawable/ic_launcher_monochrome.xml`,
  vector(cells(31, 31, 46, { o: '#000000', r: '#000000' }, { filledOnly: true })),
);
write(
  `${res}/mipmap-anydpi-v26/ic_launcher.xml`,
  `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@color/irodori_icon_background" />
  <foreground android:drawable="@drawable/ic_launcher_foreground" />
  <monochrome android:drawable="@drawable/ic_launcher_monochrome" />
</adaptive-icon>
`,
);

write('docs/design/logo/symbole.svg', svg(108, 108, svgRects(cells(0, 0, 108, LIGHT))));
write('docs/design/logo/icone-512.png', png(icon(LIGHT, 0), 512));

const tile = (colors, x, y, size) =>
  `<g transform="translate(${x} ${y}) scale(${round(size / 108)})">\n${svgRects(icon(colors, 24))}\n</g>`;
write(
  'docs/design/logo/apercu.svg',
  svg(
    640,
    360,
    [
      '<rect width="640" height="360" fill="#FFFFFF"/>',
      tile(LIGHT, 40, 40, 192),
      tile(DARK, 272, 40, 192),
      ...[96, 48, 32, 24].map((size, i) => tile(LIGHT, 40 + i * 128, 264, size)),
    ].join('\n'),
  ),
);
