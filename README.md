# Onesheet

From a song or film idea to an announced release, with one manual step: uploading the video.

**Live:** https://onesheet.jagadesh-account.workers.dev

![The studio screen: one text box, and the guide character standing behind a cassette player](docs/home.webp)

1. **Get ideas.** Type one sentence, like "a Telugu song about the last train". The app works out song or film, and English, Telugu or Hindi. You get 6 cards, each with a YouTube title, description and hashtags. Shuffle deals 6 new ones. No idea at all? **Surprise me** invents one.
2. **Confirm and copy.** Edit the text if you like. The app adds a link to the release page, which already exists as a "Coming soon" page.
3. **Upload to YouTube.** The app looks at your channel every few seconds, even with the site closed.
4. **The page goes live by itself.** It takes the cover, title, description and hashtags from the upload, and picks its colours from the cover. Songs look like a record sleeve, films like a cinema poster.
5. **Telegram gets the link.** Cover, title and an "Open release page" button, posted once.

### The guide

A character keeps you company and tells you the next step in one line. It also pays attention:

- **You:** it follows your cursor, reads along as you type, spots slips like "flim", and reacts to what your idea is about. It shuts its eyes and turns away while you type the passcode.
- **The page:** it explains any release or progress step you point at, and notices a lost connection, a low battery or a tab you came back to.
- **The world:** it knows the time of day, the weekday, a few holidays and tonight's moon. Pick it up and let go, and gravity does the rest.

When you pause while typing, the sentence goes to Cloudflare's AI for a one-line reaction. It isn't stored.

Anyone can get ideas. Publishing, posting and Settings need the studio passcode.

| Writing | Six ideas | A finished release page |
| --- | --- | --- |
| ![The guide in the middle of spreading colour while ideas are written](docs/writing.webp) | ![Six idea cards with the guide beside them](docs/ideas.webp) | ![A film release page coloured from its cover](docs/release.webp) |

The release page uses [Spring](https://studio.blender.org/projects/spring/) by Blender Studio (CC BY) as test footage.

## Run it

You need Node 22.19 or newer and a free [Cloudflare](https://dash.cloudflare.com/sign-up) account.

```bash
npm install
cp .env.example .env.local   # then fill it in
npx wrangler login
npm run dev                  # http://localhost:5173
```

Everything you can change is in `.env.local`:

| Name | What it does | Needed? |
| --- | --- | --- |
| `SITE_URL` | Public address used in descriptions and posts | Yes |
| `STUDIO_PASSCODE` | Unlocks Settings, publishing and posting | Yes |
| `TELEGRAM_BOT_TOKEN` | From [@BotFather](https://t.me/BotFather) | To post |
| `EXPERIENTIAL_API_KEY` | Main AI writer, [free tier](https://platform.experientiallabs.ai/api-keys) | No, Cloudflare's AI takes over |
| `EXPERIENTIAL_MODEL`, `CLOUDFLARE_MODEL` | Which models write the ideas | No |
| `MONID_API_KEY` | Spots uploads faster when YouTube's feed is down or behind | No |

### Put it online

```bash
npx wrangler d1 create onesheet   # copy the id into wrangler.jsonc, and set your account_id
npm run deploy                    # builds, updates the database, uploads .env.local as secrets
```

Then open the site, sign in, and in **Settings** save your YouTube channel, press **Find my group**, and add your usual credits and links.

### Check it

```bash
npm run check   # types and tests
```

## How it's built

Cloudflare Workers, D1 (database), a Durable Object (the every-few-seconds watcher), Cron Triggers (its safety net) and Workers AI (backup writer), with Hono on the server and React for the studio screen. Release pages are plain HTML from the server, so links preview properly in Telegram and WhatsApp.

```
src/app       studio screen and the guide character
src/release   styles and small scripts for release pages
src/worker    API, timer, YouTube, Telegram, AI, release page template
src/shared    types and text rules used by both sides
```

[Design notes](docs/design.md) explain the main decisions.

## Good to know

- The video must be **Public**. Unlisted and private videos don't show up in YouTube's feed.
- If an upload isn't found, press **Check now**, or **I have the video link** and paste it. The page goes live right away.
- Your local copy and the live site keep separate data. Make real releases on the live site, because that's where the page links point.
- Free limits: 1 million AI tokens a day on Experiential, and visitors share 150 idea requests a day.

## Credits

Guide character by [visi](https://github.com/joshkim456/visi) (MIT). Background shader by [Paper Shaders](https://shaders.paper.design) (Apache 2.0). Icons by [Phosphor](https://phosphoricons.com) (MIT). Typeface: [Anek](https://github.com/EkType/Anek) by Ek Type (OFL), chosen because it covers Latin, Telugu and Devanagari in one family. Illustrations generated with Codex.
