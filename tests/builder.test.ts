import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { parseConfig } from '../src/config/load.ts';
import { PLATFORMS } from '../src/lib/socials.ts';
import {
  AVATARS,
  emptyState,
  fromConfig,
  parseLinkList,
  scalar,
  showingLabel,
  toYaml,
  validate,
  withScheme,
  type BuilderState,
} from '../website/src/builder/model.ts';
import { parseYamlLite, YamlLiteError } from '../website/src/builder/yaml-lite.ts';

const publicDir = resolve(import.meta.dirname, '../public');
const platforms = Object.entries(PLATFORMS).map(([id, p]) => ({
  id,
  label: p.label,
  example: p.example,
  needsUrl: !('fromHandle' in p),
  ...('fromHandle' in p && { profile: p.fromHandle('HANDLE') }),
}));

function state(overrides: Partial<BuilderState>): BuilderState {
  return { ...emptyState(), ...overrides };
}

/** The builder's whole promise: what it hands people passes Folio's real validator. */
function build(s: BuilderState) {
  return parseConfig(toYaml(s), { publicDir });
}

describe('config builder output', () => {
  it('is valid for a typical page and keeps every detail', () => {
    const config = build(
      state({
        name: 'Riley Chen',
        bio: 'Barista & latte artist',
        location: 'Austin, TX',
        avatar: '👨‍🍳',
        accent: '#ff375f',
        buttons: 'pill',
        mode: 'dark',
        socials: [
          { platform: 'instagram', value: '@rileymakes' },
          { platform: 'email', value: 'riley@example.com' },
          { platform: 'mastodon', value: 'https://mastodon.social/@riley' },
        ],
        items: [
          {
            kind: 'link',
            title: 'Book a class',
            url: 'example.com/book',
            subtitle: 'Saturdays',
            icon: '☕️',
          },
          { kind: 'header', title: 'Shop' },
          {
            kind: 'link',
            title: 'Beans',
            url: 'https://example.com/beans',
            subtitle: '',
            icon: 'instagram',
          },
        ],
        featured: 0,
        share: true,
      }),
    );
    expect(config.profile).toEqual({
      name: 'Riley Chen',
      bio: 'Barista & latte artist',
      emoji: '👨‍🍳',
      location: 'Austin, TX',
    });
    expect(config.theme).toEqual({
      mode: 'dark',
      accent: '#ff375f',
      buttons: 'pill',
      background: 'plain',
      font: 'system',
    });
    expect(config.socials.map((s) => s.url)).toEqual([
      'https://instagram.com/rileymakes',
      'mailto:riley@example.com',
      'https://mastodon.social/@riley',
    ]);
    expect(config.blocks).toMatchObject([
      { type: 'link', title: 'Book a class', url: 'https://example.com/book', featured: true },
      { type: 'header', title: 'Shop' },
      { type: 'link', title: 'Beans', featured: false },
    ]);
    expect(config.footer.share).toBe(true);
  });

  it.each([
    'Designer: product & brand',
    'Coffee #1 fan',
    'yes',
    'null',
    '42',
    '- dash first',
    'Say "hi"',
    'Back\\slash',
    'Café crème 🥐',
    '“Curly quotes”',
    '@handle style',
    'Ends with colon:',
  ])('survives tricky text: %s', (text) => {
    const config = build(
      state({
        name: text,
        bio: text,
        items: [
          { kind: 'link', title: text, url: 'https://example.com', subtitle: text, icon: '' },
        ],
      }),
    );
    expect(config.profile.name).toBe(text);
    expect(config.profile.bio).toBe(text);
    expect(config.blocks[0]).toMatchObject({ title: text, subtitle: text });
  });

  it('skips empty rows and works with just a name', () => {
    const config = build(state({ name: 'Sam' }));
    expect(config.blocks).toEqual([]);
    expect(config.socials).toEqual([]);
  });

  it('features nothing when the featured link was left empty', () => {
    const config = build(
      state({
        name: 'Sam',
        items: [
          { kind: 'link', title: '', url: '', subtitle: '', icon: '' },
          { kind: 'link', title: 'Shop', url: 'https://example.com', subtitle: '', icon: '' },
        ],
        featured: 0,
      }),
    );
    expect(config.blocks).toMatchObject([{ title: 'Shop', featured: false }]);
  });
});

