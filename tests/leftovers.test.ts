import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sampleLeftovers } from '../src/config/leftovers.ts';
import { SAMPLE_NAME } from '../src/lib/links.ts';

const sample = readFileSync(resolve(import.meta.dirname, '../folio.config.yaml'), 'utf8');
const renamed = sample.replace(`name: ${SAMPLE_NAME}`, 'name: Riley Chen');
const lineOf = (source: string, text: string) =>
  source.split('\n').findIndex((l) => l.includes(text)) + 1;

describe('sample leftovers', () => {
  it('stays quiet on the untouched sample, where the setup note already says to edit it', () => {
    expect(sampleLeftovers(sample)).toEqual([]);
  });

  it('points to each sample detail still on a page once it has a new name', () => {
    const found = sampleLeftovers(renamed);
    expect(found.map((p) => p.line)).toEqual([
      lineOf(renamed, 'instagram: https://instagram.com'),
      lineOf(renamed, 'youtube: https://youtube.com'),
      lineOf(renamed, 'github: https://github.com/rickyqc/folio'),
      lineOf(renamed, 'email: hi@example.com'),
      lineOf(renamed, 'url: https://example.com/newsletter'),
      lineOf(renamed, 'url: https://example.com/work'),
      lineOf(renamed, 'url: https://example.com/book'),
      lineOf(renamed, 'url: https://example.com/shop'),
      lineOf(renamed, 'youtube.com/watch?v=aqz-KE-bpKQ'),
      lineOf(renamed, 'open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M'),
    ]);
    expect(found[0]).toEqual({
      line: lineOf(renamed, 'instagram: https://instagram.com'),
      message: 'socials → instagram goes to Instagram’s home page, not your profile.',
      fix: 'Write your username instead (instagram: your-username), or delete the line.',
    });
    expect(found[3]?.message).toMatch(/hi@example\.com is the sample address/);
    expect(found[4]?.message).toMatch(/“Read my newsletter” still goes to example\.com/);
    expect(found[8]?.message).toMatch(/sample video/);
  });

  it('leaves real details alone', () => {
    const real = [
      'profile:',
      '  name: Riley Chen',
      'socials:',
      '  instagram: rileychen',
      '  mastodon: https://mastodon.social/@riley',
      '  website: https://riley.dev',
      '  email: hi@riley.dev',
      'blocks:',
      '  - type: link',
      '    title: Shop',
      '    url: https://riley.dev/shop',
      '  - type: youtube',
      '    url: https://youtu.be/dQw4w9WgXcQ',
      '',
    ].join('\n');
    expect(sampleLeftovers(real)).toEqual([]);
  });

  it('ignores files it can’t read, which the real check reports', () => {
    expect(sampleLeftovers('profile: [')).toEqual([]);
    expect(sampleLeftovers('')).toEqual([]);
  });
});
