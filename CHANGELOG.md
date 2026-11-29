# Changelog

All notable changes to Folio. Folio uses [semantic versioning](https://semver.org): a new major version means you may need to change your `folio.config.yaml`.

## Unreleased

## 1.1.0 (2026-11-25)

Everything here is optional: your current `folio.config.yaml` keeps working as it is.

### Your page

- **Hide or schedule any block.** `hidden: true` keeps a block in your config but off your page. `from: 2026-12-01` and `until: 2026-12-24` show it only between two days, at midnight in your `site.timezone`. Two featured links can take turns, like "Pre-save" until release day and "Listen" from then. A header with nothing left under it hides too.
- **Newsletter signup** for Buttondown, Kit, Mailchimp and Substack (`type: signup`). A plain form that sends the email straight to your service: no JavaScript, nothing loaded from them.
- **Apple Music and SoundCloud players** (`type: applemusic`, `type: soundcloud`), with tap-to-load support. SoundCloud uses your accent color.
- **Short links on your own address:** `redirects: { shop: https://… }` makes `your-page/shop` forward there. Put them on posters and QR codes, and change where they go any time.
- **Pick a font:** `theme.font: serif`, `rounded` or `mono` (or `system`, the default). Each is built into your visitors' devices, so your page stays just as fast.
- **Tinted background:** `theme.background: tinted` gives your page a soft wash of your accent color.
- **An emoji as your picture:** `avatar: "👩‍🎨"`, in a circle tinted with your accent, and in your share card.
- **Pictures on link buttons**, like a product photo or album cover: `icon: cover.jpg` from `public/`, resized for you.
- **Email, call and text buttons:** `url: mailto:hi@jane.dev`, `tel:+15550100` or `sms:+15550100`.
- **Your own 404 page**, in your colors, with a button back to your page.
- "Save contact" now includes your picture and social profiles. Hovering a social icon on a computer shows the platform's name.
- With analytics on, you can see which links get tapped (Plausible's outbound-link goal, or Umami "Link click" events). No change with analytics off.

### Setting up and editing

- A new copy shows a **"Your Folio is live!" note** linking straight to its `folio.config.yaml` on GitHub, plus your QR code, share card and contact card. It disappears once you change the sample name.
- **Sample leftovers are flagged.** If links to `example.com`, `hi@example.com`, socials pointing to a site's home page or the sample video are still there, the check next to your commit marks each line with a yellow warning, and the build log lists them. Your page still updates.
- **Mistakes show on the right line in GitHub:** a broken config turns the check next to your commit red, with the problem on the line that caused it, and GitHub emails you.
- **Friendlier errors.** YAML slips (tabs, misaligned lines, unclosed quotes, a key written twice, a username starting with @, text containing `: `), an unquoted color, `links:` instead of `blocks:`, an option in the wrong section and a YouTube channel in a video block are each explained with the fix.
- Links written without `https://` now work instead of failing, and a bare email address on a link button becomes an email link.

### The config builder

- **Paste a list of links**, for example when moving from another link page: one per line, like `Shop my prints - https://…`. Profile links like `instagram.com/you` go under social accounts.
- **Newsletter signups:** paste your Buttondown, Kit, Mailchimp or Substack address and the builder works out the rest.
- **Load your current config** and change it there. Settings the builder has no fields for are kept as they were.
- **Hide or schedule** links, headings and players, with date pickers. The builder adds your time zone for you.
- **See your share card** as you type: the picture people get when you post your link.
- Adds YouTube, Spotify, Apple Music and SoundCloud players from the link alone, and has a font picker and a tinted-background checkbox.

### Fixes

- Long names and bios no longer run off the edge of the share card.
- The browser tab icon uses a small copy of your photo instead of the full upload.
- Your featured link stays visible with any accent color, even one close to the page background.
- Pill buttons with a long, wrapping title keep pill-shaped ends.
- On phones narrower than about 375px, the signup form no longer makes the page zoom out.

### Updating an existing copy

Update pull requests now list each workflow file that's new or changed, what it does, and a link to copy it from.

Updates never change files in `.github/workflows/`, so two new workflow pieces need copying by hand from the [Folio repo](https://github.com/rickyqc/folio/tree/main/.github/workflows) if you want them:

- **Scheduled blocks** (`.github/workflows/schedule.yml`): rebuilds your page when a `from` or `until` date starts. GitHub Pages needs nothing else; on Vercel or Netlify, add a deploy hook as a `FOLIO_DEPLOY_HOOK` secret ([how](https://github.com/rickyqc/folio/blob/main/docs/CONFIG.md#hiding-and-scheduling)). Without it, dates take effect the next time you commit.
- **Config check on GitHub**: the "Check folio.config.yaml" step from `.github/workflows/ci.yml`, for the red ✗ and yellow warnings next to your commits.

## 1.0.0 (2026-10-27)

The first release.

### Your page

- Profile with photo, name, bio and location
- Social icons for 27 platforms, from a username or a full link
- Link buttons with subtitles, platform or emoji icons, and one featured link
- Section headers
- YouTube, Spotify and image cards, with an optional tap-to-load mode for extra privacy
- Light, dark or automatic theme, your accent color (with readable text picked for you), rounded or pill buttons
- "Save contact" button, opt-in Share button, optional "Made with Folio" credit
- Zero JavaScript by default; about 15 KB before images

### Made for you at build time

- Share preview card for Messages, Slack and X
- QR code as PNG and SVG
- Photos resized and converted to WebP, so any upload stays fast
- Contact card, sitemap and robots.txt
- Your page's address is picked up from Vercel, Netlify or GitHub Pages automatically

### Setup

- One-click deploy to Vercel or Netlify, plus an opt-in GitHub Pages workflow
- Friendly errors that name the line and the fix, with "did you mean" suggestions
- Editor autocomplete for `folio.config.yaml` via JSON Schema
- Step-by-step guide, config reference, custom domain guide and an AI prompt that writes your config
- A weekly check that offers Folio updates as a pull request
