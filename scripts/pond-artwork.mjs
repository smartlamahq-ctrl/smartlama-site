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
//   public/widget/frog-*.png             SL-004: the frog for the owner's Home Screen widget (PW-083.1),
//                                        1024 px wide, one for each kind of weather by day and night
//                                        (WIDGET_FROGS below). Built from the same frog plus the app's own
//                                        reaction props (public/frog-interactions.js: BASE, DETAILS,
//                                        MATERIALS, materials()), wrapped as the app wraps them. Only the
//                                        warm hat (WARM_HAT) and the umbrella frog's raised right foreleg
//                                        (RAISED_RIGHT_LEG) are drawn here: the app has neither (owner
//                                        approved both, 16 December 2026). Fixed addresses: the
//                                        widget loads them by name. frog-neutral, frog-snow and frog-storm
//                                        are the SL-003 images, kept until the widget uses the new names.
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
// SL-004: widget images (1024 px wide, transparent background), all on 1 canvas with room above the
// head for hats and the umbrella, so the frog keeps its size from image to image.
// The canvas ends where the frogs' drawing starts on the left (x 27) and above the warm hat's pompom
// (y -55): no frog draws in the border cut away (owner, 16 December 2026: the widget frog's rectangle had
// empty room). The widget sizes the frog by this canvas: 243 x 285 (FROG_RATIO in its widget.js).
const WIDGET_CANVAS = '27 -55 243 285';
const props = readFileSync(join(app, 'public/frog-interactions.js'), 'utf8');
const table = name => {
  const start = props.indexOf(`const ${name}={`);
  if (start < 0) throw new Error(`${name} not found in public/frog-interactions.js; review the props by hand`);
  return Object.fromEntries([...props.slice(start, props.indexOf('\n};', start)).matchAll(/\n ([a-zA-Z]+):'((?:[^'\\]|\\.)*)'/g)].map(m => [m[1], m[2]]));
};
const BASE = table('BASE'), DETAILS = table('DETAILS');
const MATERIALS = Object.fromEntries([...props.slice(props.indexOf('const MATERIALS='), props.indexOf('};', props.indexOf('const MATERIALS='))).matchAll(/'(#[0-9a-f]{6})':'([a-z]+)'/g)].map(m => [m[1], m[2]]));
const head = 'function materials(id){return `', at = props.indexOf(head);
if (at < 0 || !Object.keys(MATERIALS).length) throw new Error('materials not found in public/frog-interactions.js; review the props by hand');
const defs = props.slice(at + head.length, props.indexOf('`}', at)).replaceAll('${id}', 'w');
// The app's wrapper for a prop (reactionArtwork), with its materials as gradients.
const prop = art => {
  for (const [color, material] of Object.entries(MATERIALS)) art = art.replaceAll(`fill="${color}"`, `fill="url(#w-${material})"`);
  return `<g fill="#42624f" stroke="#496753" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${art.replaceAll('RX-', 'w-')}</g>`;
};
const appProp = name => { if (!(name in BASE)) throw new Error(`prop ${name} not found in public/frog-interactions.js`); return prop(BASE[name] + (DETAILS[name] || '')); };
// The umbrella frog raises its right front leg to the stick (owner feedback, 16 December 2026, 20:30: "need to fix the
// frog extra hand when holding the umbrella - need to raise his front hand/leg instead"; image approved 20:35).
// The app's umbrella prop brings its own paw on the stick (UMBRELLA_PAW) for the app's articulated frog, which lifts an
// arm to it; on the standing scene frog that paw was a third hand. So the prop is used without its paw, the scene frog's
// right foreleg and paw leave the ground, and the same leg rises from its resting root at 178,188 to the grip, drawn in
// the app's foreleg stroke (15 wide, #6cab50) and the rig's hand size (ellipse rx 10 ry 7, turned 15°). This curve is
// new artwork, like the warm hat: an owner-approved exception to "never redraw an app's mascot" (README, Rules).
const UMBRELLA_PAW = '<path d="M199 142q8-6 16-1" fill="none" stroke="#75b557" stroke-width="10"/>';
const GRIP = [207, 142];   // where the prop's own paw held the stick
const umbrellaProp = () => {
  if (!BASE.umbrella.includes(UMBRELLA_PAW)) throw new Error('The umbrella prop no longer has its own paw; review the umbrella frog by hand');
  return prop(BASE.umbrella.replace(UMBRELLA_PAW, '') + (DETAILS.umbrella || ''));
};
const RAISED_RIGHT_LEG = `<path d="M178 188 Q${GRIP[0] + 20} ${GRIP[1] + 40} ${GRIP[0]} ${GRIP[1]}" fill="none" stroke="#6cab50" stroke-width="15" stroke-linecap="round"/>`
  + `<ellipse rx="10" ry="7" transform="translate(${GRIP[0]} ${GRIP[1]}) rotate(15)" fill="#81bd59" stroke="#568b47" stroke-width="1.5"/>`;
