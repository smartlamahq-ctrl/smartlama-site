# Pond Weather community board

`community.smartlama.app` ([SL-006](https://github.com/smartlamahq-ctrl/smartlama-site/issues/23)): one thread of ideas for Pond Weather. People sign in with Google, Microsoft, Discord or Facebook, share ideas, and vote good, neutral or bad. New ideas show only after the owner approves them on `/admin`.

Unlike the front page, this is a small Worker with a D1 database (Workers Free and D1 Free, zero cost). It has no dependencies and no build step.

| File | What it is |
| --- | --- |
| `src/index.js` | Routes, sessions, votes, ideas, linking sign-ins, account deletion, owner page |
| `src/providers.js` | The four sign-in providers (OAuth 2.0 / OpenID Connect) |
| `src/views.js` | The pages; everything from people is escaped |
| `schema.sql`, `seed.sql` | Database tables; the first idea (moon phases, Developer Archive PW-083.4) |
| `public/` | Stylesheet, icon, the idea's pictures (no home place in them) |
| `test/smoke.py`, `test/reset.sh` | Local end-to-end test with a test sign-in that works on `localhost` only |

## What it keeps

No email address, real name, picture or provider account ID. Each sign-in is stored as `HMAC-SHA256(HASH_KEY, provider:account ID)`. Sessions are stored as an HMAC of the cookie value. The privacy page (`/privacy`) says this in plain words; the owner approves its wording.

## Settings

Plain values (`wrangler.jsonc` `vars`): `SITE_ORIGIN`, `ADMIN_USER_IDS` (board user numbers of the owner, comma-separated), each provider's client ID, `FACEBOOK_API_VERSION`, `TURNSTILE_SITE_KEY`.

Secrets, set in the Cloudflare dashboard (Workers → `smartlama-community` → Settings → Variables and secrets), never in this repository or in chat: `HASH_KEY` (64 random hex characters; changing it signs everyone out and disconnects every sign-in), `GOOGLE_CLIENT_SECRET`, `MICROSOFT_CLIENT_SECRET`, `DISCORD_CLIENT_SECRET`, `FACEBOOK_CLIENT_SECRET`, `TURNSTILE_SECRET`. A provider's button shows only when its client ID and secret are both set; Turnstile runs on new ideas only when both its keys are set.

## Sign-in apps (the owner creates these)

Each provider needs an app under the SmartLama account, with this exact redirect address:
`https://community.smartlama.app/auth/<provider>/callback` (`google`, `microsoft`, `discord`, `facebook`).

| Provider | Where | Scope asked |
| --- | --- | --- |
| Google | Google Cloud console → APIs & Services → Credentials → OAuth client ID (Web application); consent screen with the app name, support email and the privacy page | `openid` |
| Microsoft | Microsoft Entra admin centre → App registrations; supported accounts: any organisation and personal Microsoft accounts; a client secret under Certificates & secrets | `openid` |
| Discord | Discord Developer Portal → Applications → OAuth2 | `identify` |
| Facebook | Meta for Developers → Create app → Facebook Login; Valid OAuth Redirect URIs; the app must be live for the public | `public_profile` |

## Deploy

Until 1 January 2027: from Claude's workspace through the Cloudflare API; after that, a GitHub workflow (owner, 20 December 2026). Every deploy needs the owner's explicit approval, like the front page.
First deploy: create the D1 database `smartlama-community` and put its ID in `wrangler.jsonc`; run `schema.sql` then `seed.sql`; upload the Worker with `public/`; set `HASH_KEY`; attach `community.smartlama.app` as a Workers custom domain through the API. After the owner first signs in, set `ADMIN_USER_IDS` to the owner's board user number.

## Local test

```sh
cd community
printf 'HASH_KEY=%s\nDEV_LOGIN=1\nSITE_ORIGIN=http://localhost:8787\nADMIN_USER_IDS=1\n' "$(openssl rand -hex 32)" > .dev.vars
sh test/reset.sh "$(command -v wrangler)"
wrangler dev --port 8787 &
python3 test/smoke.py
```
