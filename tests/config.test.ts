import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { FolioConfigError, githubAnnotations } from '../src/config/errors.ts';
import { loadConfig, parseConfig } from '../src/config/load.ts';
import { toJsonSchema } from '../src/config/schema.ts';

const publicDir = mkdtempSync(join(tmpdir(), 'folio-public-'));
writeFileSync(join(publicDir, 'me.jpg'), '');
afterAll(() => rmSync(publicDir, { recursive: true, force: true }));

const MINIMAL = `profile:\n  name: Jane Park\n`;

function parse(yaml: string) {
  return parseConfig(yaml, { publicDir });
}

/** Returns the printed error, failing the test if the config was accepted. */
function errorFor(yaml: string): string {
  try {
    parse(yaml);
  } catch (error) {
    if (error instanceof FolioConfigError) return error.message;
    throw error;
  }
  throw new Error('Expected the config to be rejected');
}

describe('folio.config.yaml', () => {
  it('loads without errors', () => {
    // Runs against your own config too, so a mistake shows up as a failed check on GitHub.
    const config = loadConfig({ root: resolve(import.meta.dirname, '..') });
    expect(config.profile.name.length).toBeGreaterThan(0);
  });

  it('matches the committed JSON Schema (run npm run schema if this fails)', () => {
    const committed = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '../folio.schema.json'), 'utf8'),
    ) as unknown;
    expect(committed).toEqual(toJsonSchema());
  });
});

describe('defaults', () => {
  it('needs only a name', () => {
    const config = parse(MINIMAL);
    expect(config.site.title).toBe('Jane Park');
    expect(config.theme).toEqual({
      mode: 'auto',
      accent: '#0071e3',
      buttons: 'rounded',
      background: 'plain',
      font: 'system',
    });
    expect(config.site.timezone).toBe('UTC');
    expect(config.blocks).toEqual([]);
    expect(config.footer.credit).toBe(true);
    expect(config.contact.vcard).toBe(false);
    expect(config.embeds.loadOnTap).toBe(false);
  });

  it('uses the bio as the description and adds a trailing slash to the site url', () => {
    const config = parse(
      `site:\n  url: https://jane.dev\nprofile:\n  name: Jane\n  bio: Hi there\n`,
    );
    expect(config.site.url).toBe('https://jane.dev/');
    expect(config.site.description).toBe('Hi there');
  });
});

describe('link icons', () => {
  const link = (icon: string) =>
    `${MINIMAL}blocks:\n  - type: link\n    title: Shop\n    url: https://a.com\n    icon: ${icon}\n`;

  it('accepts a platform name or a single emoji', () => {
    expect(parse(link('youtube')).blocks[0]).toMatchObject({ icon: { kind: 'fill' } });
    expect(parse(link('"🎨"')).blocks[0]).toMatchObject({ icon: { kind: 'emoji', char: '🎨' } });
    expect(parse(link('"👩‍🎨"')).blocks[0]).toMatchObject({ icon: { kind: 'emoji', char: '👩‍🎨' } });
    expect(parse(link('"☕️"')).blocks[0]).toMatchObject({ icon: { kind: 'emoji' } });
  });

  it('explains anything else', () => {
    expect(errorFor(link('calendar'))).toContain(
      'must be a platform name like youtube, a single emoji in quotes like "🎨", or a picture in the public folder like cover.jpg',
    );
    expect(errorFor(link('"🎨🎨"'))).toContain('a single emoji');
  });
});

describe('embeds', () => {
  it('can load players only when tapped', () => {
    expect(parse(`${MINIMAL}embeds:\n  loadOnTap: true\n`).embeds.loadOnTap).toBe(true);
  });

  it('explains a quoted true', () => {
    expect(errorFor(`${MINIMAL}embeds:\n  loadOnTap: "yes"\n`)).toContain(
      '"loadOnTap" in embeds should be true or false (without quotes).',
    );
  });
});

