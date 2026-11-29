// The config builder's data, checks and YAML output. No DOM here, so it's unit tested
// (tests/builder.test.ts runs every output through Folio's real config validator).
import {
  isYouTubeChannel,
  parseAppleMusic,
  parseSoundCloud,
  parseSpotify,
  parseYouTubeId,
} from '../../../src/lib/embeds.ts';
import { FONT_STACKS, type Font } from '../../../src/lib/fonts.ts';
import { isDate, isTimeZone } from '../../../src/lib/schedule.ts';
import { newsletterAddress, parseNewsletter, type Newsletter } from '../../../src/lib/signup.ts';
import { withLinkScheme, withScheme } from '../../../src/lib/urls.ts';

/** A picture in the owner's public folder, used as a link button's icon. Mirrors the schema. */
export const isImageFile = (v: string) =>
  !/^https?:\/\//i.test(v) && /\.(jpe?g|png|webp|avif|gif|svg|heic|heif)$/i.test(v);
import type { YamlValue } from './yaml-lite';

export interface Platform {
  id: string;
  label: string;
  example: string;
  /** True when the platform needs a full link rather than a username. */
  needsUrl: boolean;
  /** The profile address with HANDLE for the username, e.g. https://instagram.com/HANDLE. */
  profile?: string;
}

/** A block's hidden, from and until settings (dates are YYYY-MM-DD). */
export interface Showing {
  hidden?: boolean;
  from?: string;
  until?: string;
}

export type Item = (
  | {
      kind: 'link';
      title: string;
      url: string;
      subtitle: string;
      icon: string;
      /** A second featured link from a loaded config, taking turns with the first by date. */
      alsoFeatured?: boolean;
    }
  | { kind: 'header'; title: string }
  /** A YouTube video or Spotify player; the link decides which. */
  | { kind: 'embed'; url: string; title: string }
  /** Only from a loaded config. Kept as is, since images live in the repo, not the builder. */
  | { kind: 'image'; src: string; alt: string; url: string; caption: string }
  /** A newsletter signup; the pasted address decides the service and account. */
  | { kind: 'signup'; source: string; title: string; button: string }
) &
  Showing;

/** Settings from a loaded config that the builder has no fields for, written back unchanged. */
export type Kept = Partial<
  Record<
    'site' | 'contact' | 'embeds' | 'redirects' | 'analytics' | 'footer',
    Record<string, string | boolean>
  >
>;

export interface BuilderState {
  name: string;
  bio: string;
  location: string;
  avatar: string;
  mode: 'auto' | 'light' | 'dark';
  accent: string;
  buttons: 'rounded' | 'pill';
  /** Tints the page background with the accent. */
  tinted: boolean;
  font: Font;
  socials: { platform: string; value: string }[];
  items: Item[];
  /** Index into items of the featured link, if any. */
  featured: number | null;
  vcard: boolean;
  share: boolean;
  /** The owner's time zone, written as site.timezone once a block has a date. From the browser. */
  timezone?: string;
  kept: Kept;
}

export const ACCENTS = ['#0071e3', '#ff375f', '#34c759', '#ff9f0a', '#af52de', '#1d1d1f'] as const;

/** Avatar choices: occupations, each as a woman and a man. All have Noto artwork for share cards. */
export const AVATARS = [
  ['👩‍🎨', 'Artist'],
  ['👨‍🎨', 'Artist'],
  ['👩‍💻', 'Technologist'],
  ['👨‍💻', 'Technologist'],
  ['👩‍🍳', 'Cook'],
  ['👨‍🍳', 'Cook'],
  ['👩‍🎤', 'Singer'],
  ['👨‍🎤', 'Singer'],
  ['👩‍🏫', 'Teacher'],
  ['👨‍🏫', 'Teacher'],
  ['👩‍🔬', 'Scientist'],
  ['👨‍🔬', 'Scientist'],
  ['👩‍💼', 'Office worker'],
  ['👨‍💼', 'Office worker'],
  ['👩‍⚕️', 'Health worker'],
  ['👨‍⚕️', 'Health worker'],
  ['👩‍🌾', 'Farmer'],
  ['👨‍🌾', 'Farmer'],
  ['👩‍🎓', 'Student'],
  ['👨‍🎓', 'Student'],
] as const;