describe('fonts in the builder', () => {
  it('writes a font only when it isn’t the default', () => {
    expect(toYaml(state({ name: 'Sam' }))).not.toContain('font:');
    expect(build(state({ name: 'Sam', font: 'rounded' })).theme.font).toBe('rounded');
  });

  it('ignores a font it doesn’t know when loading', () => {
    const { state: loaded } = fromConfig(
      parseYamlLite('profile:\n  name: Sam\ntheme:\n  font: comic\n'),
      platforms,
    );
    expect(loaded.font).toBe('system');
  });
});

describe('builder checks', () => {
  const fields = (s: BuilderState) => validate(s, platforms).map((i) => i.field);

  it('points a YouTube channel to socials', () => {
    const issues = validate(
      state({
        name: 'Sam',
        items: [{ kind: 'embed', url: 'https://youtube.com/@sam', title: '' }],
      }),
      platforms,
    );
    expect(issues[0]?.message).toContain('That’s a channel.');
  });

  it('needs a name', () => {
    expect(fields(state({}))).toContain('name');
    expect(fields(state({ name: 'Sam' }))).toEqual([]);
  });

  it('catches half-filled links and bad addresses, but fixes a missing https://', () => {
    const items = (url: string, title = 'Shop') => [
      { kind: 'link' as const, title, url, subtitle: '', icon: '' },
    ];
    expect(fields(state({ name: 'Sam', items: items('example.com') }))).toEqual([]);
    expect(fields(state({ name: 'Sam', items: items('not a link') }))).toEqual(['item-0-url']);
    for (const url of ['mailto:sam@example.com', 'tel:+1 555 0100', 'sms:+15550100']) {
      expect(fields(state({ name: 'Sam', items: items(url) }))).toEqual([]);
      expect(build(state({ name: 'Sam', items: items(url) })).blocks).toHaveLength(1);
    }
    expect(fields(state({ name: 'Sam', items: items('https://a.com', '') }))).toEqual([
      'item-0-title',
    ]);
  });

  it('checks socials the way the build does', () => {
    const social = (platform: string, value: string) =>
      fields(state({ name: 'Sam', socials: [{ platform, value }] }));
    expect(social('email', 'not-an-email')).toEqual(['social-0']);
    expect(social('mastodon', 'riley')).toEqual(['social-0']);
    expect(social('github', 'riley chen')).toEqual(['social-0']);
    expect(social('github', 'riley')).toEqual([]);
  });

  it('accepts every offered emoji avatar, and initials', () => {
    for (const [emoji] of AVATARS) {
      expect(fields(state({ name: 'Sam', avatar: emoji }))).toEqual([]);
      expect(build(state({ name: 'Sam', avatar: emoji })).profile.emoji).toBe(emoji);
    }
    expect(build(state({ name: 'Sam', avatar: '' })).profile).toEqual({ name: 'Sam' });
  });

  it('rejects an avatar that is neither an emoji nor a usable file', () => {
    expect(fields(state({ name: 'Sam', avatar: 'IMG_1.HEIC' }))).toEqual(['avatar']);
  });
});

describe('helpers', () => {
  it('adds https:// only when it looks like an address', () => {
    expect(withScheme('jane.dev')).toBe('https://jane.dev');
    expect(withScheme('https://jane.dev')).toBe('https://jane.dev');
    expect(withScheme('hello')).toBe('hello');
  });

  it('quotes only when YAML would misread the text', () => {
    expect(scalar('Jane Park')).toBe('Jane Park');
    expect(scalar('true')).toBe('"true"');
    expect(scalar('a: b')).toBe('"a: b"');
  });
});

describe('video and music in the builder', () => {
  it('writes Apple Music and SoundCloud players too', () => {
    const config = build(
      state({
        name: 'Sam',
        items: [
          {
            kind: 'embed',
            url: 'https://music.apple.com/us/album/x/1440833098?i=1440833521',
            title: '',
          },
          { kind: 'embed', url: 'soundcloud.com/artist/track', title: '' },
        ],
      }),
    );
    expect(config.blocks).toMatchObject([
      { type: 'applemusic', height: 175 },
      { type: 'soundcloud', url: 'https://soundcloud.com/artist/track', height: 166 },
    ]);
  });

  it('writes YouTube and Spotify players from the link alone', () => {
    const config = build(
      state({
        name: 'Sam',
        items: [
          { kind: 'embed', url: 'youtu.be/aqz-KE-bpKQ', title: 'Throwing a mug' },
          {
            kind: 'embed',
            url: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
            title: '',
          },
          { kind: 'embed', url: '', title: '' },
        ],
      }),
    );
    expect(config.blocks).toMatchObject([
      { type: 'youtube', title: 'Throwing a mug' },
      { type: 'spotify' },
    ]);
  });

  it('asks for a link a player can play', () => {
    const fields = (url: string, title = '') =>
      validate(state({ name: 'Sam', items: [{ kind: 'embed', url, title }] }), platforms).map(
        (i) => i.field,
      );
    expect(fields('https://vimeo.com/123')).toEqual(['item-0-url']);
    expect(fields('', 'My song')).toEqual(['item-0-url']);
    expect(fields('')).toEqual([]);
  });
});