describe('resolving', () => {
  it('turns handles into profile links and keeps the config order', () => {
    const config = parse(
      `${MINIMAL}socials:\n  github: "@jane"\n  email: hi@jane.dev\n  instagram: https://instagram.com/jane\n`,
    );
    expect(config.socials.map((s) => [s.id, s.url])).toEqual([
      ['github', 'https://github.com/jane'],
      ['email', 'mailto:hi@jane.dev'],
      ['instagram', 'https://instagram.com/jane'],
    ]);
    expect(config.contact.email).toBe('hi@jane.dev');
  });

  it('accepts an emoji as the avatar, without looking for a file', () => {
    const config = parse(`profile:\n  name: Jane\n  avatar: "👩‍🎨"\n`);
    expect(config.profile.emoji).toBe('👩‍🎨');
    expect(config.profile.avatar).toBeUndefined();
  });

  it('accepts avatar paths written several ways', () => {
    for (const avatar of ['me.jpg', './me.jpg', '/me.jpg', 'public/me.jpg']) {
      const config = parse(`profile:\n  name: Jane\n  avatar: ${avatar}\n`);
      expect(config.profile.avatar).toBe('me.jpg');
    }
  });

  it('extracts embed IDs', () => {
    const config = parse(
      `${MINIMAL}blocks:\n  - type: youtube\n    url: https://youtu.be/aqz-KE-bpKQ\n  - type: spotify\n    url: https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc\n`,
    );
    expect(config.blocks).toEqual([
      { type: 'youtube', id: 'aqz-KE-bpKQ' },
      { type: 'spotify', kind: 'playlist', id: '37i9dQZF1DXcBWIGoYBM5M', height: 352 },
    ]);
  });
});