export function emptyState(): BuilderState {
  return {
    name: '',
    bio: '',
    location: '',
    avatar: '👩‍🎨',
    mode: 'auto',
    accent: '#0071e3',
    buttons: 'rounded',
    tinted: false,
    font: 'system',
    socials: [{ platform: 'instagram', value: '' }],
    items: [
      { kind: 'link', title: '', url: '', subtitle: '', icon: '' },
      { kind: 'link', title: '', url: '', subtitle: '', icon: '' },
    ],
    featured: 0,
    vcard: true,
    share: false,
    kept: {},
  };
}

export interface Issue {
  /** Matches a data-field attribute in the form. */
  field: string;
  message: string;
}

const WEB_URL = /^https?:\/\/[^\s.]+\.[^\s]+$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTACT_URL = /^(mailto:[^\s@]+@[^\s@]+\.[^\s@]+|(tel|sms):\+?[\d\s().-]{3,})$/i;

/** Mirrors Folio's own rules, so the copied file passes the build. */
export function validate(state: BuilderState, platforms: Platform[]): Issue[] {
  const issues: Issue[] = [];
  if (!state.name.trim()) issues.push({ field: 'name', message: 'Add your name.' });
  const avatar = state.avatar.trim();
  if (
    avatar &&
    !isEmoji(avatar) &&
    !/\.(jpe?g|png|webp|avif|gif|svg)$/i.test(avatar) &&
    !/^https:\/\//.test(avatar)
  ) {
    issues.push({ field: 'avatar', message: 'Pick an emoji, or leave it on initials.' });
  }

  state.socials.forEach((s, i) => {
    const value = s.value.trim().replace(/^@/, '');
    if (!value) return;
    const platform = platforms.find((p) => p.id === s.platform);
    if (s.platform === 'email') {
      if (!EMAIL.test(value))
        issues.push({ field: `social-${i}`, message: 'Enter an email address.' });
    } else if (platform?.needsUrl && !WEB_URL.test(value)) {
      issues.push({
        field: `social-${i}`,
        message: `Paste the full link, like ${platform.example}`,
      });
    } else if (!WEB_URL.test(value) && /\s/.test(value)) {
      issues.push({ field: `social-${i}`, message: 'Usernames can’t contain spaces.' });
    }
  });

  state.items.forEach((item, i) => {
    const dates = datesIssue(item);
    if (dates) issues.push({ field: `item-${i}-until`, message: dates });
    if (item.kind === 'header' || item.kind === 'image') return;
    if (item.kind === 'signup') {
      if (item.source.trim() && !parseNewsletter(item.source)) {
        issues.push({
          field: `item-${i}-source`,
          message:
            'Paste your Buttondown, Kit, Mailchimp or Substack address, like janepark.substack.com.',
        });
      } else if (!item.source.trim() && item.title.trim()) {
        issues.push({ field: `item-${i}-source`, message: 'Add your newsletter’s address.' });
      }
      return;
    }
    if (item.kind === 'embed') {
      const url = withScheme(item.url);
      if (!url) {
        if (item.title.trim())
          issues.push({ field: `item-${i}-url`, message: 'Add the video or music link.' });
      } else if (isYouTubeChannel(url)) {
        issues.push({
          field: `item-${i}-url`,
          message: 'That’s a channel. Paste one video, or add your channel under Socials.',
        });
      } else if (!embedType(url)) {
        issues.push({
          field: `item-${i}-url`,
          message: 'Paste a YouTube video, or a Spotify, Apple Music or SoundCloud link.',
        });
      }
      return;
    }
    const title = item.title.trim();
    const url = item.url.trim();
    if (!title && !url) return;
    if (!title) issues.push({ field: `item-${i}-title`, message: 'Add the button text.' });
    if (!url) issues.push({ field: `item-${i}-url`, message: 'Add where the button goes.' });
    else if (!WEB_URL.test(withLinkScheme(url)) && !CONTACT_URL.test(withLinkScheme(url))) {
      issues.push({
        field: `item-${i}-url`,
        message: 'Use a web address, or mailto:you@example.com or tel:+15550100.',
      });
    }
    if (
      item.icon.trim() &&
      !isEmoji(item.icon) &&
      !isImageFile(item.icon.trim()) &&
      !platforms.some((p) => p.id === item.icon.trim())
    ) {
      issues.push({
        field: `item-${i}-icon`,
        message: 'Use one emoji, or a picture’s file name like cover.jpg.',
      });
    }
  });
  return issues;
}

