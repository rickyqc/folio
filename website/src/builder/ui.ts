// Wires the builder form to its live preview and YAML output. Lists are re-rendered only when
// rows are added, removed or moved, so typing never loses focus.
import { readableTextOn } from '../../../src/lib/color.ts';
import { FONT_STACKS } from '../../../src/lib/fonts.ts';
import {
  OG_AVATAR,
  OG_BACKGROUND,
  OG_GAP,
  OG_MUTED,
  OG_PADDING,
  OG_TEXT,
  OG_TEXT_WIDTH,
  cardInitials,
  mixWithWhite,
  nameFontSize,
} from '../../../src/lib/og-layout.ts';
import {
  embedType,
  emptyState,
  fromConfig,
  hasContent,
  parseLinkList,
  isEmoji,
  toYaml,
  validate,
  isImageFile,
  showingLabel,
  withLinkScheme,
  withScheme,
  type BuilderState,
  type Issue,
  type Item,
  type Platform,
  type Showing,
} from './model';
import { parseYamlLite } from './yaml-lite';

type Icon = { kind: 'fill' | 'stroke'; path: string } | { kind: 'emoji'; char: string };
type PlatformWithIcon = Platform & { icon: Icon };

const STORAGE_KEY = 'folio-builder-v1';

const EMBED_LABELS = {
  youtube: '▶ YouTube',
  spotify: '♫ Spotify',
  applemusic: '♫ Apple Music',
  soundcloud: '♫ SoundCloud',
} as const;

const TEMPLATES: Record<Item['kind'], string> = {
  link: 'tpl-link',
  header: 'tpl-header',
  embed: 'tpl-embed',
  image: 'tpl-image',
  signup: 'tpl-signup',
};

/** What each "+ Add" button adds to the list. */
const NEW_ITEMS: Record<string, () => Item> = {
  'add-link': () => ({ kind: 'link', title: '', url: '', subtitle: '', icon: '' }),
  'add-header': () => ({ kind: 'header', title: '' }),
  'add-embed': () => ({ kind: 'embed', url: '', title: '' }),
  'add-signup': () => ({ kind: 'signup', source: '', title: '', button: '' }),
};

/** Blocks that get the "Hide or schedule" fields. Images are edited on GitHub. */
const SCHEDULABLE = new Set<Item['kind']>(['link', 'header', 'embed', 'signup']);

/** Shows what's set in a block's "Hide or schedule" summary, and opens it when anything is. */
function syncWhen(row: HTMLElement, item: Showing, open = false): void {
  const when = row.querySelector<HTMLDetailsElement>('.when');
  if (!when) return;
  const label = showingLabel(item);
  when.classList.toggle('is-set', !!label);
  (when.querySelector('[data-when-label]') as HTMLElement).textContent = label
    ? `${label} · change`
    : 'Hide or schedule';
  if (open && label) when.open = true;
}

/** The visitor's time zone, so scheduled blocks change at their midnight, not UTC's. */
function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return 'UTC'; // The schema's default, so nothing is written.
  }
}

function load(): BuilderState {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return { ...emptyState(), ...(JSON.parse(saved) as Partial<BuilderState>) };
  } catch {
    // Private mode or blocked storage: start fresh.
  }
  return emptyState();
}

function save(state: BuilderState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Not saving a draft is fine.
  }
}

const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

function svg(icon: Icon): string {
  if (icon.kind === 'emoji') return `<span>${escape(icon.char)}</span>`;
  const paint =
    icon.kind === 'fill'
      ? 'fill="currentColor"'
      : 'fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"';
  return `<svg viewBox="0 0 24 24" ${paint}><path d="${icon.path}"/></svg>`;
}

function initials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .map((p) => p[0] ?? '')
      .join('')
      .slice(0, 2)
      .toUpperCase() || '🙂'
  );
}

