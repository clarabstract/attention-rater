#!/usr/bin/env node
// Fills in each item's level, route and step in a ratings file from its
// factors, using the rule in rule.mjs, and checks the file while it's there.
//
// The rater agent judges the four factors; this script, not the agent, turns
// them into levels, so the arithmetic is the same everywhere.
//
//   node apply-rule.mjs <ratings.json> [--of <file> --sum <sum>] [--check]
//   node apply-rule.mjs --of <file>     prints the file's sum
//
// Items of a reviewer's findings (finding:<id>) are refused without --of.
//
// --of: the file the rated items were read from, when it is replaced from run
// to run (a reviewer's findings). Its sum is written as the ratings' `of`, so
// a page can tell ratings made from an earlier version, and not use them. Take
// the sum before reading the file and give it back as --sum: when the file
// changed while it was being rated, nothing is written.
// --check: change nothing; exit 1 if any stored level disagrees with the rule
// or the file breaks the format. Format: references/ratings-format.md.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { rate, FACTORS, DECIDED_VALUES, SCALE_VALUES } from './rule.mjs';

export const ORIGINS = ['told', 'built-on', 'own', 'from-solution', 'specialist'];
const WHY_MAX = 200;
const SUM = /^[\w-]{16}$/; // the form a caller's script prints it in, as spec-component's goes-ahead.mjs --before-rating does
const RATED = /^\d{4}-\d\d-\d\d(?:T\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d))?$/;
const OTHER_ZONE = /T.*[+-]\d\d:\d\d$/; // in older files only: main refuses to write one
const RATED_IS = 'top-level rated must be the time of the rating in UTC, such as 2026-12-05T17:30:00Z, or in an older file its day';

// A day or a time that exists: Date turns 30 February into 2 March.
function isRated(v) {
  if (typeof v !== 'string' || !RATED.test(v)) return false;
  const utc = v.replace(OTHER_ZONE, (t) => `${t.slice(0, -6)}Z`);
  const date = new Date(utc);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(utc.slice(0, 19).replace('Z', ''));
}

// A test case written as Given ... When ... Then. Those words are ordinary
// ones too, so in lower case, or apart from each other, more has to fit:
const LINE = String.raw`(?:^|\n)[^\p{L}\n]*`; // a line's start, past a bullet, number or markup
const CLAUSE = String.raw`(?:^|[^\p{L}\p{N}\s]|\n)\s*`; // after punctuation, or at a line's start
const TO = String.raw`(?:(?:(?![.!?]\s)[^])*?|[^]*?(?:\n|[.!?]\s)[^\p{L}\n]*)`; // in the same sentence, or to the start of a line or sentence
const CASES = [
  /\bGiven\b.*\b(When|Then)\b/, // on one line, with its capitals
  new RegExp(`${LINE}given\\b[^]*?\\n[^\\p{L}\\n]*(?:when|then)\\b`, 'iu'), // a line for each
  new RegExp(`${CLAUSE}given\\b${TO}\\bwhen\\b${TO}\\bthen\\b`, 'iu'), // all three, in order
];

const REWORD = ": say it in other words, without the case's steps";
const CUT = ': cut the quote to the words that carry the decision'; // they are the reviewer's, so never reworded

// Reasons are one line each and never carry case text. This can't prove the
// second, but it catches the usual ways case text leaks in.
export function whyProblems(why) {
  const problems = [];
  if (typeof why !== 'string' || why.trim() === '') return ['missing'];
  if (/[\r\n]/.test(why)) problems.push('more than one line');
  if (why.length > WHY_MAX) problems.push(`longer than ${WHY_MAX} characters`);
  if (CASES.some((c) => c.test(why))) problems.push(`reads like a test case (Given ... When/Then)${REWORD}`);
  if (/\b(Scenario|Examples):/.test(why)) problems.push(`mentions a Gherkin scenario${REWORD}`);
  return problems;
}

// A reviewer's quote may run longer than a reason, but carries no case either.
const quoteProblems = (quote) => whyProblems(quote).filter((p) => p.endsWith(REWORD)).map((p) => p.replace(REWORD, CUT));

export function checkItem(ref, item) {
  const errors = [];
  const f = item?.factors;
  if (!f || typeof f !== 'object') return [`${ref}: no factors`];
  for (const name of FACTORS) {
    const factor = f[name];
    if (!factor || typeof factor !== 'object') { errors.push(`${ref}: factor ${name} missing`); continue; }
    const allowed = name === 'decided' ? DECIDED_VALUES : SCALE_VALUES;
    if (!allowed.includes(factor.value)) errors.push(`${ref}: ${name} value must be one of ${allowed.join(' / ')}`);
    for (const p of whyProblems(factor.why)) errors.push(`${ref}: ${name} reason ${p}`);
  }
  const d = f.decided;
  if (d && typeof d === 'object') {
    if (!ORIGINS.includes(d.origin)) errors.push(`${ref}: decided origin must be one of ${ORIGINS.join(' / ')}`);
    if (d.origin === 'told' && !(typeof d.quote === 'string' && d.quote.trim())) errors.push(`${ref}: decided is told but has no quote of the words that decided it`);
    for (const p of quoteProblems(d.quote)) errors.push(`${ref}: decided quote ${p}`);
    if (d.value === 'yes' && d.origin === 'own') errors.push(`${ref}: decided is yes but origin is own`);
    if (d.value === 'no' && d.origin !== 'own') errors.push(`${ref}: decided is no but origin is ${d.origin} (use partly if the agent added to it)`);
  }
  if (item.of !== undefined && !(typeof item.of === 'string' && SUM.test(item.of))) errors.push(`${ref}: of must be the sum the caller gave for the item, 16 letters, digits, _ or -; with none given, leave it out`);
  if (item.specialist !== undefined && item.specialist !== null && (typeof item.specialist !== 'string' || !item.specialist)) {
    errors.push(`${ref}: specialist must be a name or null`);
  }
  const sr = item.specialistReview;
  if (sr !== undefined && sr !== null) {
    if (!item.specialist) errors.push(`${ref}: specialistReview without a specialist`);
    if (sr.outcome !== 'cant-decide') errors.push(`${ref}: specialistReview outcome must be cant-decide (a decision goes in decided, origin specialist)`);
    for (const p of whyProblems(sr.why)) errors.push(`${ref}: specialistReview reason ${p}`);
  }
  return errors;
}

