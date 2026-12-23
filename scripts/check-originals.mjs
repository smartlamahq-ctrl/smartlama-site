// R20: every published picture and clip says where it comes from, so any session can rebuild or change it
// (owner, 23 December 2026: "a test to validate that relevant items are stored for other sessions").
//
//   node scripts/check-originals.mjs            fails when a file is missing from originals.json or changed since
//   node scripts/check-originals.mjs --record   writes the current fingerprints after you updated the sources by hand
//
// The Developer Archive checks daily that the originals named here exist (checks/stored_items.py).
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const LIST = 'originals.json', PICTURE = /\.(png|jpe?g|webp|svg|gif|avif|mp4|webm)$/i;
const record = JSON.parse(readFileSync(LIST, 'utf8')), files = record.files, problems = [];
const published = ['public', 'community/public'].flatMap(root =>
  readdirSync(root, { recursive: true }).map(name => `${root}/${name}`)).filter(name => PICTURE.test(name));

for (const name of published) {
  const now = createHash('sha256').update(readFileSync(name)).digest('hex').slice(0, 16), entry = files[name];
  if (!entry) { problems.push(`${name}: not in ${LIST}`); continue; }
  if (!entry.from || (/Developer Archive/.test(entry.from) && !entry.archive?.length)) problems.push(`${name}: no source recorded`);
  if (process.argv.includes('--record')) entry.sha256 = now;
  else if (entry.sha256 !== now) problems.push(`${name}: changed, but ${LIST} still describes the old file`);
}
for (const name of Object.keys(files)) if (!published.includes(name)) problems.push(`${name}: in ${LIST} but no longer published`);

if (process.argv.includes('--record')) writeFileSync(LIST, JSON.stringify(record, null, 2) + '\n');
for (const problem of problems) console.log(`::error::${problem}`);
console.log(problems.length
  ? `Fix: store the original in the Developer Archive (Originals/smartlama-site/), record it in ${LIST}, then run with --record.`
  : `Every published picture has its source: ${published.length} files`);
process.exit(problems.length ? 1 : 0);
