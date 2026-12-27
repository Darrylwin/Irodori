// Generates every logo asset from one definition. No dependency: node tools/brand/generate-logo.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

const root = new URL('../../', import.meta.url);
const out = 'apps/mobile/assets/brand';

// Keep in sync with apps/mobile/lib/shared/irodori_logo.dart.
const GLYPH = ['..o..', '.....', '.rr..', '..r..', '.rrr.'];
const GAP = 0.12;
const RADIUS = 0.18;
const LIGHT = { background: '#FBF7F0', '.': '#EFE7DA', o: '#E9A23B', r: '#C8401F' };
const DARK = { background: '#1F1B16', '.': '#3A342C', o: '#E9A23B', r: '#C8401F' };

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

/** Full icon on a 108 unit canvas. */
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
    const buffer = Buffer.alloc(body.length + 8);
    buffer.writeUInt32BE(data.length, 0);
    body.copy(buffer, 4);
    buffer.writeUInt32BE(crc32(body), body.length + 4);
    return buffer;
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

function write(path, content) {
  const file = fileURLToPath(new URL(path, root));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
  console.log(path);
}

const MONO = { o: '#000000', r: '#000000' };
// Android 12 crops the splash image to a circle: the grid must fit inside it.
const centered = (side, colors, options) =>
  cells((108 - side) / 2, (108 - side) / 2, side, colors, options);

write(`${out}/icon.png`, png(icon(LIGHT, 24), 1024));
write(`${out}/icon_ios.png`, png(icon(LIGHT, 0), 1024));
write(`${out}/icon_foreground.png`, png(centered(46, LIGHT), 1024));
write(`${out}/icon_monochrome.png`, png(centered(46, MONO, { filledOnly: true }), 1024));
write(`${out}/splash.png`, png(centered(108, LIGHT), 512));
write(`${out}/splash_dark.png`, png(centered(108, DARK), 512));
write(`${out}/splash_android12.png`, png(centered(48, LIGHT), 1152));
write(`${out}/splash_android12_dark.png`, png(centered(48, DARK), 1152));
write('docs/design/logo/icone-512.png', png(icon(LIGHT, 0), 512));
