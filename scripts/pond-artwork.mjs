// SL-001: generate the Pond Weather artwork of this site from the app source, never by hand
// (owner feedback, 7 December 2026: the front page showed the wrong frog twice).
//
// Usage: node scripts/pond-artwork.mjs APP_CHECKOUT
//   APP_CHECKOUT  a checkout of smartlamahq-ctrl/pond-weather at the release the site shows
// Writes:
//   public/images/pond-frog.svg          the weather-scene frog (pond.html <svg class="frog-svg">),
//                                        with the parts the app hides by default removed, exactly as
//                                        its CSS does (.frog-scarf, .frog-brows: display none)
//   public/images/pond-weather-icon.webp the app icon (public/branding/icon-180.png), 128 px
//   public/widget/frog-neutral.png       SL-003: the same frog as a 1024 px wide PNG for the owner's
//   public/widget/frog-snow.png          Home Screen widget (PW-083.1), plus the two weather
//   public/widget/frog-storm.png         variants the app shows: scarf (snow) and brows (storm).
//                                        Fixed addresses: the widget loads them by name.
// Needs Python with Pillow and cairosvg (pip install cairosvg).
// Never use public/pond-hop-frog.svg: that is the frog of the Pond Hop mini-game.
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';

const app = process.argv[2];
if (!app) throw new Error('Usage: node scripts/pond-artwork.mjs APP_CHECKOUT');
const html = readFileSync(join(app, 'pond.html'), 'utf8');
const start = html.indexOf('<svg class="frog-svg"');
if (start < 0 || html.indexOf('<svg class="frog-svg"', start + 1) >= 0) throw new Error('Expected exactly one scene frog in pond.html');
const scene = html.slice(start, html.indexOf('</svg>', start) + 6);

// Parts hidden by the app's default CSS. Fail if the app no longer hides them, so a change in the
// app is noticed instead of copied blindly. `keep` leaves one of them in, as the app shows it in that
// weather (.scene[data-weather-family=snow] .frog-scarf, [data-weather-family=storm] .frog-brows).
const hidden = ['frog-scarf', 'frog-brows'];
function frog(keep = null) {
  let svg = scene;
  for (const name of hidden) {
    if (name === keep) continue;
    if (!svg.includes(`<g class="${name}"`)) continue; // older releases (v1.1.0) do not have this part
    if (!new RegExp(`\\.${name}[,{]|\\.scene \\.${name}[,{]`).test(html)) throw new Error(`The app no longer hides .${name}; review the frog by hand`);
    const open = svg.indexOf(`<g class="${name}"`);
    let depth = 0, i = open;
    for (const m of svg.slice(open).matchAll(/<g\b|<\/g>/g)) {
      depth += m[0] === '</g>' ? -1 : 1;
      if (depth === 0) { i = open + m.index + 4; break; }
    }
    svg = svg.slice(0, open) + svg.slice(i);
  }
  if (keep && !svg.includes(`<g class="${keep}"`)) throw new Error(`.${keep} not found in the scene frog`);
  return svg.replace('<svg class="frog-svg"', '<svg').replace(/ class="[^"]*"/g, '').replace(/\n\s*\n/g, '\n') + '\n';
}
const svg = frog();
writeFileSync('public/images/pond-frog.svg', svg);

execFileSync('python3', ['-c', `from PIL import Image
im = Image.open(${JSON.stringify(join(app, 'public/branding/icon-180.png'))}).convert('RGB').resize((128, 128), Image.LANCZOS)
im.save('public/images/pond-weather-icon.webp', 'WEBP', quality=90, method=6)`]);
// SL-003: widget images, rendered from the same SVG text (1024 px wide, transparent background).
mkdirSync('public/widget', {recursive: true});
for (const [name, keep] of [['neutral', null], ['snow', 'frog-scarf'], ['storm', 'frog-brows']]) {
  execFileSync('python3', ['-c', `import sys, cairosvg
cairosvg.svg2png(bytestring=sys.stdin.buffer.read(), write_to=${JSON.stringify(`public/widget/frog-${name}.png`)}, output_width=1024)`], {input: frog(keep)});
}
console.log('Wrote public/images/pond-frog.svg, public/images/pond-weather-icon.webp and public/widget/frog-{neutral,snow,storm}.png');