/** What's wrong with a block's from and until dates, if anything. Mirrors the schema. */
function datesIssue({ from, until }: Showing): string | null {
  if ((from && !isDate(from)) || (until && !isDate(until))) {
    return 'Write dates as year-month-day, like 2026-12-01.';
  }
  if (from && until && until < from) {
    return 'The last day is before the first, so this would never show.';
  }
  return null;
}

const shortDate = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

/** A short summary of when a block shows, like "Dec 1 – Dec 24", or null when it always does. */
export function showingLabel({ hidden, from, until }: Showing): string | null {
  if (hidden) return 'Hidden';
  const f = from && isDate(from) ? shortDate(from) : '';
  const u = until && isDate(until) ? shortDate(until) : '';
  if (f && u) return `${f} – ${u}`;
  if (f) return `From ${f}`;
  if (u) return `Until ${u}`;
  return null;
}

/** The time zone to write as site.timezone: only when a block has a date and none is set yet. */
function timezoneToAdd(state: BuilderState): string | null {
  const tz = state.timezone;
  if (!tz || tz === 'UTC' || !isTimeZone(tz) || state.kept?.site?.['timezone']) return null;
  return state.items.some((item) => item.from || item.until) ? tz : null;
}

export type EmbedType = 'youtube' | 'spotify' | 'applemusic' | 'soundcloud';

/** Which player a link gets, or null when no supported player plays it. */
export function embedType(url: string): EmbedType | null {
  const v = withScheme(url);
  if (parseYouTubeId(v)) return 'youtube';
  if (parseSpotify(v)) return 'spotify';
  if (parseAppleMusic(v)) return 'applemusic';
  if (parseSoundCloud(v)) return 'soundcloud';
  return null;
}

export function isEmoji(value: string): boolean {
  const graphemes = [
    ...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(value.trim()),
  ];
  return graphemes.length === 1 && /\p{Extended_Pictographic}/u.test(value);
}

export { withLinkScheme, withScheme };