export function mountBuilder(root: HTMLElement): void {
  const platforms = JSON.parse(
    document.getElementById('builder-platforms')?.textContent ?? '[]',
  ) as PlatformWithIcon[];
  const form = root.querySelector('form') as HTMLFormElement;
  const preview = root.querySelector('[data-preview]') as HTMLElement;
  const ogCard = root.querySelector<HTMLElement>('[data-og]');
  const yamlOut = root.querySelector('[data-yaml]') as HTMLElement;
  const status = root.querySelector('[data-status]') as HTMLElement;
  const socialList = root.querySelector('[data-list="socials"]') as HTMLElement;
  const itemList = root.querySelector('[data-list="items"]') as HTMLElement;
  const template = (id: string) =>
    (document.getElementById(id) as HTMLTemplateElement).content.firstElementChild as HTMLElement;

  const importSheet = root.querySelector('[data-import-sheet]') as HTMLDialogElement;
  const importText = root.querySelector('[data-import-text]') as HTMLTextAreaElement;
  const importError = root.querySelector('[data-import-error]') as HTMLElement;
  const pasteSheet = root.querySelector('[data-paste-sheet]') as HTMLDialogElement;
  const pasteText = root.querySelector('[data-paste-text]') as HTMLTextAreaElement;
  const pasteError = root.querySelector('[data-paste-error]') as HTMLElement;

  let state = load();
  state.timezone ??= browserTimeZone();
  // Errors show for fields someone has left, or everywhere after they try to copy.
  const touched = new Set<string>();
  let attempted = false;

  // Simple fields
  const text = (name: keyof BuilderState) =>
    form.elements.namedItem(name as string) as HTMLInputElement;
  const radio = (name: string, value: string) => {
    const input = [...form.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)].find(
      (r) => r.value === value,
    );
    if (input) input.checked = true;
    return !!input;
  };

  /** A photo from a loaded config gets its own choice, so it isn't lost. */
  function photoOption(avatar: string): void {
    root.querySelector('[data-photo-option]')?.remove();
    if (!avatar || isEmoji(avatar)) return;
    const option = template('tpl-photo').cloneNode(true) as HTMLElement;
    const input = option.querySelector('input') as HTMLInputElement;
    input.value = avatar;
    input.setAttribute('aria-label', `Your photo (${avatar})`);
    option.title = `Your photo (${avatar})`;
    root.querySelector('.avatar-option')?.after(option);
  }

  function fillForm(): void {
    for (const key of ['name', 'bio', 'location'] as const) text(key).value = state[key];
    photoOption(state.avatar);
    radio('avatar', state.avatar);
    radio('mode', state.mode);
    radio('buttons', state.buttons);
    radio('font', state.font ?? 'system');
    for (const r of form.querySelectorAll<HTMLInputElement>('input[name="accent"]'))
      r.checked = false;
    if (!radio('accent', state.accent))
      text('accentCustom' as keyof BuilderState).value = state.accent;
    text('tinted').checked = state.tinted ?? false;
    text('vcard').checked = state.vcard;
    text('share').checked = state.share;
  }
  fillForm();

  function renderSocials(): void {
    socialList.replaceChildren(
      ...state.socials.map((s, i) => {
        const row = template('tpl-social').cloneNode(true) as HTMLElement;
        row.dataset['index'] = String(i);
        row.dataset['field'] = `social-${i}`;
        const select = row.querySelector('select') as HTMLSelectElement;
        select.innerHTML = platforms
          .map((p) => `<option value="${p.id}">${escape(p.label)}</option>`)
          .join('');
        select.value = s.platform;
        const input = row.querySelector('input') as HTMLInputElement;
        input.value = s.value;
        placeholderFor(input, s.platform);
        return row;
      }),
    );
  }

  function placeholderFor(input: HTMLInputElement, platformId: string): void {
    const p = platforms.find((x) => x.id === platformId);
    input.placeholder = p
      ? p.needsUrl
        ? p.example
        : `Username, e.g. ${p.example.replace(/"/g, '')}`
      : '';
    input.inputMode = platformId === 'email' ? 'email' : p?.needsUrl ? 'url' : 'text';
  }

  function renderItems(): void {
    itemList.replaceChildren(
      ...state.items.map((item, i) => {
        const row = template(TEMPLATES[item.kind]).cloneNode(true) as HTMLElement;
        row.dataset['index'] = String(i);
        if (SCHEDULABLE.has(item.kind)) {
          const main = row.querySelector('.item-main') as HTMLElement;
          main.insertBefore(template('tpl-when').cloneNode(true), main.querySelector('.error'));
        }
        for (const el of row.querySelectorAll<HTMLElement>('[data-text]')) {
          el.textContent = String(
            (item as unknown as Record<string, string>)[el.dataset['text'] ?? ''] ?? '',
          );
        }
        for (const input of row.querySelectorAll<HTMLInputElement>('input[data-key]')) {
          const key = input.dataset['key'] as keyof Item;
          const value = (item as unknown as Record<string, string | boolean>)[key];
          if (input.type === 'checkbox') input.checked = value === true;
          else input.value = String(value ?? '');
          input.dataset['field'] = `item-${i}-${key}`;
        }
        syncWhen(row, item, true);
        const star = row.querySelector<HTMLButtonElement>('[data-action="feature"]');
        star?.setAttribute('aria-pressed', String(state.featured === i));
        (row.querySelector('[data-action="up"]') as HTMLButtonElement).disabled = i === 0;
        (row.querySelector('[data-action="down"]') as HTMLButtonElement).disabled =
          i === state.items.length - 1;
        return row;
      }),
    );
  }

  const initialsChip = root.querySelector<HTMLElement>('[data-initials]');

  function renderPreview(): void {
    if (initialsChip) initialsChip.textContent = state.name.trim() ? initials(state.name) : 'Aa';
    const accent = state.accent;
    preview.dataset['mode'] = state.mode;
    preview.dataset['buttons'] = state.buttons;
    preview.dataset['background'] = state.tinted ? 'tinted' : 'plain';
    preview.style.setProperty('--p-accent', accent);
    preview.style.setProperty('--p-on-accent', readableTextOn(accent));
    preview.style.setProperty('--font', FONT_STACKS[state.font] ?? FONT_STACKS.system);
    preview.dataset['font'] = state.font;

    const name = state.name.trim();
    const socials = state.socials
      .filter((s) => s.value.trim())
      .map((s) => platforms.find((p) => p.id === s.platform))
      .filter((p): p is PlatformWithIcon => !!p)
      .map((p) => svg(p.icon))
      .join('');

    // Hidden blocks stay off the preview, as on the page. Dated ones show with their dates.
    const filled = state.items
      .map((item, i) => ({ item, i }))
      .filter(({ item }) => hasContent(item) && !item.hidden);
    const blocks = filled.length
      ? filled
          .map(({ item, i }) => {
            const dates = showingLabel(item);
            const tag = dates ? `<span class="bp-when">${escape(dates)}</span>` : '';
            return tag + blockHtml(item, i);
          })
          .join('')
      : `<div class="bp-link is-featured bp-placeholder">Your first link</div><div class="bp-link bp-placeholder">Another link</div>`;

    function blockHtml(item: Item, i: number): string {
      if (item.kind === 'header') return `<p class="bp-header">${escape(item.title)}</p>`;
      if (item.kind === 'signup') {
        const title = item.title.trim()
          ? `<p class="bp-signup-title">${escape(item.title)}</p>`
          : '';
        const button = escape(item.button.trim() || 'Subscribe');
        return `<div class="bp-signup">${title}<div class="bp-signup-row"><span>you@example.com</span><b>${button}</b></div></div>`;
      }
      if (item.kind === 'image') {
        return `<div class="bp-media">🖼️ ${escape(item.caption || item.alt)}</div>`;
      }
      if (item.kind === 'embed') {
        const kind = embedType(item.url);
        const label = kind ? EMBED_LABELS[kind] : '▶';
        const title = item.title.trim() ? ` · ${escape(item.title)}` : '';
        return `<div class="bp-media">${label}${title}</div>`;
      }
      const iconValue = item.icon.trim();
      const platform = platforms.find((p) => p.id === iconValue);
      const icon = platform
        ? `<span class="bp-icon">${svg(platform.icon)}</span>`
        : isEmoji(iconValue)
          ? `<span class="bp-icon">${escape(iconValue)}</span>`
          : isImageFile(iconValue)
            ? // The picture lives in the owner's repo, so the preview shows where it goes.
              `<span class="bp-icon bp-thumb" title="${escape(iconValue)}"></span>`
            : '';
      const sub = item.subtitle.trim() ? `<small>${escape(item.subtitle)}</small>` : '';
      const featured = state.featured === i ? ' is-featured' : '';
      return `<div class="bp-link${featured}">${icon}${escape(item.title)}${sub}</div>`;
    }

    const foot = [state.vcard && 'Save contact', state.share && 'Share']
      .filter(Boolean)
      .map((label) => `<span class="bp-pill">${label}</span>`)
      .join('');

    preview.innerHTML = `
      <div class="bp-avatar${state.avatar ? ' is-emoji' : ''}">${escape(avatarText(state))}</div>
      <p class="bp-name${name ? '' : ' bp-placeholder'}">${escape(name || 'Your name')}</p>
      ${state.bio.trim() ? `<p class="bp-bio">${escape(state.bio)}</p>` : name ? '' : '<p class="bp-bio bp-placeholder">One line about you</p>'}
      ${state.location.trim() ? `<p class="bp-loc">${escape(state.location)}</p>` : ''}
      ${socials ? `<div class="bp-socials">${socials}</div>` : ''}
      <div class="bp-blocks">${blocks}</div>
      ${foot ? `<div class="bp-foot">${foot}</div>` : ''}
      <p class="bp-credit">Made with Folio</p>`;
    if (ogCard) ogCard.innerHTML = shareCard(state);
  }

  function renderOutput(): Issue[] {
    const issues = validate(state, platforms);
    for (const el of root.querySelectorAll('.invalid')) el.classList.remove('invalid');
    for (const el of root.querySelectorAll<HTMLElement>('.error')) el.textContent = '';
    for (const issue of issues) {
      if (!attempted && !touched.has(issue.field)) continue;
      const target = root.querySelector<HTMLElement>(`[data-field="${issue.field}"]`);
      if (!target) continue;
      target.classList.add('invalid');
      const holder = target.matches('input') ? target.closest('.item, .field') : target;
      const error = holder?.querySelector<HTMLElement>('.error');
      if (error && !error.textContent) error.textContent = issue.message;
    }
    if (attempted && issues.length) {
      status.textContent =
        issues.length === 1
          ? 'Fix the highlighted field to get your config.'
          : `Fix the ${issues.length} highlighted fields to get your config.`;
    } else if (attempted) {
      status.textContent = '';
    }
    yamlOut.textContent = toYaml(state);
    return issues;
  }

  /** Before copying or downloading: shows every problem and jumps to the first. */
  function ready(): boolean {
    attempted = true;
    const issues = renderOutput();
    const first = issues[0];
    if (!first) return true;
    const target = root.querySelector<HTMLElement>(`[data-field="${first.field}"]`);
    (target?.matches('input') ? target : target?.querySelector('input'))?.focus();
    return false;
  }

  function update(): void {
    renderPreview();
    renderOutput();
    save(state);
  }

  function renderAll(): void {
    renderSocials();
    renderItems();
    update();
  }

  form.addEventListener('input', (event) => {
    const el = event.target as HTMLInputElement | HTMLSelectElement;
    const row = el.closest<HTMLElement>('[data-index]');
    if (row && socialList.contains(row)) {
      const social = state.socials[Number(row.dataset['index'])];
      if (!social) return;
      if (el.dataset['key'] === 'platform') {
        social.platform = el.value;
        placeholderFor(row.querySelector('input') as HTMLInputElement, el.value);
      } else social.value = el.value;
    } else if (row && itemList.contains(row)) {
      const item = state.items[Number(row.dataset['index'])];
      const key = el.dataset['key'];
      if (item && key) {
        const fields = item as unknown as Record<string, string | boolean | undefined>;
        const checkbox = el instanceof HTMLInputElement && el.type === 'checkbox';
        // Unset hidden and dates are left out, so they never reach the YAML.
        if (checkbox) fields[key] = el.checked || undefined;
        else if (key === 'from' || key === 'until') {
          fields[key] = el.value || undefined;
          // Date pickers can keep focus after a pick, so a clash shows straight away.
          touched.add(`item-${row.dataset['index']}-until`);
        } else fields[key] = el.value;
        syncWhen(row, item);
      }
    } else if (el.name === 'accent') {
      state.accent = el.value;
    } else if (el.name === 'accentCustom') {
      state.accent = el.value;
      for (const r of form.querySelectorAll<HTMLInputElement>('input[name="accent"]'))
        r.checked = false;
    } else if (el.name === 'mode') state.mode = el.value as BuilderState['mode'];
    else if (el.name === 'buttons') state.buttons = el.value as BuilderState['buttons'];
    else if (el.name === 'font') state.font = el.value as BuilderState['font'];
    else if (el.name === 'vcard' || el.name === 'share' || el.name === 'tinted')
      state[el.name] = (el as HTMLInputElement).checked;
    else if (el.name in state) (state as unknown as Record<string, string>)[el.name] = el.value;
    update();
  });

  // Mark fields as touched when someone leaves them, and add https:// to links.
  form.addEventListener('focusout', (event) => {
    const el = event.target as HTMLInputElement;
    const field = el.closest<HTMLElement>('[data-field]')?.dataset['field'];
    if (field && !touched.has(field)) {
      touched.add(field);
      renderOutput();
    }
    if (el.dataset['key'] !== 'url') return;
    const index = Number(el.closest<HTMLElement>('[data-index]')?.dataset['index']);
    const item = state.items[index];
    if (item?.kind !== 'link' && item?.kind !== 'embed') return;
    const fixed = item.kind === 'link' ? withLinkScheme(item.url) : withScheme(item.url);
    if (fixed !== item.url) {
      item.url = el.value = fixed;
      update();
    }
  });

  root.addEventListener('click', async (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-action]');
    if (!button) return;
    const action = button.dataset['action'];
    const index = Number(button.closest<HTMLElement>('[data-index]')?.dataset['index']);
    const inSocials = socialList.contains(button);

    if (action === 'add-social') {
      const used = new Set(state.socials.map((s) => s.platform));
      const next = ['instagram', 'tiktok', 'youtube', 'x', 'email', 'linkedin', 'github'].find(
        (p) => !used.has(p),
      );
      state.socials.push({ platform: next ?? 'website', value: '' });
      renderSocials();
      (socialList.lastElementChild?.querySelector('input') as HTMLInputElement | null)?.focus();
    } else if (action && action in NEW_ITEMS) {
      state.items.push(NEW_ITEMS[action]?.() as Item);
      renderItems();
      (itemList.lastElementChild?.querySelector('input') as HTMLInputElement | null)?.focus();
    } else if (action === 'remove') {
      if (inSocials) {
        state.socials.splice(index, 1);
        renderSocials();
      } else {
        state.items.splice(index, 1);
        if (state.featured === index) state.featured = null;
        else if (state.featured !== null && state.featured > index) state.featured--;
        renderItems();
      }
    } else if (action === 'up' || action === 'down') {
      const to = action === 'up' ? index - 1 : index + 1;
      const [moved] = state.items.splice(index, 1);
      if (!moved) return;
      state.items.splice(to, 0, moved);
      if (state.featured === index) state.featured = to;
      else if (state.featured === to) state.featured = index;
      renderItems();
      (
        itemList.children[to]?.querySelector(
          `[data-action="${action}"]`,
        ) as HTMLButtonElement | null
      )?.focus();
    } else if (action === 'feature') {
      state.featured = state.featured === index ? null : index;
      renderItems();
    } else if (action === 'reset') {
      if (!confirm('Clear everything and start over?')) return;
      state = { ...emptyState(), timezone: browserTimeZone() };
      touched.clear();
      attempted = false;
      status.textContent = '';
      fillForm();
      renderAll();
      return;
    } else if (action === 'open-paste') {
      pasteError.textContent = '';
      pasteSheet.showModal();
      return;
    } else if (action === 'paste') {
      const { links, socials, skipped } = parseLinkList(pasteText.value, platforms);
      if (!links.length && !socials.length) {
        pasteError.textContent =
          'No links found. Put each on its own line, like: Shop my prints - https://…';
        return;
      }
      // Pasted rows replace the empty rows a new builder starts with.
      const featuredItem = state.featured === null ? null : state.items[state.featured];
      state.items = state.items.filter(hasContent);
      state.featured = featuredItem ? state.items.indexOf(featuredItem) : null;
      if (state.featured === -1) state.featured = null;
      state.items.push(...links.map((l): Item => ({ kind: 'link', subtitle: '', icon: '', ...l })));
      state.socials = state.socials.filter((s) => s.value.trim());
      for (const social of socials) {
        if (!state.socials.some((s) => s.platform === social.platform)) state.socials.push(social);
      }
      pasteSheet.close();
      pasteText.value = '';
      renderAll();
      const added = [
        links.length && `${links.length} link${links.length === 1 ? '' : 's'}`,
        socials.length && `${socials.length} social account${socials.length === 1 ? '' : 's'}`,
      ].filter(Boolean);
      status.textContent = `Added ${added.join(' and ')}.${
        skipped.length ? ` Left out lines with no link: ${skipped.join(', ')}.` : ''
      } Check the titles, then tap ★ on your most important one.`;
      return;
    } else if (action === 'open-import') {
      importError.textContent = '';
      importSheet.showModal();
      return;
    } else if (action === 'import') {
      try {
        const loaded = fromConfig(parseYamlLite(importText.value), platforms);
        state = { ...loaded.state, timezone: browserTimeZone() };
        touched.clear();
        attempted = false;
        fillForm();
        renderAll();
        importSheet.close();
        importText.value = '';
        status.textContent = loaded.skipped.length
          ? `Loaded your config. Left out, since the builder can’t write them: ${loaded.skipped.join(', ')}.`
          : 'Loaded your config. Change anything, then copy it back.';
        text('name').focus();
      } catch (error) {
        importError.textContent =
          error instanceof Error ? error.message : 'That file couldn’t be read.';
      }
      return;
    } else if (action === 'copy') {
      if (!ready()) return;
      try {
        await navigator.clipboard.writeText(toYaml(state));
        status.textContent = 'Copied. Now paste it into folio.config.yaml in your repo.';
      } catch {
        (root.querySelector('details.file') as HTMLDetailsElement).open = true;
        status.textContent = 'Copying was blocked. Select the file below and copy it instead.';
      }
      return;
    } else if (action === 'download') {
      if (!ready()) return;
      const url = URL.createObjectURL(new Blob([toYaml(state)], { type: 'text/yaml' }));
      const a = Object.assign(document.createElement('a'), {
        href: url,
        download: 'folio.config.yaml',
      });
      a.click();
      URL.revokeObjectURL(url);
      status.textContent =
        'Downloaded folio.config.yaml. Upload it to your repo to replace the old one.';
      return;
    } else {
      return;
    }
    update();
  });

  renderAll();
  mountPreviewSheet(root, () => avatarText(state));
}

