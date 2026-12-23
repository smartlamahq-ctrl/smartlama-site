"""Phone and desktop layout rules for the front page (Developer Archive RECURRING register).

Owner, 23 December 2026: on his iPhone the blue button touched the list under it and sat as a short pill on one side.
Run: python3 scripts/check-layout.py [folder, default public]. The rules came from the UI review agent.
"""
import functools, http.server, pathlib, sys, threading
from playwright.sync_api import sync_playwright

ROOT = sys.argv[1] if len(sys.argv) > 1 else str(pathlib.Path(__file__).resolve().parent.parent / "public")
PAGES = ["/", "/privacy.html", "/404.html"]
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

  for (const [q, w, h] of [['.button, .pause-button', 44, 44], ['.topbar nav a, .brand, .footer a', 0, 24]])
    for (const e of all(q))
      if (box(e).width < w - EPS || box(e).height < h - EPS) bad.push(`"${name(e)}" is too small to tap (${Math.round(box(e).width)}x${Math.round(box(e).height)}px)`);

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


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=server.serve_forever, daemon=True).start()
problems = []
with sync_playwright() as p:
    try:
        browser = p.chromium.launch(channel="chrome")  # preinstalled on GitHub's runners
    except Exception:
        browser = p.chromium.launch()
    for path in PAGES:
        for width in WIDTHS:
            page = browser.new_page(viewport={"width": width, "height": 900})
            response = page.goto(f"http://127.0.0.1:{server.server_port}{path}")
            if not response.ok:
                problems.append(f"{path} did not load")
            page.evaluate("document.fonts.ready")
            problems += [f"{path} at {width}px: {text}" for text in page.evaluate(RULES, width)]
            page.close()
    browser.close()
server.shutdown()

for text in problems:
    print(f"::error::{text}")
print(f"{len(problems)} layout problem(s)" if problems else f"Layout rules pass: {len(PAGES)} pages at {len(WIDTHS)} widths")
sys.exit(1 if problems else 0)