// YAML reads some plain words as booleans, numbers or null, and treats ": " and " #" specially.
const RESERVED = /^(true|false|yes|no|on|off|null|y|n|~)$/i;
const PLAIN = /^[\p{L}\p{N}][\p{L}\p{N}\p{M} .,'’!?&()/@+–—_-]*$/u;

/** A YAML scalar: plain when that's unambiguous, otherwise double-quoted (JSON strings are valid YAML). */
export function scalar(value: string): string {
  const v = value.trim();
  const plain = PLAIN.test(v) && !RESERVED.test(v) && !/^[-+.\d]/.test(v) && !/[:#]/.test(v);
  return plain ? v : JSON.stringify(v);
}

export function hasContent(item: Item): boolean {
  switch (item.kind) {
    case 'header':
      return !!item.title.trim();
    case 'embed':
      return !!item.url.trim();
    case 'image':
      return true;
    case 'signup':
      return !!item.source.trim();
    default:
      return !!(item.title.trim() && item.url.trim());
  }
}

function keptLines(values: Record<string, string | boolean> | undefined): string[] {
  return Object.entries(values ?? {}).map(
    ([key, value]) => `  ${key}: ${typeof value === 'boolean' ? value : scalar(value)}`,
  );
}

function section(name: string, values: Record<string, string | boolean> | undefined): string[] {
  const lines = keptLines(values);
  return lines.length ? ['', `${name}:`, ...lines] : [];
}

/** Dates are written quoted, so they stay text in any YAML reader. */
function showingLines(item: Showing): string[] {
  return [
    ...(item.hidden ? ['    hidden: true'] : []),
    ...(item.from ? [`    from: ${JSON.stringify(item.from)}`] : []),
    ...(item.until ? [`    until: ${JSON.stringify(item.until)}`] : []),
  ];
}

/** A loaded block's hidden, from and until settings. */
function showingOf(b: YamlMap): Showing {
  return {
    ...(b['hidden'] === true && { hidden: true }),
    ...(str(b['from']) && { from: str(b['from']) }),
    ...(str(b['until']) && { until: str(b['until']) }),
  };
}

export function toYaml(state: BuilderState): string {
  const avatar = state.avatar.trim();
  const kept = state.kept ?? {};
  const timezone = timezoneToAdd(state);
  const out: string[] = [
    '# yaml-language-server: $schema=./folio.schema.json',
    '# Made with the Folio config builder. Every option: docs/CONFIG.md',
    ...section('site', { ...kept.site, ...(timezone && { timezone }) }),
    '',
    'profile:',
    `  name: ${scalar(state.name || 'Your Name')}`,
  ];
  if (state.bio.trim()) out.push(`  bio: ${scalar(state.bio)}`);
  if (avatar) out.push(`  avatar: ${isEmoji(avatar) ? JSON.stringify(avatar) : scalar(avatar)}`);
  if (state.location.trim()) out.push(`  location: ${scalar(state.location)}`);

  out.push(
    '',
    'theme:',
    `  mode: ${state.mode}`,
    `  accent: ${JSON.stringify(state.accent)}`,
    `  buttons: ${state.buttons}`,
  );
  if (state.tinted) out.push('  background: tinted');
  if (state.font && state.font !== 'system') out.push(`  font: ${state.font}`);

  const socials = state.socials.filter((s) => s.value.trim());
  if (socials.length) {
    out.push('', 'socials:');
    for (const s of socials) {
      const value = s.platform === 'email' ? s.value.trim() : s.value.trim().replace(/^@/, '');
      out.push(`  ${s.platform}: ${scalar(value)}`);
    }
  }

  const items = state.items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => hasContent(item));
  if (items.length) {
    out.push('', 'blocks:');
    for (const { item, index } of items) {
      if (item.kind === 'header') {
        out.push('  - type: header', `    title: ${scalar(item.title)}`, ...showingLines(item));
        continue;
      }
      if (item.kind === 'embed') {
        const url = withScheme(item.url);
        out.push(`  - type: ${embedType(url) ?? 'youtube'}`, `    url: ${scalar(url)}`);
        if (item.title.trim()) out.push(`    title: ${scalar(item.title)}`);
        out.push(...showingLines(item));
        continue;
      }
      if (item.kind === 'signup') {
        const n = parseNewsletter(item.source);
        if (!n) continue;
        out.push('  - type: signup', `    provider: ${n.provider}`);
        out.push(
          n.provider === 'mailchimp'
            ? `    url: ${scalar(n.url)}`
            : `    account: ${scalar(n.account)}`,
        );
        if (item.title.trim()) out.push(`    title: ${scalar(item.title)}`);
        if (item.button.trim()) out.push(`    button: ${scalar(item.button)}`);
        out.push(...showingLines(item));
        continue;
      }
      if (item.kind === 'image') {
        out.push('  - type: image', `    src: ${scalar(item.src)}`, `    alt: ${scalar(item.alt)}`);
        if (item.url.trim()) out.push(`    url: ${scalar(item.url)}`);
        if (item.caption.trim()) out.push(`    caption: ${scalar(item.caption)}`);
        out.push(...showingLines(item));
        continue;
      }
      out.push('  - type: link', `    title: ${scalar(item.title)}`);
      if (item.subtitle.trim()) out.push(`    subtitle: ${scalar(item.subtitle)}`);
      out.push(`    url: ${scalar(withLinkScheme(item.url))}`);
      if (item.icon.trim()) out.push(`    icon: ${JSON.stringify(item.icon.trim())}`);
      if (state.featured === index || item.alsoFeatured) out.push('    featured: true');
      out.push(...showingLines(item));
    }
  }

  out.push(
    ...section('embeds', kept.embeds),
    ...section('redirects', kept.redirects),
    '',
    'contact:',
    `  vcard: ${state.vcard}`,
    ...keptLines(kept.contact),
    ...section('analytics', kept.analytics),
    '',
    'footer:',
    `  share: ${state.share}`,
    `  credit: ${kept.footer?.['credit'] ?? true}`,
    '',
  );
  return out.join('\n');
}

type YamlMap = { [key: string]: YamlValue };

const isMap = (v: YamlValue | undefined): v is YamlMap =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const str = (v: YamlValue | undefined): string => (typeof v === 'string' ? v : '');

/** The plain values of a map, for sections the builder writes back unchanged. */
function scalars(v: YamlValue | undefined, only?: string[]): Record<string, string | boolean> {
  if (!isMap(v)) return {};
  return Object.fromEntries(
    Object.entries(v).filter(
      ([key, value]) =>
        (typeof value === 'string' || typeof value === 'boolean') && (!only || only.includes(key)),
    ),
  ) as Record<string, string | boolean>;
}

const SECTIONS = [
  'site',
  'profile',
  'theme',
  'socials',
  'blocks',
  'embeds',
  'redirects',
  'contact',
  'analytics',
  'footer',
];

/**
 * Turns an existing folio.config.yaml (already parsed) into builder state, so people can change
 * their page here. Settings the builder has no fields for are kept and written back as they were;
 * anything it can't carry is listed in `skipped`.
 */
export function fromConfig(
  data: YamlValue,
  platforms: Platform[],
): { state: BuilderState; skipped: string[] } {
  if (!isMap(data) || !isMap(data['profile'])) {
    throw new Error('That doesn’t look like a Folio config: it has no profile section.');
  }
  const skipped: string[] = [];
  const profile = data['profile'];
  const theme = isMap(data['theme']) ? data['theme'] : {};
  const contact = isMap(data['contact']) ? data['contact'] : {};
  const footer = isMap(data['footer']) ? data['footer'] : {};
  const mode = str(theme['mode']);
  const accent = str(theme['accent']);

  const state: BuilderState = {
    ...emptyState(),
    name: str(profile['name']),
    bio: str(profile['bio']),
    location: str(profile['location']),
    avatar: str(profile['avatar']),
    mode: mode === 'light' || mode === 'dark' ? mode : 'auto',
    accent: /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(accent) ? accent : ACCENTS[0],
    buttons: theme['buttons'] === 'pill' ? 'pill' : 'rounded',
    tinted: theme['background'] === 'tinted',
    font: str(theme['font']) in FONT_STACKS ? (str(theme['font']) as Font) : 'system',
    socials: [],
    items: [],
    featured: null,
    vcard: contact['vcard'] === true,
    share: footer['share'] === true,
  };

  if (isMap(data['socials'])) {
    for (const [platform, value] of Object.entries(data['socials'])) {
      if (platforms.some((p) => p.id === platform) && str(value)) {
        state.socials.push({ platform, value: str(value) });
      } else skipped.push(`socials: ${platform}`);
    }
  }

  const blocks = Array.isArray(data['blocks']) ? data['blocks'] : [];
  for (const block of blocks) {
    const b = isMap(block) ? block : {};
    const showing: Showing & { alsoFeatured?: boolean } = showingOf(b);
    switch (b['type']) {
      case 'link':
        if (b['featured'] === true && state.featured === null) state.featured = state.items.length;
        else if (b['featured'] === true) showing.alsoFeatured = true;
        state.items.push({
          kind: 'link',
          title: str(b['title']),
          url: str(b['url']),
          subtitle: str(b['subtitle']),
          icon: str(b['icon']),
          ...showing,
        });
        break;
      case 'header':
        state.items.push({ kind: 'header', title: str(b['title']), ...showing });
        break;
      case 'youtube':
      case 'spotify':
      case 'applemusic':
      case 'soundcloud':
        state.items.push({
          kind: 'embed',
          url: str(b['url']),
          title: str(b['title']),
          ...showing,
        });
        break;
      case 'image':
        state.items.push({
          kind: 'image',
          src: str(b['src']),
          alt: str(b['alt']),
          url: str(b['url']),
          caption: str(b['caption']),
          ...showing,
        });
        break;
      case 'signup': {
        const provider = str(b['provider']);
        const account = str(b['account']);
        const n: Newsletter | null =
          provider === 'mailchimp'
            ? parseNewsletter(str(b['url']))
            : (provider === 'buttondown' || provider === 'kit' || provider === 'substack') &&
                account
              ? { provider, account }
              : null;
        state.items.push({
          kind: 'signup',
          // Anything the builder can't turn into an address shows as is, and validate flags it.
          source: n ? newsletterAddress(n) : str(b['url']) || account,
          title: str(b['title']),
          button: str(b['button']),
          ...showing,
        });
        break;
      }
      default:
        skipped.push(`a block of type “${str(b['type']) || 'unknown'}”`);
    }
  }

  const kept: Kept = {
    site: scalars(data['site']),
    contact: scalars(contact, ['phone', 'email', 'organization']),
    embeds: scalars(data['embeds']),
    redirects: scalars(data['redirects']),
    analytics: scalars(data['analytics']),
    footer: scalars(footer, ['credit']),
  };
  state.kept = Object.fromEntries(
    Object.entries(kept).filter(([, values]) => Object.keys(values).length),
  ) as Kept;

  for (const key of Object.keys(data)) if (!SECTIONS.includes(key)) skipped.push(key);
  return { state, skipped };
}

export interface PastedLinks {
  links: { title: string; url: string }[];
  socials: { platform: string; value: string }[];
  /** Lines with no link in them, and no link on the next line to name. */
  skipped: string[];
}

/** host/path without www., m. or a trailing slash, for comparing profile addresses. */
function bare(url: string): string | null {
  try {
    const u = new URL(withScheme(url));
    // URL lowercases the host; the path keeps its capitals, since usernames can have them.
    return `${u.hostname.replace(/^(www|m)\./, '')}${u.pathname.replace(/\/$/, '')}`;
  } catch {
    return null;
  }
}

/** The platform and username when a link is someone's profile, like instagram.com/jane. */
function profileOf(url: string, platforms: Platform[]): { platform: string; value: string } | null {
  const target = bare(url);
  if (!target) return null;
  for (const p of platforms) {
    if (!p.profile?.includes('HANDLE') || p.profile.startsWith('mailto:')) continue;
    const pattern = (bare(p.profile) ?? '')
      .replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
      .replace(/handle/i, '([\\w.-]+)'); // Lowercased when it's in the host, like HANDLE.substack.com
    const handle = new RegExp(`^${pattern}$`).exec(target)?.[1];
    if (handle) return { platform: p.id, value: handle };
  }
  return null;
}

// A link inside a line: a web address (with or without https://), or mailto:, tel: or sms:.
const LINK_IN_LINE =
  /(?:https?:\/\/\S+|(?:mailto|tel|sms):\S+|(?:[\w-]+\.)+[a-z]{2,}(?:[/?#]\S*)?)$/i;
const MARKDOWN_LINK = /^\[([^\]]+)\]\((\S+)\)$/;
// Bullets and numbering in front of a line, and separators between a title and its link.
const BULLET = /^(?:[-*•·]|\d+[.)])\s+/;
const SEPARATOR = /[\s:|·•–—-]+$/;

/**
 * Turns a pasted list into link buttons and social accounts: "Title - link" (or with :, |, –),
 * Markdown links, or a bare link under the line that names it. A profile link with no title of
 * its own goes under socials instead, and so does an email address on its own.
 */
export function parseLinkList(text: string, platforms: Platform[]): PastedLinks {
  const result: PastedLinks = { links: [], socials: [], skipped: [] };
  const seen = new Set<string>();
  let pending: string | null = null;

  const flush = () => {
    if (pending) result.skipped.push(pending);
    pending = null;
  };

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(BULLET, '');
    if (!line) continue;
    if (EMAIL.test(line)) {
      flush();
      if (!result.socials.some((s) => s.platform === 'email')) {
        result.socials.push({ platform: 'email', value: line });
      }
      continue;
    }
    const markdown = MARKDOWN_LINK.exec(line);
    const found = markdown ? null : LINK_IN_LINE.exec(line);
    let url = markdown?.[2] ?? found?.[0];
    let title = markdown?.[1] ?? (found ? line.slice(0, found.index).replace(SEPARATOR, '') : '');
    if (!url) {
      flush();
      pending = line;
      continue;
    }

    url = withLinkScheme(url);
    const profile = title || pending ? null : profileOf(url, platforms);
    if (profile) {
      if (!result.socials.some((s) => s.platform === profile.platform))
        result.socials.push(profile);
      continue;
    }
    title ||= pending ?? bare(url) ?? url;
    pending = null;
    const key = bare(url) ?? url;
    if (seen.has(key)) continue;
    seen.add(key);
    result.links.push({ title, url });
  }
  flush();
  return result;
}
