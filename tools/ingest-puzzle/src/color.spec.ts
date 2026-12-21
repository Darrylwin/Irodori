import { describe, expect, it } from 'vitest';
import { labDistanceSquared, rgbToLab, toHex } from './color.js';

describe('rgbToLab', () => {
  it('puts white at a lightness of 100 and black at 0, both without hue', () => {
    const white = rgbToLab({ r: 255, g: 255, b: 255 });
    expect(white.l).toBeCloseTo(100, 1);
    expect(white.a).toBeCloseTo(0, 1);
    expect(white.b).toBeCloseTo(0, 1);
    expect(rgbToLab({ r: 0, g: 0, b: 0 }).l).toBeCloseTo(0, 5);
  });

  it('keeps red away from green and close to itself', () => {
    const red = rgbToLab({ r: 255, g: 0, b: 0 });
    const green = rgbToLab({ r: 0, g: 255, b: 0 });
    expect(labDistanceSquared(red, red)).toBe(0);
    expect(labDistanceSquared(red, green)).toBeGreaterThan(1_000);
  });
});

describe('toHex', () => {
  it('writes uppercase #RRGGBB and clamps', () => {
    expect(toHex({ r: 255, g: 128, b: 0 })).toBe('#FF8000');
    expect(toHex({ r: 300, g: -4, b: 10.4 })).toBe('#FF000A');
  });
});
