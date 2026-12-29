import { describe, expect, it } from 'vitest';
import assetLinks from '../../public/.well-known/assetlinks.json';
import { appInviteLink } from './invite';

describe('appInviteLink', () => {
  it('builds the application link of a valid token', () => {
    expect(appInviteLink('Ab_9-z')).toBe('irodori://i/Ab_9-z');
  });

  it('rejects any other value', () => {
    for (const value of ['', 'a b', 'a/b', 'a?x=1', 'é', 'a'.repeat(65)]) {
      expect(appInviteLink(value)).toBeNull();
    }
  });
});

describe('assetlinks.json', () => {
  it('declares the application with a SHA-256 fingerprint', () => {
    const target = assetLinks[0]?.target;
    expect(target?.package_name).toBe('com.darcode.irodori');
    expect(target?.sha256_cert_fingerprints[0]).toMatch(
      /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/,
    );
  });
});