describe('loading an existing config', () => {
  const sample = readFileSync(resolve(import.meta.dirname, '../folio.config.yaml'), 'utf8');
  const full = readFileSync(resolve(import.meta.dirname, 'fixtures/full.config.yaml'), 'utf8');

  it.each([
    ['the sample', sample],
    ['every option', full],
  ])('reads %s exactly like the real YAML library', (_, source) => {
    expect(parseYamlLite(source)).toEqual(parse(source));
  });

  it.each([
    ['comments and quotes', `a: 'it''s # not a comment' # but this is\nb: "x\\"y"\n`],
    ['an apostrophe in a plain value', "bio: It's me # hi\n"],
    ['a list at the same indent as its key', 'blocks:\n- type: link\n  title: A\n- type: header\n'],
    ['empty maps and lists', 'socials: {}\nblocks: []\n'],
    ['plain values that look special', 'a: yes\nb: 42\nc: ~\nd: True\n'],
  ])('handles %s', (_, source) => {
    expect(parseYamlLite(source)).toEqual(parseLike(source));
  });

  function parseLike(source: string) {
    // Folio reads numbers as text anyway, so compare with every plain value as a string.
    return JSON.parse(
      JSON.stringify(parse(source), (_, v) => (typeof v === 'number' ? String(v) : v)),
    );
  }

  it('names the line it can’t read', () => {
    const error = (source: string) => {
      try {
        parseYamlLite(source);
      } catch (e) {
        return e instanceof YamlLiteError ? e.message : 'other';
      }
      return 'parsed';
    };
    expect(error('profile:\n  bio: |\n    two lines\n')).toMatch(/^Line 2:/);
    expect(error('profile:\n  name: "open\n')).toMatch(/^Line 2: .*isn’t closed/);
    expect(error('profile:\n\tname: Sam\n')).toMatch(/^Line 2: .*tabs/);
    expect(error('profile:\n  name: Sam\n    bio: x\n')).toMatch(/^Line 3:/);
    expect(error('socials: [a, b]\n')).toMatch(/^Line 1:/);
  });

  it('round-trips the sample: same page, same settings', () => {
    const { state: loaded, skipped } = fromConfig(parseYamlLite(sample), platforms);
    expect(skipped).toEqual([]);
    const before = parseConfig(sample, { publicDir });
    const after = build(loaded);
    expect(after).toEqual(before);
  });

  it('round-trips every option, including ones the builder has no fields for', () => {
    const { state: loaded, skipped } = fromConfig(parseYamlLite(full), platforms);
    expect(skipped).toEqual([]);
    expect(loaded.avatar).toBe('avatar.svg');
    expect(loaded.font).toBe('serif');
    expect(loaded.items.map((i) => i.kind)).toEqual([
      'link',
      'link',
      'signup',
      'link',
      'header',
      'link',
      'link',
      'header',
      'embed',
      'embed',
      'image',
    ]);
    // Hidden and dated blocks come back with their settings, not switched on.
    expect(loaded.items.slice(3, 7)).toMatchObject([
      { title: 'Holiday market (draft)', hidden: true },
      { title: 'Events' },
      { title: 'Winter open studio 2025', until: '2025-12-31' },
      { title: 'Kiln opening 2099', from: '2099-01-01' },
    ]);
    expect(build(loaded)).toEqual(parseConfig(full, { publicDir }));
  });

  it('keeps two featured links that take turns by date', () => {
    const source = [
      'profile:',
      '  name: Sam',
      'blocks:',
      '  - type: link',
      '    title: Pre-save',
      '    url: https://a.com',
      '    featured: true',
      '    until: 2026-12-04',
      '  - type: link',
      '    title: Listen',
      '    url: https://b.com',
      '    featured: true',
      '    from: 2026-12-05',
      '',
    ].join('\n');
    const { state: loaded } = fromConfig(parseYamlLite(source), platforms);
    for (const now of [new Date('2026-12-01'), new Date('2026-12-10')]) {
      expect(parseConfig(toYaml(loaded), { publicDir, now })).toEqual(
        parseConfig(source, { publicDir, now }),
      );
    }
  });

  it('says what it had to leave out, and rejects things that aren’t configs', () => {
    const { skipped } = fromConfig(
      parseYamlLite(
        'profile:\n  name: Sam\nsocials:\n  myspace: sam\nblocks:\n  - type: map\nextra: 1\n',
      ),
      platforms,
    );
    expect(skipped).toEqual(['socials: myspace', 'a block of type “map”', 'extra']);
    expect(() => fromConfig(parseYamlLite('hello: world\n'), platforms)).toThrow(/no profile/);
    expect(() => fromConfig(parseYamlLite('just text\n'), platforms)).toThrow(/^Line 1:/);
  });
});

