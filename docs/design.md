# Design notes

## What it's for

The studio types a topic once, and everything up to the Telegram announcement happens on its own. The only manual step is uploading the video to YouTube.

It joins all three options from the brief:

| Brief | Here |
| --- | --- |
| Idea machine | A topic gives 6 cards, each with a YouTube title, description and hashtags. Shuffle gives 6 new ones. |
| Release bot | A timer checks the channel every 2 minutes and posts the new page to Telegram. |
| Release page | Each release gets its own page, filled in from the real upload and coloured from its cover. |

## The decision that made it work

How do we know a new upload is the one you picked? Titles get edited and other videos go up in between.

The page address is created **before** the upload and added to the description you copy. When a video appears whose description has that address, it's a certain match. YouTube viewers also get a link to the page.

If someone deletes the link, a similar title only counts as a hint, and the app asks "Is this the one?" before it publishes anything.

## Choices

- **Cloudflare instead of Vercel.** The free Vercel plan checks at most every 15 minutes. Cloudflare's free plan can check every 2 minutes and includes the database.
- **YouTube's public feed instead of the official API.** It needs no key and includes the full description. It has outages, and even when it loads it can miss a new video for many minutes. So while a release waits, a Durable Object also looks at the channel's own page every 5 seconds, because new videos show up there first. YouTube turns away about half of those requests from shared servers, so Monid's free endpoint is asked too: every 45 seconds at first, then less often. A counter stops all Monid calls at 170 a day and 45 an hour, before its free limits of 200 and 50. If everything misses it, you can paste the video link yourself.
- **Free AI only.** Model names always get `:free` added, so a call stops at the limit and can't be billed. Cloudflare's own AI takes over if the main one fails.
- **At most one Telegram post.** A release is taken off the queue before it's sent. If the connection drops halfway, the app says so and doesn't send it twice.
- **The page follows the upload.** Title, description and hashtags come from the published video, not the draft.

- **The guide is a helper, not decoration.** It says the next step in one line, looks at the thing you need, and explains any release or progress step you point at. It loads after the page, is hidden from screen readers (they get the important lines as plain text), holds still for people who prefer less motion, and the page works the same without it.

- **Two kinds of understanding.** Instant reactions (typos, mood words, cursor, clock, moon) run in the browser with plain rules, so they never lag. Deeper ones come from a small AI model after a pause. If the AI is slow or out of free use, the plain rules still carry the character.
- **One body, moved by physics.** Every reaction pushes springs or gravity instead of starting an animation, so movements blend and the character never jumps or reloads.

## Left out on purpose

Discord, more than one channel, separate user accounts, and editing a page's text after it goes live.