/** n pixels of the real 1200×630 share card, at the preview's width. */
const u = (n: number) => `calc(${n} * var(--u))`;

/**
 * The share card as HTML, laid out with the same numbers as og-image.ts. A photo lives in the
 * owner's repo, so it shows as a camera; the real card uses the photo.
 */
function shareCard(state: BuilderState): string {
  const name = state.name.trim() || 'Your Name';
  const avatar = state.avatar.trim();
  const accent = state.accent;
  const onAccent = readableTextOn(accent);
  const circle = `width:${u(OG_AVATAR)};height:${u(OG_AVATAR)}`;
  const avatarHtml = isEmoji(avatar)
    ? `<div class="og-avatar" style="${circle};background:${mixWithWhite(accent, 0.16)};font-size:${u(130)}">${escape(avatar)}</div>`
    : avatar
      ? `<div class="og-avatar" style="${circle};background:#e8e8ed;font-size:${u(96)}">📷</div>`
      : `<div class="og-avatar" style="${circle};background:${accent};color:${onAccent};font-size:${u(88)}">${escape(cardInitials(name))}</div>`;
  const keptUrl = state.kept?.site?.['url'];
  let host = 'my-folio.vercel.app';
  if (typeof keptUrl === 'string' && URL.canParse(keptUrl)) {
    const url = new URL(keptUrl);
    host = url.host + url.pathname.replace(/\/$/, '');
  }
  const bio = state.bio.trim()
    ? `<div class="og-bio" style="font-size:${u(36)};color:${OG_MUTED};line-height:1.3;letter-spacing:-0.01em;-webkit-line-clamp:3">${escape(state.bio.trim())}</div>`
    : '';
  return `<div style="display:flex;align-items:center;width:100%;height:100%;padding:0 ${u(OG_PADDING)};gap:${u(OG_GAP)};background:${OG_BACKGROUND};color:${OG_TEXT}">
    ${avatarHtml}
    <div class="og-text" style="width:${u(OG_TEXT_WIDTH)};gap:${u(20)}">
      <div class="og-name" style="font-size:${u(nameFontSize(name))};font-weight:600;letter-spacing:-0.03em;line-height:1.05;-webkit-line-clamp:2">${escape(name)}</div>
      ${bio}
      <div class="og-host" style="margin-top:${u(16)};padding:${u(12)} ${u(28)};background:${accent};color:${onAccent};font-size:${u(30)}">${escape(host)}</div>
    </div>
  </div>`;
}