describe('friendly errors', () => {
  it('names the block, line and fix when a link has no url', () => {
    const message = errorFor(
      `${MINIMAL}blocks:\n  - type: header\n    title: Work\n  - type: link\n    title: Shop\n`,
    );
    expect(message).toContain(`Line 6: Block 2 (link “Shop”) is missing "url".`);
    expect(message).toContain('Fix: Add a line like   url: https://example.com');
    expect(message).toContain("your page wasn't updated");
  });

  it('says when the profile section is missing', () => {
    expect(errorFor(`theme:\n  mode: dark\n`)).toContain(
      'Your config is missing the profile section.',
    );
  });

  it('suggests the right name for a misspelled option', () => {
    expect(errorFor(`profile:\n  name: Jane\n  boi: Hello\n`)).toContain(
      'Line 3: profile has an unknown option "boi". Did you mean "bio"?',
    );
  });

  it('recognizes other tools’ names for sections', () => {
    const message = errorFor(`${MINIMAL}links:\n  - title: Shop\n    url: https://a.com\n`);
    expect(message).toContain(
      'Line 3: Your config has an unknown section "links". Folio calls it "blocks".',
    );
  });

  it('says which section a stray option belongs in', () => {
    const message = errorFor(`${MINIMAL}bio: Designer\naccent: '#ff375f'\n`);
    expect(message).toContain('"bio" belongs inside the profile section.');
    expect(message).toContain('"accent" belongs inside the theme section.');
  });

  it('suggests the right block type', () => {
    expect(
      errorFor(`${MINIMAL}blocks:\n  - type: lnk\n    title: Shop\n    url: https://x.com\n`),
    ).toContain('Block 1 (lnk “Shop”) has an unknown type "lnk". Did you mean "link"?');
  });

  it('suggests the right social platform', () => {
    expect(errorFor(`${MINIMAL}socials:\n  instgram: jane\n`)).toContain(
      '"instgram" in socials isn\'t a supported platform. Did you mean "instagram"?',
    );
  });

  it('accepts email, call and text buttons, and tidies phone numbers', () => {
    const config = parse(
      `${MINIMAL}blocks:\n  - type: link\n    title: Email\n    url: mailto:hi@jane.dev\n  - type: link\n    title: Call\n    url: tel:+1 (555) 010-0100\n  - type: link\n    title: Text\n    url: sms:+15550100\n`,
    );
    expect(config.blocks.map((b) => (b.type === 'link' ? b.url : ''))).toEqual([
      'mailto:hi@jane.dev',
      'tel:+15550100100',
      'sms:+15550100',
    ]);
  });

  it('rejects a mailto link without an email address', () => {
    expect(
      errorFor(`${MINIMAL}blocks:\n  - type: link\n    title: Email\n    url: mailto:jane\n`),
    ).toContain('or an email or phone link like mailto:hi@jane.dev');
  });

  it('adds https:// to a bare domain, and mailto: to a bare email', () => {
    const config = parse(
      `${MINIMAL}site:\n  url: jane.dev\nblocks:\n  - type: link\n    title: Shop\n    url: jane.dev/shop\n  - type: link\n    title: Email\n    url: hi@jane.dev\n`,
    );
    expect(config.site.url).toBe('https://jane.dev/');
    expect(config.blocks.map((b) => (b.type === 'link' ? b.url : ''))).toEqual([
      'https://jane.dev/shop',
      'mailto:hi@jane.dev',
    ]);
  });

  it('explains a url that is not an address', () => {
    expect(
      errorFor(`${MINIMAL}blocks:\n  - type: link\n    title: Shop\n    url: my shop\n`),
    ).toContain('"url" in Block 1 (link “Shop”) must be a full web address starting with https://');
  });

  it('allows only one featured link', () => {
    const message = errorFor(
      `${MINIMAL}blocks:\n  - type: link\n    title: A\n    url: https://a.com\n    featured: true\n  - type: link\n    title: B\n    url: https://b.com\n    featured: true\n`,
    );
    expect(message).toContain('Block 2 (link “B”) is featured, but Block 1 already is.');
  });

  it('rejects a link that is not a YouTube video', () => {
    expect(
      errorFor(`${MINIMAL}blocks:\n  - type: youtube\n    url: https://vimeo.com/123\n`),
    ).toContain('must be a YouTube video link');
  });

  it('points a YouTube channel link to socials', () => {
    const message = errorFor(
      `${MINIMAL}blocks:\n  - type: youtube\n    url: https://www.youtube.com/@mkbhd\n`,
    );
    expect(message).toContain('is a link to a YouTube channel, not a video.');
    expect(message).not.toContain('must be a YouTube video link');
  });

  it('requires alt text on images', () => {
    expect(errorFor(`${MINIMAL}blocks:\n  - type: image\n    src: me.jpg\n`)).toContain(
      'Block 1 (image) is missing "alt".',
    );
  });

  it('points to the missing image file and lists what is there', () => {
    const message = errorFor(`profile:\n  name: Jane\n  avatar: Me.JPG\n`);
    expect(message).toContain(
      'Line 3: Can\'t find the image "Me.JPG". Folio looked for public/Me.JPG.',
    );
    expect(message).toContain('Images in public/ now: me.jpg');
  });

  it('explains how to convert an iPhone HEIC photo', () => {
    const message = errorFor(`profile:\n  name: Jane\n  avatar: IMG_0042.HEIC\n`);
    expect(message).toContain('is an iPhone HEIC photo');
    expect(message).toContain('File → Export → Format: JPEG');
  });

  it('rejects files that are not images', () => {
    expect(errorFor(`profile:\n  name: Jane\n  avatar: resume.pdf\n`)).toContain(
      "isn't an image format Folio can use",
    );
  });

  it('explains an invalid choice and suggests the closest one', () => {
    expect(errorFor(`${MINIMAL}theme:\n  mode: darkk\n`)).toContain(
      '"mode" in theme must be one of: auto, light, dark. You wrote "darkk".',
    );
  });

  it('explains a color that is not a hex code', () => {
    expect(errorFor(`${MINIMAL}theme:\n  accent: blue\n`)).toContain(
      'must be a hex color in quotes',
    );
  });

  it('explains a color written without quotes', () => {
    const message = errorFor(`${MINIMAL}theme:\n  accent: #ff375f\n`);
    expect(message).toContain('Line 4: The color for "accent" needs quotes.');
    expect(message).toContain('accent: "#ff375f"');
    expect(message).not.toContain('missing');
  });

  it('catches YAML syntax mistakes with a line number, in plain words', () => {
    const indent = errorFor(`profile:\n  name: Jane\n   bio: bad indent\n`);
    expect(indent).toContain('has 1 problem');
    expect(indent).toMatch(/Line \d: This line’s indentation doesn’t line up/);
    expect(errorFor(`profile:\n\tname: Jane\n`)).toContain(
      'Line 2: This line is indented with a tab.',
    );
    expect(errorFor(`profile:\n  name: A\n  name: B\n`)).toContain('"name" appears twice');
    expect(errorFor(`profile:\n  name: "Jane\n`)).toContain(
      'A quote is opened here but never closed.',
    );
    expect(errorFor(`${MINIMAL}socials:\n  instagram: @jane\n`)).toContain('leave out the @');
  });

  it('explains text with a colon in it', () => {
    const message = errorFor(`profile:\n  name: Jane\n  bio: Designer: product & brand\n`);
    expect(message).toContain('Line 3: The text for "bio" contains ": "');
    expect(message).toContain('bio: "Designer: product & brand"');
  });

  it('requires the fields each analytics provider needs', () => {
    expect(errorFor(`${MINIMAL}analytics:\n  provider: plausible\n`)).toContain(
      'analytics is missing "domain".',
    );
  });

  it('reports every problem at once, in file order', () => {
    const message = errorFor(`profile:\n  boi: x\ntheme:\n  mode: neon\n`);
    expect(message).toContain('has 3 problems');
    expect(message.indexOf('missing "name"')).toBeLessThan(message.indexOf('"mode"'));
  });

  it('handles an empty file', () => {
    expect(errorFor('')).toContain('The file is empty.');
  });
});

