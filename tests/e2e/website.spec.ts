import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { parseConfig } from '../../src/config/load.ts';

const publicDir = resolve(import.meta.dirname, '../../public');

test.beforeEach(async ({ page, context }) => {
  await page.route(/^(?!http:\/\/localhost:4401\/)/, (route) => route.abort());
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: 'http://localhost:4401',
  });
  await page.goto('http://localhost:4401/build/');
});

test('the config builder makes a file Folio accepts, with a live preview', async ({ page }) => {
  const builder = page.locator('.builder');
  const preview = builder.locator('[data-preview]');
  const copy = builder.getByRole('button', { name: 'Copy my config' });

  // Nothing filled in yet: placeholders in the preview, and no scolding before anyone types.
  await expect(preview).toContainText('Your name');
  await expect(builder.getByText('Add your name.')).toBeHidden();
  await copy.click();
  await expect(builder.getByText('Add your name.')).toBeVisible();
  await expect(builder.getByLabel('Name', { exact: true })).toBeFocused();

  await builder.getByLabel('Name', { exact: true }).fill('Riley Chen');
  await builder.getByLabel(/One line about you/).fill('Barista: latte art & #coffee');
  await expect(preview).toContainText('Riley Chen');
  // Starts on an emoji; initials and other emoji are one tap away.
  await expect(preview.locator('.bp-avatar')).toHaveText('👩‍🎨');
  await builder.getByRole('radio', { name: 'Your initials' }).check({ force: true });
  await expect(preview.locator('.bp-avatar')).toHaveText('RC');
  await builder.getByRole('radio', { name: 'Cook 👨‍🍳' }).check({ force: true });
  await expect(preview.locator('.bp-avatar')).toHaveText('👨‍🍳');

  await builder.getByRole('radio', { name: 'Dark' }).check({ force: true });
  await builder.getByRole('radio', { name: 'Pill' }).check({ force: true });
  await builder.getByRole('checkbox', { name: 'Tint the background with my color' }).check();
  await builder.getByRole('radio', { name: 'Serif' }).check({ force: true });
  await expect(builder.locator('[data-preview]')).toHaveCSS('font-family', /^ui-serif/);
  await builder.getByRole('radio', { name: '#ff375f' }).check({ force: true });

  await builder.getByLabel('Username or link').first().fill('@rileymakes');
  await builder.getByRole('button', { name: '+ Add an account' }).click();
  await builder.getByLabel('Username or link').nth(1).fill('riley@example.com');
  await builder.getByLabel('Platform').nth(1).selectOption('email');
  await expect(preview.locator('.bp-socials svg')).toHaveCount(2);

  const titles = builder.getByLabel('Button text');
  const links = builder.getByLabel('Link', { exact: true });
  await titles.nth(0).fill('Book a class');
  await links.nth(0).fill('example.com/book');
  await links.nth(0).blur();
  await expect(links.nth(0)).toHaveValue('https://example.com/book');
  await titles.nth(1).fill('Shop beans');
  await links.nth(1).fill('not a link');
  await links.nth(1).blur();
  await expect(
    builder.getByText('Use a web address, or mailto:you@example.com or tel:+15550100.'),
  ).toBeVisible();
  await links.nth(1).fill('https://example.com/beans');
  await expect(
    builder.getByText('Use a web address, or mailto:you@example.com or tel:+15550100.'),
  ).toBeHidden();

  // Highlight the second link and add a heading above it.
  await builder.getByRole('button', { name: 'Highlight this link' }).nth(1).click();
  await builder.getByRole('button', { name: '+ Add a section heading' }).click();
  await builder.getByLabel('Section heading').fill('Shop');
  await builder.getByRole('button', { name: 'Move up' }).last().click();
  await expect(preview.locator('.bp-blocks > *')).toHaveText([
    'Book a class',
    'Shop',
    'Shop beans',
  ]);
  await expect(preview.locator('.bp-link.is-featured')).toHaveText('Shop beans');
  await expect(preview).toHaveAttribute('data-mode', 'dark');

  await copy.click();
  await expect(builder.getByText(/Copied/)).toBeVisible();
  const yaml = await page.evaluate(() => navigator.clipboard.readText());

  const config = parseConfig(yaml, { publicDir });
  expect(config.profile).toMatchObject({
    name: 'Riley Chen',
    bio: 'Barista: latte art & #coffee',
    emoji: '👨‍🍳',
  });
  expect(config.theme).toEqual({
    mode: 'dark',
    accent: '#ff375f',
    buttons: 'pill',
    background: 'tinted',
    font: 'serif',
  });
  expect(config.socials.map((s) => s.url)).toEqual([
    'https://instagram.com/rileymakes',
    'mailto:riley@example.com',
  ]);
  expect(config.blocks).toMatchObject([
    { type: 'link', title: 'Book a class', url: 'https://example.com/book', featured: false },
    { type: 'header', title: 'Shop' },
    { type: 'link', title: 'Shop beans', featured: true },
  ]);

  // The draft survives a reload.
  await page.reload();
  await expect(builder.getByLabel('Name', { exact: true })).toHaveValue('Riley Chen');
});

