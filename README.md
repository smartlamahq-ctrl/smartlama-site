# Smart Lama front page

The front page of [smartlama.app](https://smartlama.app/): who Smart Lama is, the apps, and how to support the work.

## What is here

| Path | What it is |
|---|---|
| `public/index.html`, `public/site.css` | The page (no scripts, no trackers, no external requests) |
| `public/images/` | Banner and profile artwork (owner's own), app icons, sharing image |
| `public/fonts/` | Figtree, self-hosted (SIL Open Font License, `OFL.txt`) |
| `public/_headers`, `public/404.html`, `robots.txt`, `sitemap.xml` | Security headers, not-found page, search engines |
| `wrangler.jsonc` | Cloudflare Worker `smartlama-site`: static files only |

## Rules

- **Privacy:** never publish the owner's real name or country. The public identity is Smart Lama / SmartLamaHQ.
- **Tickets:** issues in this repository (`SL-xxx`). Every change goes through a pull request.
- **Deploy:** only with the owner's explicit approval for that deployment. Addresses `smartlama.app` and `www.smartlama.app` are attached as Workers custom domains through the Cloudflare API, never by a deploy.
- **Hosting:** Cloudflare Workers Free, zero cost.

## Local preview

```sh
python3 -m http.server --directory public 8765
```