describe('hiding and scheduling in the builder', () => {
  const link = {
    kind: 'link' as const,
    title: 'Shop',
    url: 'https://a.com',
    subtitle: '',
    icon: '',
  };

  it('writes hidden and dates that pass the real validator', () => {
    const s = state({
      name: 'Sam',
      featured: null,
      items: [
        { ...link, hidden: true },
        { ...link, title: 'Sale', from: '2026-12-01', until: '2026-12-24' },
        { kind: 'header', title: 'Later', from: '2027-01-01' },
      ],
    });
    expect(validate(s, platforms)).toEqual([]);
    const yaml = toYaml(s);
    expect(yaml).toContain('    hidden: true');
    expect(yaml).toContain('    from: "2026-12-01"\n    until: "2026-12-24"');
    const config = parseConfig(yaml, { publicDir, now: new Date('2026-12-10') });
    expect(config.blocks.map((b) => ('title' in b ? b.title : ''))).toEqual(['Sale']);
  });

  it('flags a last day before the first, on the last day', () => {
    const s = state({
      name: 'Sam',
      items: [{ ...link, from: '2026-12-24', until: '2026-12-01' }],
    });
    expect(validate(s, platforms)).toEqual([
      { field: 'item-0-until', message: expect.stringMatching(/before the first/) },
    ]);
  });

  it('adds the owner’s time zone once a block has a date, and only then', () => {
    const plain = state({ name: 'Sam', timezone: 'America/New_York', items: [link] });
    expect(toYaml(plain)).not.toContain('timezone');

    const dated = state({ ...plain, items: [{ ...link, until: '2026-12-24' }] });
    expect(toYaml(dated)).toContain('site:\n  timezone: America/New_York');
    expect(build(dated).site.timezone).toBe('America/New_York');

    // A time zone already in a loaded config wins, and UTC is the default anyway.
    const kept = state({ ...dated, kept: { site: { timezone: 'Europe/London' } } });
    expect(build(kept).site.timezone).toBe('Europe/London');
    expect(toYaml(state({ ...dated, timezone: 'UTC' }))).not.toContain('timezone');
  });

  it('sums up when a block shows', () => {
    expect(showingLabel({})).toBeNull();
    expect(showingLabel({ hidden: true, from: '2026-12-01' })).toBe('Hidden');
    expect(showingLabel({ from: '2026-12-01' })).toBe('From Dec 1');
    expect(showingLabel({ until: '2026-12-24' })).toBe('Until Dec 24');
    expect(showingLabel({ from: '2026-12-01', until: '2026-12-24' })).toBe('Dec 1 – Dec 24');
  });
});

