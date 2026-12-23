#!/usr/bin/env node
// The website and community texts state the facts in shared-facts.json, and nothing else
// (owner, 23 December 2026; the app said 24 months while the website said 12, SL-010).
import {readFileSync} from 'node:fs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const facts = JSON.parse(read('shared-facts.json'));
const {keepMonths, keepYearsForRequestsAndReports: keepYears} = facts.mail;
if (![keepMonths, keepYears].every(Number.isInteger)) throw new Error('shared-facts.json: the mail periods must be whole numbers');

const problems = [];
const SPELLED = /\b(?:one|two|three|four|five|six|twelve|eighteen|twenty[- ]four)[- ](?:months?|years?)\b/gi;
// Both privacy texts must name both periods and the contact address.
for (const path of ['public/privacy.html', 'community/src/views.js']) {
  // As a reader sees it: no tags, and every kind of space as one space.
  const text = read(path).replace(/<\/?(?:a|b|i|em|strong|span)\b[^>]*>/gi, '').replace(/<\/?[a-z][^>]*>/gi, ' ').replace(/&nbsp;|&#160;|\s+/g, ' ');
  for (const [unit, expected] of [['month', keepMonths], ['year', keepYears]]) {
    const found = [...text.matchAll(new RegExp(`\\b(\\d+)[- ]${unit}s?\\b`, 'gi'))];
    if (!found.length) problems.push(`${path}: does not say how long mail is kept in ${unit}s (${expected})`);
    for (const match of found) if (Number(match[1]) !== expected) problems.push(`${path}: "${match[0]}", the shared fact is ${expected} ${unit}s`);
  }
  for (const [words] of text.matchAll(SPELLED)) problems.push(`${path}: "${words}", write the period in digits so it can be checked`);
  if (!text.includes(facts.contact)) problems.push(`${path}: does not name ${facts.contact}`);
}
// No page names another SmartLama address.
for (const path of ['public/index.html', 'public/privacy.html', 'community/src/views.js', 'README.md', 'community/README.md'])
  for (const [address] of read(path).matchAll(/[\w.+-]+@smartlama\.app\b/gi)) if (address !== facts.contact) problems.push(`${path}: ${address}, the shared contact is ${facts.contact}`);

if (problems.length) {
  for (const problem of problems) console.log((process.env.GITHUB_ACTIONS ? '::error::' : '') + problem);
  console.log('Change the text, or shared-facts.json when the fact itself changed (then also the app\'s Privacy Statement).');
  process.exit(1);
}
console.log(`Shared facts match: mail ${keepMonths} months, ${keepYears} years for requests and reports, ${facts.contact}`);