export function applyRule(doc) {
  const errors = [];
  const changed = [];
  if (!doc || typeof doc !== 'object' || !doc.items || typeof doc.items !== 'object') {
    return { errors: ['file has no items object'], changed };
  }
  for (const key of ['reviewer', 'skill', 'scope']) {
    if (typeof doc[key] !== 'string' || !doc[key]) errors.push(`top-level ${key} missing`);
  }
  if (doc.rated !== undefined && !isRated(doc.rated)) errors.push(RATED_IS);
  for (const [ref, item] of Object.entries(doc.items)) {
    const itemErrors = checkItem(ref, item);
    errors.push(...itemErrors);
    if (itemErrors.length) continue;
    const r = rate(item.factors, {
      specialist: item.specialist ?? null,
      specialistCantDecide: item.specialistReview?.outcome === 'cant-decide',
    });
    if (item.level !== r.level || item.route !== r.route || item.step !== r.step) {
      changed.push({ ref, from: item.level ?? null, to: r.level });
      item.level = r.level;
      item.route = r.route;
      item.step = r.step;
    }
  }
  return { errors, changed };
}

// The SHA-256 of a text with \n line ends, in hex.
export const textSum = (text) => createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');

function main(argv) {
  const args = argv.filter((a) => a !== '--check');
  const checkOnly = args.length !== argv.length;
  const at = args.indexOf('--of');
  const [, of] = at < 0 ? [] : args.splice(at, 2);
  const sumAt = args.indexOf('--sum');
  const [, before] = sumAt < 0 ? [] : args.splice(sumAt, 2);
  if (of && !before && !checkOnly && args.length === 0) {
    console.log(textSum(readFileSync(of, 'utf8')));
    return 0;
  }
  if (args.length !== 1 || (at >= 0 && !of) || (sumAt >= 0 && !(of && before)) || (of && !before && !checkOnly)) {
    console.error('usage: node apply-rule.mjs <ratings.json> [--of <file> --sum <its sum, taken before reading it>] [--check]\n       node apply-rule.mjs --of <file>   prints its sum');
    return 2;
  }
  const file = args[0];
  const doc = JSON.parse(readFileSync(file, 'utf8'));
  const { errors, changed } = applyRule(doc);
  if (!checkOnly && OTHER_ZONE.test(doc.rated) && isRated(doc.rated)) errors.push(RATED_IS);
  // a finding's rating may let it go ahead without the reviewer, so it counts only from a file checked against the findings it was made from
  const findings = Object.keys(doc.items ?? {}).filter((ref) => ref.startsWith('finding:'));
  if (findings.length && !of) errors.push(`${findings.join(', ')}: a reviewer's findings are rated in a file of their own (review/findings-attention.json) with --of <the findings file> --sum <its sum>; without that a page counts them as unrated`);
  for (const e of errors) console.error(`error: ${e}`);
  const sum = of ? textSum(readFileSync(of, 'utf8')) : null;
  if (before && before !== sum) {
    console.error(`${of} changed while it was being rated, so nothing was written: rate it again as it is now`);
    return 1;
  }
  if (checkOnly) {
    if (sum && doc.of !== sum) {
      console.error(`stale: the ratings weren't made from ${of} as it is now`);
      return 1;
    }
    for (const c of changed) console.error(`stale: ${c.ref} is ${c.from}, the rule gives ${c.to}`);
    return errors.length || changed.length ? 1 : 0;
  }
  if (errors.length) return 1;
  if (sum) doc.of = sum;
  writeFileSync(file, JSON.stringify(doc, null, 2) + '\n');
  const counts = { review: 0, maybe: 0, skip: 0 };
  for (const item of Object.values(doc.items)) counts[item.level]++;
  const routed = Object.values(doc.items).filter((i) => i.route !== 'reviewer').length;
  console.log(`${counts.review} review, ${counts.maybe} maybe, ${counts.skip} skip` + (routed ? `; ${routed} routed to a specialist` : ''));
  return 0;
}

// The real path, so it also runs when started through a link to the
// skill's folder.
const startedAs = process.argv[1] && existsSync(process.argv[1]) ? realpathSync(process.argv[1]) : '';
if (startedAs && import.meta.url === pathToFileURL(startedAs).href) {
  process.exitCode = main(process.argv.slice(2));
}