/** What the avatar circle shows: the emoji, a camera for a photo, or initials. */
function avatarText(state: BuilderState): string {
  const avatar = state.avatar.trim();
  if (!avatar) return initials(state.name);
  return isEmoji(avatar) ? avatar : '📷';
}

/**
 * On phones the preview is below a long form. While the form is on screen (and the preview
 * isn't), a floating button opens the same preview in a bottom sheet.
 */
function mountPreviewSheet(root: HTMLElement, avatar: () => string): void {
  const fab = document.querySelector<HTMLButtonElement>('[data-preview-fab]');
  const sheet = document.querySelector<HTMLDialogElement>('[data-preview-sheet]');
  const body = sheet?.querySelector<HTMLElement>('[data-sheet-body]');
  const phone = root.querySelector<HTMLElement>('.preview-phone');
  const form = root.querySelector('form');
  const output = root.querySelector('.output');
  const fabAvatar = document.querySelector<HTMLElement>('[data-fab-avatar]');
  if (!fab || !sheet || !body || !phone || !form || !output || !('IntersectionObserver' in window))
    return;

  const home = phone.parentElement as HTMLElement;
  const after = phone.nextSibling;
  fab.hidden = false;

  let formVisible = false;
  let outputVisible = false;
  // Hidden while typing: on phones the keyboard would push it over the field being edited.
  let typing = false;
  const sync = () => {
    fab.classList.toggle('is-shown', formVisible && !outputVisible && !typing && !sheet.open);
    fab.tabIndex = fab.classList.contains('is-shown') ? 0 : -1;
  };
  new IntersectionObserver(([entry]) => {
    formVisible = !!entry?.isIntersecting;
    sync();
  }).observe(form);
  new IntersectionObserver(([entry]) => {
    outputVisible = !!entry?.isIntersecting;
    sync();
  }).observe(output);

  fab.addEventListener('click', () => {
    body.append(phone);
    sheet.showModal();
    sync();
  });
  sheet.addEventListener('close', () => {
    home.insertBefore(phone, after);
    sync();
  });
  // Tapping the dimmed backdrop closes the sheet too.
  sheet.addEventListener('click', (event) => {
    if (event.target === sheet) sheet.close();
  });
  form.addEventListener('input', () => {
    if (fabAvatar) fabAvatar.textContent = avatar();
  });
  const isTextField = (el: EventTarget | null) =>
    el instanceof HTMLInputElement && !['radio', 'checkbox', 'color'].includes(el.type);
  form.addEventListener('focusin', (event) => {
    typing = isTextField(event.target);
    sync();
  });
  form.addEventListener('focusout', () => {
    typing = false;
    sync();
  });
  if (fabAvatar) fabAvatar.textContent = avatar();
}