test('loading an existing config fills the builder and writes it back', async ({ page }) => {
  const builder = page.locator('.builder');
  await builder.getByRole('button', { name: 'Load your current config' }).click();
  const sheet = page.getByRole('dialog', { name: 'Load your current config' });
  const box = sheet.getByLabel('Your folio.config.yaml');

  await box.fill('profile:\n  bio: |\n    two lines\n');
  await sheet.getByRole('button', { name: 'Load it' }).click();
  await expect(sheet.getByText(/^Line 2:/)).toBeVisible();

  const yaml = readFileSync(resolve(import.meta.dirname, '../fixtures/full.config.yaml'), 'utf8');
  await box.fill(yaml);
  await sheet.getByRole('button', { name: 'Load it' }).click();
  await expect(sheet).toBeHidden();
  await expect(builder.getByLabel('Name', { exact: true })).toHaveValue('Sam Rivera');
  await expect(builder.getByRole('radio', { name: 'Your photo (avatar.svg)' })).toBeChecked();
  await expect(builder.getByText('Sam in the studio', { exact: true })).toBeVisible();

  await builder.getByRole('button', { name: '+ Add a video or song' }).click();
  await builder
    .getByLabel('Video or music link')
    .last()
    .fill('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC');
  await expect(builder.locator('[data-preview] .bp-media').last()).toContainText('Spotify');

  await builder.getByRole('button', { name: 'Copy my config' }).click();
  const copied = parseConfig(await page.evaluate(() => navigator.clipboard.readText()), {
    publicDir,
  });
  const original = parseConfig(yaml, { publicDir });
  expect(copied.blocks.slice(0, -1)).toEqual(original.blocks);
  expect(copied.blocks.at(-1)).toMatchObject({ type: 'spotify' });
  expect({ ...copied, blocks: [] }).toEqual({ ...original, blocks: [] });
});

// A fixed time zone, since the builder writes the visitor's own (and nothing for UTC, as on CI).
test.describe('in New York', () => {
  test.use({ timezoneId: 'America/New_York' });

  test('blocks can be hidden or scheduled, and the share card follows the form', async ({
    page,
  }) => {
    const builder = page.locator('.builder');
    const preview = builder.locator('[data-preview]');
    await builder.getByLabel('Name', { exact: true }).fill('Riley Chen');
    await builder.getByLabel('Button text').nth(0).fill('Holiday sale');
    await builder.getByLabel('Link', { exact: true }).nth(0).fill('https://example.com/sale');
    await builder.getByLabel('Button text').nth(1).fill('Draft');
    await builder.getByLabel('Link', { exact: true }).nth(1).fill('https://example.com/draft');

    const [sale, draft] = [
      builder.locator('.item--link').nth(0),
      builder.locator('.item--link').nth(1),
    ];
    await sale.getByText('Hide or schedule').click();
    await sale.getByLabel('First day').fill('2026-12-24');
    await sale.getByLabel('Last day').fill('2026-12-01');
    await expect(sale.getByText(/last day is before the first/)).toBeVisible();
    await sale.getByLabel('Last day').fill('2026-12-31');
    await expect(sale.getByText(/last day is before the first/)).toBeHidden();
    await expect(sale.locator('summary')).toContainText('Dec 24 – Dec 31');
    await expect(preview.locator('.bp-when')).toHaveText('Dec 24 – Dec 31');

    await draft.getByText('Hide or schedule').click();
    await draft.getByLabel(/Hide for now/).check();
    await expect(preview).not.toContainText('Draft');

    const yaml = await builder.locator('[data-yaml]').textContent();
    expect(yaml).toContain('    hidden: true');
    expect(yaml).toContain('site:\n  timezone: America/New_York');
    const config = parseConfig(yaml ?? '', { publicDir, now: new Date('2026-12-25T12:00:00Z') });
    expect(config.blocks).toMatchObject([{ title: 'Holiday sale' }]);

    await builder.getByText('See your share card').click();
    const card = builder.locator('[data-og]');
    await expect(card).toContainText('Riley Chen');
    await expect(card).toContainText('my-folio.vercel.app');
    await builder.getByLabel(/One line about you/).fill('Coffee and type');
    await expect(card).toContainText('Coffee and type');
  });
});

