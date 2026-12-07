// SL-001 (owner, 7 December 2026: "page refresh gets the latest elements"): every page links its
// stylesheet and images with ?v=<first 10 hex of the file's SHA-256>, so a changed file gets a new
// address and a refresh always loads it, even where an older copy is still in a browser cache.
// Run after changing any file under public/images or public/site.css:
//   node scripts/stamp-assets.mjs          rewrite the links in public/*.html
//   node scripts/stamp-assets.mjs --check  fail if any link is missing or out of date
import {readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const check = process.argv.includes('--check');
const version = path => createHash('sha256').update(readFileSync('public' + path)).digest('hex').slice(0, 10);
const link = /(\b(?:src|href|srcset)=")([^"]+)(")/g;
const stamp = value => value.split(/,\s*/).map(part => part.replace(/^(\/(?:images\/[^?\s"]+|site\.css))(?:\?v=[0-9a-f]+)?/,
  (_, path) => `${path}?v=${version(path)}`)).join(', ');
let stale = [];
for (const name of readdirSync('public').filter(name => name.endsWith('.html'))) {
  const file = 'public/' + name, before = readFileSync(file, 'utf8');
  const after = before.replace(link, (_, a, value, b) => a + stamp(value) + b);
  if (after === before) continue;
  if (check) stale.push(file); else { writeFileSync(file, after); console.log('Stamped', file); }
}
if (check && stale.length) { console.error('Out-of-date asset links in ' + stale.join(', ') + ': run node scripts/stamp-assets.mjs'); process.exit(1); }
if (check) console.log('Asset links are current');