describe('githubAnnotations', () => {
  it('puts each problem on its line, with the fix', () => {
    expect(
      githubAnnotations([
        { line: 4, message: 'Bad "url".', fix: 'Use https://.' },
        { message: '100% empty' },
      ]),
    ).toBe(
      [
        `::error file=folio.config.yaml,line=4,title=Your page wasn't updated::Bad "url".%0AFix: Use https://.`,
        `::error file=folio.config.yaml,title=Your page wasn't updated::100%25 empty`,
      ].join('\n'),
    );
  });
});

describe('link pictures', () => {
  it('uses a picture from public/ in place of an icon', () => {
    const config = parse(
      `${MINIMAL}blocks:\n  - type: link\n    title: Shop\n    url: https://a.com\n    icon: ./me.jpg\n`,
    );
    expect(config.blocks[0]).toMatchObject({ thumb: 'me.jpg' });
    expect(config.blocks[0]).not.toHaveProperty('icon');
  });

  it('points to a missing picture', () => {
    expect(
      errorFor(
        `${MINIMAL}blocks:\n  - type: link\n    title: Shop\n    url: https://a.com\n    icon: cover.png\n`,
      ),
    ).toContain('Line 7: Can\'t find the image "cover.png"');
  });
});

describe('signup forms', () => {
  const signup = (fields: string) => `${MINIMAL}blocks:\n  - type: signup\n${fields}`;

  it('resolves a provider and account to a form', () => {
    const config = parse(signup(`    provider: kit\n    account: '1234567'\n    button: Join\n`));
    expect(config.blocks[0]).toEqual({
      type: 'signup',
      action: 'https://app.kit.com/forms/1234567/subscriptions',
      method: 'post',
      field: 'email_address',
      button: 'Join',
    });
  });

  it('says what each provider needs', () => {
    expect(errorFor(signup(`    provider: buttondown\n`))).toContain(
      'Add account: your Buttondown username',
    );
    expect(errorFor(signup(`    provider: mailchimp\n`))).toContain('needs url:');
    expect(
      errorFor(signup(`    provider: mailchimp\n    url: https://example.com/form\n`)),
    ).toContain('must be the list-manage.com address');
    expect(
      errorFor(signup(`    provider: substack\n    account: https://jane.substack.com\n`)),
    ).toContain('should be just the name or number');
  });
});

describe('short links', () => {
  it('resolves names to addresses, adding https://', () => {
    const config = parse(
      `${MINIMAL}redirects:\n  shop: jane.dev/store\n  new-album: https://a.com/x\n`,
    );
    expect(config.redirects).toEqual([
      { slug: 'shop', url: 'https://jane.dev/store' },
      { slug: 'new-album', url: 'https://a.com/x' },
    ]);
  });

  it('explains names that are hard to type or already used', () => {
    const message = errorFor(`${MINIMAL}redirects:\n  Shop: https://a.com\n  qr: https://a.com\n`);
    expect(message).toContain('Line 4: The short link "Shop" can only use lowercase letters');
    expect(message).toContain('Line 5: The short link "qr" is already used by Folio.');
  });

  it('refuses a name that matches a file in public/', () => {
    expect(errorFor(`${MINIMAL}redirects:\n  me.jpg: https://a.com\n`)).toContain('lowercase');
    writeFileSync(join(publicDir, 'press'), '');
    expect(errorFor(`${MINIMAL}redirects:\n  press: https://a.com\n`)).toContain(
      'has the same name as public/press',
    );
  });
});

