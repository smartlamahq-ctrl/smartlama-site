"""Phone and desktop layout rules for the front page (Developer Archive RECURRING register).

Owner, 23 December 2026: on his iPhone the blue button touched the list under it and sat as a short pill on one side.
Run: python3 scripts/check-layout.py [folder, default public]. The rules came from the UI review agent.
The community board is rendered from community/src/views.js with sample content (needs node, no Worker).
"""
import functools, http.server, pathlib, shutil, subprocess, sys, tempfile, threading
from playwright.sync_api import sync_playwright

REPO = pathlib.Path(__file__).resolve().parent.parent
ROOT = sys.argv[1] if len(sys.argv) > 1 else str(REPO / "public")
PAGES = ["/", "/privacy.html", "/404.html"]
BOARD_PAGES = ["/", "/signed-in.html", "/signin.html", "/rules.html", "/privacy.html"]
WIDTHS = [320, 402, 700, 701, 820, 821, 1280, 2032, 2545]

# One rule per block. Each returns plain sentences for what is wrong.
RULES = """width => {
  const bad = [], EPS = 0.5;
  const shown = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const all = q => [...document.querySelectorAll(q)].filter(shown);
  const name = e => (e.textContent.trim().replace(/\\s+/g, ' ').slice(0, 40) || e.getAttribute('class'));
  const box = e => e.getBoundingClientRect();

  if (document.documentElement.scrollWidth > document.documentElement.clientWidth + EPS)
    bad.push('the page scrolls sideways');

  const icon = document.querySelector('.brand img, .home img'), corner = Math.min(Math.max(16, width * 0.03), 36);
  if (!icon || !shown(icon)) bad.push('the Smart Lama icon is missing');
  else if (Math.abs(box(icon).left - corner) > 1.5 || Math.abs(box(icon).top - 12) > 2 || Math.abs(box(icon).width - 40) > 1)
    bad.push(`the Smart Lama icon left its corner: ${Math.round(box(icon).left)},${Math.round(box(icon).top)} instead of ${Math.round(corner)},12 (40px wide)`);

  for (const i of all('.hero img')) {
    const r = box(i), whole = r.width * i.naturalHeight / i.naturalWidth;
    if (!i.naturalWidth) bad.push('the banner picture did not load');
    else if (Math.abs(r.height - whole) > whole * 0.02) bad.push(`the banner is cut or stretched: ${Math.round(r.height)}px high, the whole picture is ${Math.round(whole)}px`);
    const card = document.querySelector('.page');
    if (card && r.bottom - box(card).top > r.height * 0.1) bad.push('the first card covers more than a tenth of the banner');
  }

  for (const b of all('.button')) {
    const c = getComputedStyle(b);
    if (c.backgroundColor === 'rgba(0, 0, 0, 0)' && c.backgroundImage === 'none' && (c.borderTopStyle === 'none' || parseFloat(c.borderTopWidth) === 0))
      bad.push(`button "${name(b)}" has no fill or border, so it looks like plain text`);
    for (const [side, start] of [['before', b.previousElementSibling], ['after', b.nextElementSibling]]) {
      let n = start;
      while (n && !shown(n)) n = side === 'before' ? n.previousElementSibling : n.nextElementSibling;
      if (!n) continue;
      const a = box(b), c = box(n);
      const down = Math.max(c.top - a.bottom, a.top - c.bottom), across = Math.max(c.left - a.right, a.left - c.right);
      const gap = Math.max(down, across);
      if (gap < 12 - EPS) bad.push(`button "${name(b)}" has ${Math.round(gap)}px to what is ${side} it (at least 12px)`);
    }
    if (b.scrollWidth > b.clientWidth + 1 || box(b).height > 80) bad.push(`button "${name(b)}": the label does not fit on it`);
  }

  if (width <= 820) for (const b of all('.feature-text > .primary, .support > .coffee')) {
    const p = b.parentElement, s = getComputedStyle(p), pr = box(p), r = box(b);
    const left = pr.left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft);
    const right = pr.right - parseFloat(s.borderRightWidth) - parseFloat(s.paddingRight);
    if (r.width < Math.min(right - left, 384) - EPS || Math.abs((r.left - left) - (right - r.right)) > 2)
      bad.push(`on a phone, button "${name(b)}" must be full width (up to 384px) and centred`);
  }

  for (const [q, w, h] of [['.button, .pause-button, .clip-button', 44, 44], ['.topbar nav a, .brand, .footer a', 0, 24]])
    for (const e of all(q))
      if (box(e).width < w - EPS || box(e).height < h - EPS) bad.push(`"${name(e)}" is too small to tap (${Math.round(box(e).width)}x${Math.round(box(e).height)}px)`);

  for (const v of all('.clip video')) {
    const b = v.parentElement.querySelector('.clip-button'), a = box(v), card = box(v.parentElement);
    if (!b || !shown(b)) { bad.push('a clip has no play/pause button'); continue; }
    const c = box(b), gap = c.left - a.right;
    if (gap < 4 || gap > 16 || Math.abs(c.bottom - a.bottom) > 2) bad.push(`the play/pause button is not beside the clip's bottom right corner (${Math.round(gap)}px away, ${Math.round(c.bottom - a.bottom)}px lower)`);
    if (Math.abs((a.left - card.left) - (card.right - a.right)) > 2) bad.push('the clip is not centred');
    if (parseFloat(getComputedStyle(v.parentElement).borderTopWidth) < 1 || a.top < card.top + 4 || c.right > card.right - 4 || c.bottom > card.bottom - 4)
      bad.push('the clip and its button are not inside an outlined box');
  }

  for (const p of all('.pause-button')) for (const f of all('.feature-art .phone')) {
    const a = box(p), c = box(f);
    if (Math.min(a.right, c.right) - Math.max(a.left, c.left) > EPS && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > EPS)
      bad.push('the pause button covers the phone picture');
  }
  return bad;
}"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


RENDER = """
import { writeFileSync } from 'node:fs';
const V = await import(process.argv[1]), out = process.argv[2];
const ideas = [1, 2].map(id => ({ id, title: 'A sample idea with a fairly long title', body: 'Sample text. '.repeat(12), author: 'Pond friend 1234', created_at: 0, good: 12, neutral: 3, bad: 1, images: id === 1 ? JSON.stringify([{ video: '/images/pw084-reaction-cycle.mp4', poster: '/images/pw084-cycle-poster.webp', w: 366, h: 452, alt: 'Sample clip' }]) : null }));
const user = { id: 1, name: 'Pond friend 1234' };
const save = (name, options) => writeFileSync(`${out}/${name}.html`, V.page(options));
save('index', { title: 'Ideas', user: null, body: V.board({ ideas, user: null, mine: {} }) });
save('signed-in', { title: 'Ideas', user, notice: 'Your vote is saved.', body: V.board({ ideas, user, mine: { 1: 1 }, csrf: 'x' }) });
save('signin', { title: 'Sign in', user: null, body: V.signin({ providers: [{ id: 'google', label: 'Google' }, { id: 'discord', label: 'Discord' }], link: false, csrf: 'x' }) });
save('rules', { title: 'Community rules', user: null, body: V.rules() });
save('privacy', { title: 'Privacy', user: null, body: V.privacy() });
"""


def check(browser, root, pages, label):
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=root))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    found = []
    for path in pages:
        for width in WIDTHS:
            page = browser.new_page(viewport={"width": width, "height": 900})
            response = page.goto(f"http://127.0.0.1:{server.server_port}{path}")
            if not response.ok:
                found.append(f"{label}{path} did not load")
            page.evaluate("document.fonts.ready")
            found += [f"{label}{path} at {width}px: {text}" for text in page.evaluate(RULES, width)]
            page.close()
    server.shutdown()
    return found


problems = []
with sync_playwright() as p, tempfile.TemporaryDirectory() as board:
    shutil.copytree(REPO / "community/public", board, dirs_exist_ok=True)
    subprocess.run(["node", "--no-warnings", "--input-type=module", "-e", RENDER, (REPO / "community/src/views.js").as_uri(), board], check=True)
    try:
        browser = p.chromium.launch(channel="chrome")  # preinstalled on GitHub's runners
    except Exception:
        browser = p.chromium.launch()
    problems += check(browser, ROOT, PAGES, "")
    problems += check(browser, board, BOARD_PAGES, "community")
    browser.close()

for text in problems:
    print(f"::error::{text}")
print(f"{len(problems)} layout problem(s)" if problems else f"Layout rules pass: {len(PAGES) + len(BOARD_PAGES)} pages at {len(WIDTHS)} widths")
sys.exit(1 if problems else 0)
