import { describe, expect, it } from 'vitest';
import { normalizeServerAddress } from './client.ts';

describe('the server address in the store app', () => {
  it('accepts an HTTPS address as typed, with or without https://', () => {
    expect(normalizeServerAddress('laptop.tail316347.ts.net')).toBe('https://laptop.tail316347.ts.net');
    expect(normalizeServerAddress(' https://laptop.tail316347.ts.net/ ')).toBe('https://laptop.tail316347.ts.net');
    expect(normalizeServerAddress('https://laptop.tail316347.ts.net/some/page')).toBe('https://laptop.tail316347.ts.net');
  });

  it('refuses plain HTTP, except on this device itself', () => {
    expect(normalizeServerAddress('http://192.168.1.10:3000')).toBeNull();
    expect(normalizeServerAddress('http://localhost:3100')).toBe('http://localhost:3100');
    expect(normalizeServerAddress('')).toBeNull();
    expect(normalizeServerAddress('not an address')).toBeNull();
  });
});
