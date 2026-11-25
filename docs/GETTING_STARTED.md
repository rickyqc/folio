# Get your Folio page live

This takes about five minutes, and you don't need to install anything or use a terminal. Everything happens in your browser.

**You'll need:**

- A free [GitHub](https://github.com/signup) account. This is where your page's files live.
- A free [Vercel](https://vercel.com/signup) account. This is what puts your page on the internet. Choose "Continue with GitHub" when you sign up; it saves a step.

Prefer Netlify? It works the same way. Use the Netlify button in the [README](../README.md) instead, and follow the same steps.

---

## 1. Make your copy

1. Click this button: [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Frickyqc%2Ffolio&project-name=my-folio&repository-name=my-folio)
2. Sign in to Vercel with GitHub if it asks. If GitHub asks whether to let Vercel access your account, click **Install** or **Authorize**: that's how Vercel saves your copy and rebuilds your page when you edit it.
3. Under **Create Git Repository**, keep the name `my-folio` or type your own. Choose **Private** if you don't want others to see your files. Your page is public either way.
4. Click **Create**.

Vercel copies Folio into your GitHub account and builds your page. After about a minute you'll see a **Congratulations** screen. Click the preview to open your page. It shows the sample person, Jane Park, for now, with a **"Your Folio is live!"** note at the top. That note's button opens your config on GitHub, ready to edit: it's the quickest way into step 2.

**Write down your page's address.** It looks like `my-folio-abc123.vercel.app`. You'll find it again any time on your project's page in the [Vercel dashboard](https://vercel.com/dashboard).

## 2. Put in your details

Everything on your page comes from one file called `folio.config.yaml`.

**Easiest way:** fill in the **[config builder](https://folio-rouge-kappa-88.vercel.app/build/)**. You'll see a live preview as you type, then click **Copy my config**. In the steps below, select everything in the file and paste instead of editing line by line.

1. Click **Edit my page on GitHub** in the note at the top of your page. (Or go to [github.com](https://github.com), open your new `my-folio` repository, click **folio.config.yaml**, then the **pencil icon**.)
2. Change the sample details to yours (or paste from the builder): name, bio, links and social accounts. The sample social links just point to each site's home page; replace them with your usernames, e.g. `instagram: your-username`. The notes after `#` explain each option.
3. Click **Commit changes…**, then **Commit changes** again in the box that appears.

Vercel notices the change and rebuilds your page. Refresh it after about a minute. Once your name is in, the "Your Folio is live!" note disappears.

**Page didn't change?** There's probably a typo in the file, and your old page stays up until it's fixed. Open your repository on GitHub: a red **✗** next to your latest commit means Folio found a problem. Click it, then **Details**, to see which line it's on and how to fix it. GitHub also emails you when this happens.

**Yellow warnings?** If sample details are still in the file, like a link to `example.com`, `hi@example.com` or a social account pointing to a site's home page, your page still updates, and GitHub marks each leftover line with a yellow **!**. Click the check next to your commit to see them.

> **Tip:** Rather not edit by hand? Copy the [AI prompt](AI_PROMPT.md) into Claude or ChatGPT with your details, and paste what it writes over the whole file.

### A few rules that keep the file happy

- **Indentation matters.** Use spaces, not tabs, and keep lines lined up with the ones around them, the way the sample does.
- **Links work with or without `https://`.** If you write `jane.dev`, Folio adds `https://` for you.
- **Colors go in quotes:** `accent: "#ff375f"`.
- **Quote text that contains `: ` or ` #`:** `bio: "Designer: product & brand"`.
- **Each block starts with `- type:`.** Copy an existing block and change it rather than typing one from scratch.

Every option is listed in the [config reference](CONFIG.md).

## 3. Add your photo

No photo handy? Use an emoji instead: `avatar: "👩‍💻"`. Otherwise:

1. In your repository on GitHub, click the **public** folder.
2. Click **Add file → Upload files** and drag in your photo (JPG or PNG). Any size works: Folio crops it to a circle and shrinks it for you. iPhone photos in HEIC format need converting to JPG first; the build tells you how if you forget.
3. Click **Commit changes**.
4. Open `folio.config.yaml` again and set `avatar:` to your photo's exact file name, for example `avatar: me.jpg`. Capital letters must match: `Me.JPG` and `me.jpg` are different files.
5. Commit.

## 4. Share it

Your page comes with a few extras, made automatically:

- **A preview card.** Paste your link into Messages, Slack or X and it shows your photo, name and bio.
- **A QR code.** Open `your-page-address/qr.png` (e.g. `my-folio-abc123.vercel.app/qr.png`) and save it for business cards or posters. Print shops may ask for `qr.svg`, which stays sharp at any size.
- **Short links** for print and saying out loud, like `your-page-address/shop`. See [redirects](CONFIG.md#redirects).
- **A Share button**, if you want one: set `share: true` under `footer:`.

Happy with it? [Post it in the showcase](https://github.com/rickyqc/folio/discussions/1) so others can see what Folio pages look like.

## 5. Optional: use your own domain

See [Use your own domain](CUSTOM_DOMAIN.md).

---

## Something went wrong?

### My page didn't change after I committed

Folio refuses to publish a page with mistakes in it, so your last working page stays up. To see what's wrong:

1. Open your project in the [Vercel dashboard](https://vercel.com/dashboard) and click **Deployments**.
2. Click the newest one marked **Error**.
3. Open the **Building** log and scroll to the red **✗**. It says exactly what to fix, for example:

```
✗ folio.config.yaml has 1 problem, so your page wasn't updated.

  1. Line 42: Block 3 (link “Portfolio”) is missing "url".
     Fix: Add a line like   url: https://example.com
```

GitHub shows the same message: a red **✗** appears next to your commit. Click it, then **Details**.

Fix the line in `folio.config.yaml`, commit again, and your page updates.

### My photo or image doesn't show

The build checks this for you and names the file it couldn't find. Usually the file isn't in the `public` folder, or the capital letters in the name don't match.

### The YouTube or Spotify box is gray with a play button

Your config has `loadOnTap: true` under `embeds:`, which loads players only when a visitor taps them, for privacy. Remove those lines to load players straight away.

### Still stuck?

[Ask for setup help](https://github.com/rickyqc/folio/issues/new?template=setup-help.yml). Paste the error message if there is one, and we'll help.
