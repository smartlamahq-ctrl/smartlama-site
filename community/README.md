# Pond Weather community board

`community.smartlama.app` ([SL-006](https://github.com/smartlamahq-ctrl/smartlama-site/issues/23)): one thread of ideas for Pond Weather. People sign in with Google, Microsoft, Discord or Facebook, share ideas, and vote good, neutral or bad. New ideas show only after the owner approves them on `/admin`, with the display name the owner saw.

Unlike the front page, this is a small Worker with a D1 database (Workers Free and D1 Free, zero cost). It has no dependencies and no build step.

| File | What it is |
| --- | --- |
| `src/index.js` | Routes, sessions, votes, ideas, linking sign-ins, account deletion, owner page |
| `src/providers.js` | The four sign-in providers (OAuth 2.0 / OpenID Connect) |
| `src/views.js` | The pages; everything from people is escaped |
| `schema.sql`, `seed.sql` | Database tables; the first idea (moon phases, Developer Archive PW-083.4) |
| `public/` | Stylesheet, icon, the idea's pictures (no home place in them), `clip.js` (play and pause button for clips, SL-012) |
| `test/smoke.py`, `test/reset.sh` | Local end-to-end test with a test sign-in that works on `localhost` only |

## What it keeps

No email address, real name, picture or provider account ID. Each sign-in is stored as `HMAC-SHA256(HASH_KEY, provider:account ID)`. A verified email is read during sign-in only to store `HMAC-SHA256(HASH_KEY, "email:" + lower-cased address)` in `emails`: the same verified email opens the same account; the address is never stored or logged. Verified means: Google `email_verified`, Discord `verified`, Facebook (confirmed only), Microsoft personal accounts only. Two accounts that turn out to share an email merge into the older one. Sessions are stored as an HMAC of the cookie value. The privacy page (`/privacy`) says this in plain words; the owner approves its wording.

## Settings

Plain values (`wrangler.jsonc` `vars`, changed only there, never in the dashboard, because each deploy writes them): `SITE_ORIGIN`, `ADMIN_SUBJECTS` (the owner's sign-ins as `provider:hash`, comma-separated; the owner page follows these, never a user number), each provider's client ID, `FACEBOOK_API_VERSION` (a current Graph API version, `vN.0`), `TURNSTILE_SITE_KEY`. Rate limiting: the free Workers binding `LIMIT` (30 a minute per address for sign-in starts and form posts).

Secrets, set in the Cloudflare dashboard (Workers → `smartlama-community` → Settings → Variables and secrets), never in this repository or in chat: `HASH_KEY` (64 random hex characters; changing it signs everyone out and disconnects every sign-in), `GOOGLE_CLIENT_SECRET`, `MICROSOFT_CLIENT_SECRET`, `DISCORD_CLIENT_SECRET`, `FACEBOOK_CLIENT_SECRET`, `TURNSTILE_SECRET`. A provider's button shows only when its client ID and secret are both set; Turnstile runs on new ideas only when both its keys are set.

## Sign-in apps (the owner creates these)

Each provider needs an app under the SmartLama account, with this exact redirect address:
`https://community.smartlama.app/auth/<provider>/callback` (`google`, `microsoft`, `discord`, `facebook`).

Turnstile (spam check) is supported in the code but off; turn it on only if spam appears, and name it on the privacy page again when you do.

Mail clean-up (the privacy pages promise it): a monthly scheduled task moves user mail in the brand Gmail to Trash, which Gmail empties after 30 days, once its newest message is older than the general period; mail labelled `Rights request` or `Abuse report` waits for the longer one. It reads both periods and the labels from [`shared-facts.json`](../shared-facts.json) and stops when the live privacy page says something else. Delete a person's mail sooner when they ask, keeping only a note of the request.

Live providers: Google and Discord. Microsoft and Facebook are supported in the code but not set up (decided in [SL-007](https://github.com/smartlamahq-ctrl/smartlama-site/issues/34): Microsoft now needs a directory, which usually means an Azure account with a payment card; Facebook needs a personal Facebook developer account and adds little next to Google and Discord). Setting one up later also needs the privacy page to name it again.

Before the providers: the consent screens must show only the brand (Smart Lama, `hello@smartlama.app`, the brand Gmail), never a personal name: Discord apps under a Developer Team named Smart Lama; Microsoft with a publisher domain on `smartlama.app` or a brand-named tenant. Every provider gets the privacy page `https://community.smartlama.app/privacy` and, where it asks for terms, `https://community.smartlama.app/privacy#ideas`.

| Provider | Where | Scope asked |
| --- | --- | --- |
| Google | Google Cloud console → APIs & Services → Credentials → OAuth client ID (Web application); consent screen with the app name, the brand support email and the privacy page, published ("In production"; `openid email` are basic scopes, no verification needed) | `openid email` |
| Microsoft | Microsoft Entra admin centre → App registrations; supported accounts: any organisation and personal Microsoft accounts; the redirect address under the **Web** platform; a client secret under Certificates & secrets | `openid email` |
| Discord | Discord Developer Portal → Applications → OAuth2 | `identify email` |
| Facebook | Meta for Developers → Create app → Facebook Login; Valid OAuth Redirect URIs; Privacy Policy URL and Data Deletion Instructions URL `https://community.smartlama.app/privacy#delete`; the app must be Live for the public | `public_profile,email` |

## Deploy

With the GitHub workflow [`.github/workflows/community-deploy.yml`](../.github/workflows/community-deploy.yml) started by hand with the full SHA of a commit on `main`. Every deploy needs the owner's explicit approval, like the front page. The run checks the commit, installs wrangler from `package-lock.json`, runs the local test (`test/smoke.py` on a fresh local database), dry-runs, adds any missing tables to the live database (`schema.sql`), deploys (`wrangler.jsonc` is the full configuration; Cloudflare keeps the secrets), and checks the live board. It does not attach addresses or set secrets.
- One-time setup: the GitHub environment `community` (deploys from `main` only) holds the secret `CLOUDFLARE_API_TOKEN` and the variable `CLOUDFLARE_ACCOUNT_ID`. The owner creates the token only from the generated link in [INFRASTRUCTURE (Cloudflare tokens)](https://github.com/smartlamahq-ctrl/pond-weather-developer-archive/blob/main/Runbooks/INFRASTRUCTURE.md#2-cloudflare-workers) and pastes it into the environment; it never passes through chat. An early workflow step checks the token and says what is missing.
- Without the workflow (fallback, owner approval as above): upload through the Cloudflare API, from `main` only.
- First deploy: create the D1 database `smartlama-community` and put its ID in `wrangler.jsonc`; run `schema.sql` then `seed.sql`; upload the Worker with `public/`; set `HASH_KEY` (generated in the workspace and sent straight to the API, never printed); attach `community.smartlama.app` as a Workers custom domain through the API.
- An upload through the API removes every binding its metadata doesn't list: it must list the D1 and rate-limit bindings and the plain values, and keep the secrets with `keep_bindings: ["secret_text"]`. Losing `HASH_KEY` disconnects every sign-in for good.
- The owner page: the owner signs in, sets a one-time display name and tells it in chat; the owner's sign-in hashes are read from D1 by that name and put in `ADMIN_SUBJECTS`; then the owner sets their real display name.
- Every deploy: run `schema.sql` on the live database before uploading the Worker (it only adds missing tables), so new code never meets a missing table. The workflow does this; a change that alters an existing table needs its own reviewed migration first.
- Display names are unique (`names`, by a folded key: case, accents, spaces, dots, dashes and look-alike letters ignored). Staff titles and the site's names are reserved (`RESERVED` in `src/index.js`); "admin" only for the owner. On `/admin` the owner can reset a name that breaks the rules to a random starter name ("Pond friend 1234"), which also replaces it on that person's approved ideas.
- The suggestion box (a band at the top of every page) and the footer contact are mails to `hello@smartlama.app`, wrapped in `<!--email_off-->` (see the front page README, Contact). The suggestion box subject starts with "Suggestion box", so those mails can be filtered in the brand Gmail.
- Closed accounts (`closed_signins`) are matched by the same `HASH_KEY` as sign-ins; changing it would let them sign up again. Undoing a closure is a manual delete from `closed_signins`, on the owner's request.
- Order: the board goes live first; the front page, which links to it, deploys only after the board works (front-page rule).
- `DEV_LOGIN` is never set on the live board (the test sign-in also refuses any `https` site and any address but `localhost`).

## Local test

```sh
cd community
python3 test/devvars.py
sh test/reset.sh "$(command -v wrangler)"
wrangler dev --port 8787 &
python3 test/smoke.py
```