test('a newsletter signup comes from the address people already have', async ({ page }) => {
  const builder = page.locator('.builder');
  const preview = builder.locator('[data-preview]');
  await builder.getByLabel('Name', { exact: true }).fill('Riley Chen');
  await builder.getByRole('button', { name: '+ Add a newsletter signup' }).click();
  const address = builder.getByLabel('Newsletter address');
  await expect(address).toBeFocused();

  await address.fill('https://example.com/news');
  await address.blur();
  await expect(
    builder.getByText(/Paste your Buttondown, Kit, Mailchimp or Substack/),
  ).toBeVisible();

  await address.fill('rileyreads.substack.com');
  await builder.getByLabel('Line above it (optional)').fill('Get my monthly letter');
  await expect(builder.getByText(/Paste your Buttondown/)).toBeHidden();
  await expect(preview.locator('.bp-signup')).toContainText('Get my monthly letter');
  await expect(preview.locator('.bp-signup')).toContainText('Subscribe');

  const yaml = await builder.locator('[data-yaml]').textContent();
  expect(parseConfig(yaml ?? '', { publicDir }).blocks).toContainEqual(
    expect.objectContaining({
      type: 'signup',
      action: 'https://rileyreads.substack.com/subscribe',
      title: 'Get my monthly letter',
    }),
  );
});

test('a pasted list of links fills in buttons and social accounts', async ({ page }) => {
  const builder = page.locator('.builder');
  const preview = builder.locator('[data-preview]');
  await builder.getByLabel('Name', { exact: true }).fill('Riley Chen');
  await builder.getByRole('button', { name: '+ Paste a list of links' }).click();
  const sheet = page.getByRole('dialog', { name: 'Paste a list of links' });
  const box = sheet.getByLabel('Your links, one per line');

  await box.fill('no links here');
  await sheet.getByRole('button', { name: 'Add them' }).click();
  await expect(sheet.getByText(/No links found/)).toBeVisible();

  await box.fill(
    'Shop my prints - riley.shop/prints\nMy newsletter\nhttps://rileyreads.substack.com\ninstagram.com/rileymakes\nhi@riley.dev',
  );
  await sheet.getByRole('button', { name: 'Add them' }).click();
  await expect(sheet).toBeHidden();
  await expect(builder.getByText(/Added 2 links and 2 social accounts/)).toBeVisible();
  // The two empty rows a new builder starts with are replaced, not left above the new ones.
  await expect(builder.getByLabel('Button text')).toHaveCount(2);
  await expect(builder.getByLabel('Button text').first()).toHaveValue('Shop my prints');
  await expect(preview.locator('.bp-link')).toHaveText(['Shop my prints', 'My newsletter']);
  await expect(preview.locator('.bp-socials svg')).toHaveCount(2);

  const yaml = await builder.locator('[data-yaml]').textContent();
  const config = parseConfig(yaml ?? '', { publicDir });
  expect(config.socials.map((s) => s.url)).toEqual([
    'https://instagram.com/rileymakes',
    'mailto:hi@riley.dev',
  ]);
});