describe('fonts', () => {
  it('accepts each font', () => {
    for (const font of ['system', 'serif', 'rounded', 'mono']) {
      expect(parse(`${MINIMAL}theme:\n  font: ${font}\n`).theme.font).toBe(font);
    }
  });

  it('suggests the closest font', () => {
    expect(errorFor(`${MINIMAL}theme:\n  font: serf\n`)).toContain(
      '"font" in theme must be one of: system, serif, rounded, mono. You wrote "serf".',
    );
  });
});

describe('hidden and scheduled blocks', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  const at = (yaml: string, when = now) => parseConfig(yaml, { publicDir, now: when });
  const titles = (yaml: string, when = now) =>
    at(yaml, when).blocks.map((b) => ('title' in b ? b.title : b.type));
  const link = (title: string, extra = '') =>
    `  - type: link\n    title: ${title}\n    url: https://a.com\n${extra}`;

  it('leaves hidden blocks off the page', () => {
    const yaml = `${MINIMAL}blocks:\n${link('Shown')}${link('Draft', '    hidden: true\n')}  - type: youtube\n    url: https://youtu.be/aqz-KE-bpKQ\n    hidden: true\n`;
    expect(titles(yaml)).toEqual(['Shown']);
  });

  it('shows a block only between its from and until days', () => {
    const yaml = `${MINIMAL}blocks:\n${link('Past', '    until: 2026-12-09\n')}${link('Now', '    from: 2026-12-10\n    until: 2026-12-10\n')}${link('Soon', "    from: '2026-12-11'\n")}`;
    expect(titles(yaml)).toEqual(['Now']);
    expect(titles(yaml, new Date('2026-12-11T00:00:00Z'))).toEqual(['Soon']);
  });

  it('reads dates in the owner’s time zone', () => {
    const yaml = `site:\n  timezone: America/Los_Angeles\n${MINIMAL}blocks:\n${link('Sale', '    from: 2026-12-11\n')}`;
    // 2026-12-11T05:00Z is still the evening of the 10th in Los Angeles.
    expect(titles(yaml, new Date('2026-12-11T05:00:00Z'))).toEqual([]);
    expect(titles(yaml, new Date('2026-12-11T08:00:00Z'))).toEqual(['Sale']);
  });

  it('drops a header when everything under it is off the page', () => {
    const yaml = `${MINIMAL}blocks:\n  - type: header\n    title: Tour\n${link('Tickets', '    until: 2026-12-01\n')}  - type: header\n    title: Work\n${link('Portfolio')}  - type: header\n    title: Empty on purpose\n`;
    expect(titles(yaml)).toEqual(['Work', 'Portfolio', 'Empty on purpose']);
  });

  it('still checks hidden blocks, so turning one back on can’t break the page', () => {
    expect(
      errorFor(`${MINIMAL}blocks:\n  - type: link\n    title: Draft\n    hidden: true\n`),
    ).toContain('is missing "url"');
  });

  it('explains dates, ranges and time zones it can’t use', () => {
    expect(errorFor(`${MINIMAL}blocks:\n${link('A', '    from: Dec 1\n')}`)).toContain(
      'must be a date written year-month-day, like 2026-12-01',
    );
    expect(errorFor(`${MINIMAL}blocks:\n${link('A', '    from: 2026-02-30\n')}`)).toContain(
      'must be a date written year-month-day',
    );
    expect(
      errorFor(`${MINIMAL}blocks:\n${link('A', '    from: 2026-12-10\n    until: 2026-12-01\n')}`),
    ).toContain('"until" in Block 1 (link “A”) is before its "from" date');
    expect(errorFor(`site:\n  timezone: PST\n${MINIMAL}`)).toContain(
      'must be a time zone name like America/New_York or Europe/London',
    );
  });

  it('allows two featured links whose dates don’t overlap', () => {
    const featured = (title: string, dates: string) => link(title, `    featured: true\n${dates}`);
    const swap = `${MINIMAL}blocks:\n${featured('Pre-save', '    until: 2026-12-04\n')}${featured('Listen', '    from: 2026-12-05\n')}`;
    expect(titles(swap)).toEqual(['Listen']);
    const hiddenSecond = `${MINIMAL}blocks:\n${featured('A', '')}${featured('B', '    hidden: true\n')}`;
    expect(titles(hiddenSecond)).toEqual(['A']);
    const overlap = `${MINIMAL}blocks:\n${featured('A', '    until: 2026-12-05\n')}${featured('B', '    from: 2026-12-05\n')}`;
    expect(errorFor(overlap)).toContain('Block 2 (link “B”) is featured, but Block 1 already is');
  });
});