const RIGHT_FORELEG = ' M178 188 Q187 215 197 213', RIGHT_PAW = '<ellipse cx="197" cy="213" rx="22" ry="9" fill="#81bd59" stroke="#568b47" stroke-width="1.5"/>';
const raiseRightLeg = svg => {
  if (!svg.includes(RIGHT_FORELEG) || !svg.includes(RIGHT_PAW)) throw new Error('The scene frog right foreleg changed; review the umbrella frog by hand');
  return svg.replace(RIGHT_FORELEG, '').replace(RIGHT_PAW, '');
};
// New: a knitted warm hat in the app's colours (blue and cream materials), in the frog's 270x230 space.
const WARM_HAT = '<path d="M80 20Q78-30 137-33Q196-30 194 20Z" fill="#7693bb"/><path d="M104 14Q106-20 124-29M137 14V-32M170 14Q168-20 150-29" fill="none" stroke="#5f7fa8" stroke-width="2"/><path d="M74 10Q137-4 200 10L201 30Q137 17 73 30Z" fill="#f6eedc"/><path d="M90 13v14M110 10v14M130 8v14M150 8v14M170 10v14M188 12v14" fill="none" stroke="#dfcdb7" stroke-width="2"/><circle cx="137" cy="-40" r="13" fill="#f6eedc"/>';
const WIDGET_FROGS = {
  plain: [null, []],                                  // cloudy and fog by day
  sunglasses: [null, [appProp('glasses')]],           // clear by day
  sunhat: [null, [appProp('sunhat'), appProp('glasses')]],   // hot and clear by day
  umbrella: [null, [umbrellaProp(), RAISED_RIGHT_LEG], raiseRightLeg],                 // rain, day and night
  'storm-umbrella': ['frog-brows', [umbrellaProp(), RAISED_RIGHT_LEG], raiseRightLeg], // storm, day and night
  warm: ['frog-scarf', [prop(WARM_HAT)]],             // snow or cold by day
  nightcap: [null, [appProp('cap')]],                 // clear, cloudy and fog at night
  'night-warm': ['frog-scarf', [appProp('cap')]],     // snow or cold at night
};
mkdirSync('public/widget', {recursive: true});
for (const [name, [keep, extra, pose = s => s]] of Object.entries(WIDGET_FROGS)) {
  const svg = pose(frog(keep)).replace('<svg viewBox="0 0 270 230"', `<svg viewBox="${WIDGET_CANVAS}"`).replace(/<\/svg>\s*$/, defs + extra.join('') + '</svg>\n');
  if (!svg.startsWith(`<svg viewBox="${WIDGET_CANVAS}"`)) throw new Error('The scene frog no longer has viewBox 0 0 270 230; review the canvas');
  execFileSync('python3', ['-c', `import sys, cairosvg
cairosvg.svg2png(bytestring=sys.stdin.buffer.read(), write_to=${JSON.stringify(`public/widget/frog-${name}.png`)}, output_width=1024)`], {input: svg});
}
console.log(`Wrote public/images/pond-frog.svg, public/images/pond-weather-icon.webp and ${Object.keys(WIDGET_FROGS).length} widget frogs in public/widget/`);