describe('newsletter signups in the builder', () => {
  const signup = (source: string, extra = {}) =>
    state({
      name: 'Sam',
      featured: null,
      items: [{ kind: 'signup', source, title: '', button: '', ...extra }],
    });

  it('turns the pasted address into a block the real validator accepts', () => {
    for (const [source, expected] of [
      ['janepark.substack.com', { action: 'https://janepark.substack.com/subscribe' }],
      ['buttondown.com/janepark', { action: expect.stringContaining('/janepark') }],
      ['https://app.kit.com/forms/1234567', { field: 'email_address' }],
      [
        'https://jane.us21.list-manage.com/subscribe/post?u=abc&id=def',
        { field: 'EMAIL', action: expect.stringContaining('list-manage.com') },
      ],
    ] as const) {
      const s = signup(source, { title: 'Get my letter', button: 'Join' });
      expect(validate(s, platforms), source).toEqual([]);
      expect(build(s).blocks[0], source).toMatchObject({
        type: 'signup',
        title: 'Get my letter',
        button: 'Join',
        ...expected,
      });
    }
  });

  it('asks for an address it can use', () => {
    expect(validate(signup('https://example.com/news'), platforms)).toEqual([
      {
        field: 'item-0-source',
        message: expect.stringMatching(/Buttondown, Kit, Mailchimp or Substack/),
      },
    ]);
    expect(validate(signup('', { title: 'News' }), platforms)).toEqual([
      { field: 'item-0-source', message: 'Add your newsletter’s address.' },
    ]);
    // An empty signup is left out, like an empty link.
    expect(toYaml(signup(''))).not.toContain('signup');
  });

  it('loads every service back as an address, and writes the same block', () => {
    const source = [
      'profile:',
      '  name: Sam',
      'blocks:',
      '  - type: signup',
      '    provider: kit',
      "    account: '1234567'",
      '    button: Join',
      '    until: 2026-12-24',
      '  - type: signup',
      '    provider: mailchimp',
      '    url: https://jane.us21.list-manage.com/subscribe/post?u=abc&id=def',
      '',
    ].join('\n');
    const { state: loaded, skipped } = fromConfig(parseYamlLite(source), platforms);
    expect(skipped).toEqual([]);
    expect(loaded.items).toMatchObject([
      { kind: 'signup', source: 'app.kit.com/forms/1234567', button: 'Join', until: '2026-12-24' },
      { kind: 'signup', source: expect.stringContaining('list-manage.com') },
    ]);
    const now = new Date('2026-12-01');
    expect(parseConfig(toYaml(loaded), { publicDir, now })).toEqual(
      parseConfig(source, { publicDir, now }),
    );
  });
});

describe('pasting a list of links', () => {
  it('reads the usual ways people write a list', () => {
    const { links, socials, skipped } = parseLinkList(
      [
        'Shop my prints - https://riley.shop/prints',
        'Book a class: riley.studio/book',
        'Podcast | https://pod.example.org/riley',
        '[Portfolio](https://riley.dev/work)',
        '',
        'My newsletter',
        'https://rileyreads.substack.com',
        'https://riley.dev',
        '• Tickets – https://tix.example.org/riley?ref=bio',
        'just some words',
      ].join('\n'),
      platforms,
    );
    expect(links).toEqual([
      { title: 'Shop my prints', url: 'https://riley.shop/prints' },
      { title: 'Book a class', url: 'https://riley.studio/book' },
      { title: 'Podcast', url: 'https://pod.example.org/riley' },
      { title: 'Portfolio', url: 'https://riley.dev/work' },
      { title: 'My newsletter', url: 'https://rileyreads.substack.com' },
      { title: 'riley.dev', url: 'https://riley.dev' },
      { title: 'Tickets', url: 'https://tix.example.org/riley?ref=bio' },
    ]);
    expect(socials).toEqual([]);
    expect(skipped).toEqual(['just some words']);
  });

  it('puts profiles without a title under socials, and keeps titled ones as buttons', () => {
    const { links, socials } = parseLinkList(
      [
        'https://www.instagram.com/rileymakes/',
        'tiktok.com/@rileymakes',
        'hi@riley.dev',
        'Watch my latest video - https://youtube.com/@rileymakes',
        'https://instagram.com/rileymakes',
        'rileyreads.substack.com',
        'linkedin.com/in/Riley-Chen',
      ].join('\n'),
      platforms,
    );
    expect(socials).toEqual([
      { platform: 'instagram', value: 'rileymakes' },
      { platform: 'tiktok', value: 'rileymakes' },
      { platform: 'email', value: 'hi@riley.dev' },
      { platform: 'substack', value: 'rileyreads' },
      { platform: 'linkedin', value: 'Riley-Chen' },
    ]);
    // The repeated Instagram profile is dropped, not added twice.
    expect(links).toEqual([
      { title: 'Watch my latest video', url: 'https://youtube.com/@rileymakes' },
    ]);
  });

  it('makes links the real validator accepts', () => {
    const { links, socials } = parseLinkList(
      'Shop - riley.shop\ninstagram.com/rileymakes\nCall me: tel:+15550100',
      platforms,
    );
    const s = state({
      name: 'Riley',
      featured: null,
      socials,
      items: links.map((l) => ({ kind: 'link' as const, subtitle: '', icon: '', ...l })),
    });
    expect(validate(s, platforms)).toEqual([]);
    expect(build(s).blocks.map((b) => ('url' in b ? b.url : ''))).toEqual([
      'https://riley.shop',
      'tel:+15550100',
    ]);
  });
});
