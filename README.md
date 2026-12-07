# Smart Lama front page

The front page of [smartlama.app](https://smartlama.app/): who Smart Lama is, the apps, and how to support the work.

## What is here

| Path | What it is |
|---|---|
| `public/index.html`, `public/site.css` | The front page (no scripts, no trackers, no external requests) |
| `public/privacy.html` | Privacy note for the website |
| `public/images/` | Banner and profile artwork (owner's own), app icons (Pond Weather's own icon and frog; pocket money icon drawn to match), sharing image |
| `public/favicon.svg` | Leaf mark from the banner logo |
| `public/fonts/` | Figtree, self-hosted (SIL Open Font License, `OFL.txt`) |
| `public/_headers`, `public/404.html`, `robots.txt`, `sitemap.xml` | Security headers, not-found page, search engines |
| `wrangler.jsonc` | Cloudflare Worker `smartlama-site`: static files only |

## Rules

- **Privacy:** never publish the owner's real name or country. The public identity is Smart Lama / SmartLamaHQ.
- **Tickets:** issues in this repository (`SL-xxx`). Every change goes through a pull request.
- **Deploy:** only with the owner's explicit approval for that deployment, and only after every linked app address works (the Pond Weather demo link). Addresses `smartlama.app` and `www.smartlama.app` are attached as Workers custom domains through the Cloudflare API, never by a deploy.
- **Hosting:** Cloudflare Workers Free, zero cost.
- **Fresh on refresh:** after changing anything in `public/images/` or `public/site.css`, run `node scripts/stamp-assets.mjs` (it updates the `?v=` tags in every page); `--check` must pass before a deploy. Images and the stylesheet are rechecked on every visit (`public/_headers`); never give them a long cache under an unchanged name.
- **App artwork:** never redraw an app's mascot or icon, and never take a lookalike file. Pond Weather artwork comes from the app source at the current release branch (Developer Archive RELEASE §2), generated with `node scripts/pond-artwork.mjs APP_CHECKOUT`: the frog is the weather-scene frog in `pond.html` (`<svg class="frog-svg">`, with the parts the app hides by default removed); the icon is `public/branding/icon-180.png`. `public/pond-hop-frog.svg` is the Pond Hop mini-game frog and is never used here. Before publishing, compare a render of the page with the app (owner feedback, 7 December 2026, SL-001: wrong frog twice).
- **Contact:** `hello@smartlama.app` (Cloudflare Email Routing, forwarded to the brand Gmail). Email addresses in pages are wrapped in `<!--email_off-->` so Cloudflare's email obfuscation does not inject a script, which the page's security headers would block.

## Local preview

```sh
python3 -m http.server --directory public 8765
```