test('the hero leads to the builder, and search engines get a sitemap', async ({
  page,
  request,
}) => {
  await page.goto('http://localhost:4401/');
  await page.locator('.hero').getByRole('link', { name: 'Build your page' }).click();
  await expect(page).toHaveURL(/\/build\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Build yours in two minutes.');
  expect((await request.get('http://localhost:4401/robots.txt')).ok()).toBe(true);
  expect(await (await request.get('http://localhost:4401/sitemap.xml')).text()).toContain(
    '<urlset',
  );
});

test.describe('on a phone', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
  });

  test('the menu opens a page and closes', async ({ page }) => {
    await page.goto('http://localhost:4401/');
    await expect(page.locator('.nav-links')).toBeHidden();
    const menu = page.locator('.nav-menu');
    await menu.locator('summary[aria-label="Menu"]').click();
    await expect(menu.getByRole('link', { name: 'FAQ' })).toBeVisible();
    await menu.getByRole('link', { name: 'FAQ' }).click();
    await expect(page).toHaveURL(/\/faq\/$/);
    await expect(menu).not.toHaveAttribute('open', '');
  });

  test('the builder preview opens in a sheet while filling in the form', async ({ page }) => {
    await page.goto('http://localhost:4401/build/');
    const fab = page.getByRole('button', { name: 'Preview' });
    // The builder fills this page, so the button is there from the start.
    await expect(fab).toHaveClass(/is-shown/);

    await page.getByLabel('Name', { exact: true }).scrollIntoViewIfNeeded();
    await page.getByLabel('Name', { exact: true }).fill('Riley Chen');
    // Out of the way while typing, back once the field is left.
    await expect(fab).not.toHaveClass(/is-shown/);
    await page.getByLabel('Name', { exact: true }).blur();
    await expect(fab).toHaveClass(/is-shown/);

    await fab.click();
    const sheet = page.getByRole('dialog', { name: 'Preview of your page' });
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('.bp-name')).toHaveText('Riley Chen');

    await sheet.getByRole('button', { name: 'Keep editing' }).click();
    await expect(sheet).toBeHidden();
    // The preview is back in its place below the form.
    await expect(page.locator('.output .preview-phone')).toHaveCount(1);
  });

  test('desktop never shows the floating button or the menu', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('http://localhost:4401/build/');
    await expect(page.getByRole('button', { name: 'Preview' })).toBeHidden();
    await expect(page.locator('.nav-menu')).toBeHidden();
  });
});

test('the FAQ opens and closes without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('http://localhost:4401/faq/');
  const faq = page.locator('.faq');
  const question = faq.getByText('Is it really free?');
  const answer = faq.getByText(/open source under the MIT license/);
  await expect(answer).toBeHidden();
  await question.click();
  await expect(answer).toBeVisible();
  await context.close();
});

test('the website screenshots', async ({ page }) => {
  for (const [scheme, width] of [
    ['light', 1280],
    ['dark', 390],
  ] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height: 900 });
    await page.goto('http://localhost:4401/build/');
    await page.locator('#build').scrollIntoViewIfNeeded();
    await page
      .locator('#build')
      .screenshot({ path: `test-results/screenshots/website-builder-${scheme}.png` });
  }
});

test('old links to sections that became pages still get there', async ({ page }) => {
  for (const [hash, path] of [
    ['#build', '/build/'],
    ['#faq', '/faq/'],
    ['#how-it-works', '/how-it-works/'],
    ['#ai', '/ai/'],
    ['#features', '/features/'],
    ['#why', '/why/'],
  ]) {
    await page.goto(`http://localhost:4401/${hash}`);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
  }
});

test('stays light on a device set to dark mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('http://localhost:4401/');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(251, 251, 253)');
});

test('the AI prompt page shows the prompt and copies it in one tap', async ({ page }) => {
  await page.goto('http://localhost:4401/ai/');
  const prompt = page.getByLabel('AI prompt for writing your Folio config');
  await expect(prompt).toBeVisible();
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('folio.config.yaml');
});

test('every page has one main heading and marks itself in the nav', async ({ page }) => {
  for (const path of ['/how-it-works/', '/features/', '/why/', '/faq/', '/build/', '/ai/']) {
    const response = await page.goto(`http://localhost:4401${path}`);
    expect(response?.ok()).toBe(true);
    await expect(page.locator('h1')).toHaveCount(1);
    if (path !== '/ai/') {
      await expect(page.locator('.nav-links [aria-current="page"]')).toHaveAttribute('href', path);
    }
  }
});

test('the home page links to every other page', async ({ page }) => {
  await page.goto('http://localhost:4401/');
  for (const path of ['/features/', '/why/', '/ai/', '/faq/', '/how-it-works/', '/build/']) {
    await expect(page.locator(`main a[href="${path}"]`).first()).toBeVisible();
  }
});
