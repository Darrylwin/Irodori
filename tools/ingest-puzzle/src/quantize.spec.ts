import { describe, expect, it } from 'vitest';
import { quantize, type WeightedColor } from './quantize.js';

const colors: WeightedColor[] = [
  { rgb: { r: 255, g: 0, b: 0 }, count: 50 },
  { rgb: { r: 250, g: 10, b: 10 }, count: 10 },
  { rgb: { r: 0, g: 0, b: 255 }, count: 40 },
  { rgb: { r: 10, g: 10, b: 250 }, count: 5 },
];

describe('quantize', () => {
  it('groups close colors and keeps distant ones apart', () => {
    const palette = quantize(colors, 2);
    expect(palette.colors).toHaveLength(2);
    const red = palette.nearest({ r: 255, g: 0, b: 0 });
    const blue = palette.nearest({ r: 0, g: 0, b: 255 });
    expect(red).not.toBe(blue);
    expect(palette.nearest({ r: 250, g: 10, b: 10 })).toBe(red);
    expect(palette.nearest({ r: 10, g: 10, b: 250 })).toBe(blue);
  });

  it('keeps every distinct color when there are fewer than k', () => {
    const palette = quantize(colors, 10);
    expect(palette.colors).toHaveLength(4);
  });

  it('gives the same palette for the same input', () => {
    expect(quantize(colors, 2).colors).toEqual(quantize(colors, 2).colors);
    expect(quantize([...colors].reverse(), 2).colors).toEqual(
      quantize(colors, 2).colors,
    );
  });

  it('refuses an empty image and a bad k', () => {
    expect(() => quantize([], 2)).toThrow(/no color/);
    expect(() => quantize(colors, 0)).toThrow(RangeError);
  });
});
