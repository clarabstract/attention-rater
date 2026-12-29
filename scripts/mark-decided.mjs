#!/usr/bin/env node
// Records in a ratings file that an item has been decided, without rating it
// again: the reviewer decided it, or a specialist that decides alone did. The
// other factors stay as the rater judged them; the rule gives the new level.
//
//   node mark-decided.mjs <ratings.json> --item <ref> --provenance <file> --reviewers-root <root> [--of <file>] [--wording <sum>]
//
// --provenance: the record that says who decided it, written first. The words
//   and the date come from there. `told` with a quote is the reviewer's own
//   decision.
// --reviewers-root, or REVIEWERS_ROOT: for the reviewer's log, which says
//   whether they went back on it, and their profile.
// --of, --wording: both for a reviewer's finding, and needed for one: the
//   findings file it was rated from, and the sum of the finding's wording now,
//   as the review page's `findings` command prints it (`[of <sum>]`). The
//   page's package owns how that sum is made, so it's handed over, not worked
//   out here.
// --wording for an item of a plan or a contract: the sum of what it says now,
//   as its caller's script prints it (for a contract, spec-component's
//   goes-ahead.mjs --before-rating). It becomes the item's `of`. Without it
//   the item has none any more: the one it was rated on may be of text from
//   before the decision.
//
// Only for an item that now goes no further than the decision. One that adds
// something nobody decided, or was reworded for another reason, goes back to
// the rater: nothing here reads the item, so it can't tell.
//
// Refused, with nothing written: an item with no rating, or no decision in the
// record; an entry with `added`, which says it goes further; a specialist that
// the ratings' reviewer's profile doesn't say decides alone, or that the item
// wasn't routed to (one with no specialist, as after an earlier marking, passes
// when its factors give Skip, only one specialist decides alone and the decision
// isn't older than the one it was marked with, as one with no date may be); a
// specialist's decision on an item the reviewer decided, that it handed back, or
// that is partly the reviewer's (routed, with high reviewer leverage); a
// decision from before the reviewer corrected the item's rating to something
// above Skip, or said it wasn't decided, by their log or by the answers.yaml
// beside the ratings, where a correction is until it's logged; a line of their
// log that may be about the item and can't be read; ratings made from another
// version of the findings file; a decision on a finding whose `of` isn't the
// wording given.

import { readFileSync, writeFileSync, existsSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { parse } from 'yaml';
import { applyRule, textSum } from './apply-rule.mjs';
import { readLog } from './calibration-log.mjs';
import { rate } from './rule.mjs';

const key = (name) => String(name ?? '').replace(/^\s*specialist agent:\s*/i, '').split(',')[0].trim().toLowerCase().replace(/[-_\s]+/g, ' ');

// The specialists the profile's Specialists table says decide alone. The
// review page reads the same table the same way (review-viewer's decidesAlone).
export function decidesAlone(profile) {
  const out = new Set();
  let at = null;
  for (const line of String(profile ?? '').split(/\r?\n/)) {
    if (!line.trim().startsWith('|')) { at = null; continue; }
    const row = line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    if (!at) at = { who: row.findIndex((c) => /^specialist$/i.test(c)), alone: row.findIndex((c) => /^decides alone$/i.test(c)) };
    else if (at.who >= 0 && at.alone >= 0 && /^yes$/i.test(row[at.alone] ?? '')) out.add(key(row[at.who]));
  }
  return out;
}

// An item with no specialist was marked before, which clears the name, or was
// never routed. Then only the caller's record says it was the specialist's, so
// it can't take off the reviewer what the rater left with them.
function checkUnrouted(ref, old, entry, date, alone) {
  const was = old.factors.decided ?? {};
  const { level } = rate(old.factors); // the one in the file may be from before the factors changed
  if (level !== 'skip') throw new Error(`${ref} wasn't routed to the ${entry.specialist} specialist, and is rated ${level} for the reviewer: have it rated`);
  if (alone.size > 1) throw new Error(`${ref} names no specialist, and more than one decides alone, so it can't be told whose it is: have it rated`);
  if (was.origin === 'specialist' && was.date && (!date || String(date) < String(was.date))) throw new Error(`the decision on record for ${ref} is older than the one it was marked with, or has no date: put the record right first`);
}

// Stops when the reviewer pulled the item back after `entry` was decided: they
// said it wasn't decided, or took it above Skip. A correction with no date isn't
// logged yet. On the same day a specialist's decision counts as the earlier
// one, and the reviewer's own words as the later.
function checkPulledBack(ref, entry, date, corrections) {
  const back = corrections.filter((c) => (c.factor === 'decided' && c.to !== 'yes') || c.level?.to !== 'skip');
  if (back.some((c) => c.date === null)) throw new Error(`the reviewer corrected the rating of ${ref}, and that is not logged yet: run the review page's calibrate command and take the correction out of the answers, then have it rated again unless they decided it since`);
  if (back.some((c) => !date || c.date > date || (c.date === date && entry.origin !== 'told'))) throw new Error(`the reviewer corrected the rating of ${ref} after that decision, or it can't be told that they didn't: have it rated again`);
}

// A field of a line of the log, also of one that is cut off or damaged;
// undefined when it doesn't show.
function fieldIn(text, name) {
  try {
    return JSON.parse(new RegExp(`"${name}"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")`).exec(text)[1]);
  } catch {
    return undefined;
  }
}

// The corrections of an item in the reviewer's log. A line that breaks the
// format, by a rule made since for instance, counts when it says enough, and
// stops this when it may be about the item and doesn't.
function loggedCorrections(file, about) {
  const { entries, bad } = readLog(file);
  const found = entries.filter((e) => e.kind === 'correction' && Object.entries(about).every(([k, v]) => e[k] === v));
  for (const { line, text } of bad) {
    if (Object.entries(about).some(([k, v]) => ![v, undefined].includes(fieldIn(text, k))) || fieldIn(text, 'kind') === 'miss') continue;
    let e = null;
    try {
      e = JSON.parse(text);
    } catch { /* damaged */ }
    const known = e && Object.keys(about).every((k) => e[k]) && /^\d{4}-\d\d-\d\d$/.test(e.date) && e.factor && e.to && e.level?.to;
    if (!known) throw new Error(`line ${line} of ${file} can't be read, and may be a correction of ${about.item}: put that line right first`);
    found.push(e);
  }
  return found;
}

// The reviewer's corrections of `ref`: those in their log, and those still in
// the answers beside the ratings.
function correctionsOf(doc, ref, file, root) {
  const logged = loggedCorrections(join(root, String(doc.reviewer), 'calibration.jsonl'), { scope: doc.scope, skill: doc.skill, item: ref });
  const answers = join(dirname(file), 'answers.yaml');
  const list = existsSync(answers) ? parse(readFileSync(answers, 'utf8'))?.answers : null;
  const factors = doc.items?.[ref]?.factors;
  const pending = (Array.isArray(list) ? list : []).filter((a) => a?.factors && factors && [a.on, a.note, `notes.${a.note}`, `finding:${a.finding}`].includes(ref));
  return [...logged, ...pending.flatMap((a) => {
    const level = { to: rate({ ...factors, ...a.factors }).level };
    return Object.entries(a.factors).map(([factor, to]) => ({ date: null, factor, to, level }));
  })];
}

// `doc` with item `ref` decided, as `entry`, its provenance entry, says. Throws
// when it can't be. `alone`: decidesAlone's set. `wording`: the sum of its wording
// now, which a finding needs. `corrections`: the reviewer's of its rating, each
// { date, factor, to, level: { to } } as in their log, or with a null date when not logged.
export function markDecided(doc, ref, entry, { alone = new Set(), wording = null, corrections = [] } = {}) {
  if (wording === '') throw new Error('--wording is empty: give the sum, or for an item of a plan or a contract leave the option out');
  const old = Object.hasOwn(doc?.items ?? {}, ref) ? doc.items[ref] : null;
  if (!old?.factors) throw new Error(`${ref} has no rating: have it rated`);
  if (!['told', 'specialist'].includes(entry?.origin)) throw new Error(`the provenance record has no decision on ${ref}: record who decided it first`);
  if (entry.added) throw new Error(`the provenance record says ${ref} adds something to what was decided: have it rated`);
  const finding = ref.startsWith('finding:');
  if (finding) {
    if (!wording) throw new Error(`${ref} is a reviewer's finding: give the sum of its wording now with --wording`);
    if (!entry.of) throw new Error(`the provenance record doesn't say which wording of ${ref} was decided on (its of), so the decision doesn't count`);
    if (String(entry.of) !== wording) throw new Error(`the decision on ${ref} was made on another wording of it, so it doesn't count`);
  }
  const { specialistReview, of: _ratedOn, ...item } = old;
  if (wording && !finding) item.of = wording;
  const date = entry.date instanceof Date ? entry.date.toISOString().slice(0, 10) : entry.date;
  const by = { origin: entry.origin, ...(date ? { date: String(date) } : {}) };
  checkPulledBack(ref, entry, by.date, corrections);
  if (entry.origin === 'specialist') {
    if (old.factors.decided?.origin === 'told') throw new Error(`the reviewer decided ${ref}, so a specialist's decision doesn't replace theirs: keep their entry, and add a specialist-review block`);
    if (old.specialist && key(old.specialist) !== key(entry.specialist)) throw new Error(`${ref} wasn't routed to the ${entry.specialist} specialist`);
    if (!alone.has(key(entry.specialist))) throw new Error(`the reviewer's profile doesn't say that the ${entry.specialist} specialist decides alone, so the reviewer has to approve its decision`);
    if (!entry.decision) throw new Error(`the provenance record doesn't say what the specialist decided on ${ref}`);
    if (specialistReview) throw new Error(`the specialist handed ${ref} back, so only the reviewer's own decision settles it`);
    if (old.specialist && old.factors.leverage?.value === 'high') throw new Error(`part of ${ref} is the reviewer's, by its high reviewer leverage: have the specialist decide only its own part and hand the rest back (outcome: cant-decide), and have it rated`);
    if (!old.specialist) checkUnrouted(ref, old, entry, by.date, alone);
    item.specialist = null;
    item.factors = { ...old.factors, decided: { value: 'yes', ...by, why: String(entry.decision).trim() } };
  } else {
    if (!entry.quote) throw new Error(`the provenance record has no quote of the reviewer's words on ${ref}`);
    // one the specialist hasn't looked at yet, as it reads now, still goes to it
    const looked = entry['specialist-review'];
    const done = ['decided', 'agrees'].includes(looked?.outcome) && old.specialist && key(looked.specialist) === key(old.specialist) && (!finding || String(looked.of) === wording);
    if (specialistReview || done) item.specialist = null;
    item.factors = { ...old.factors, decided: { value: 'yes', quote: String(entry.quote).trim(), ...by, why: 'The reviewer decided it' } };
  }
  const next = { ...doc, items: { ...doc.items, [ref]: item } };
  const { errors } = applyRule(next);
  if (errors.length) throw new Error(errors.join('\n'));
  return next;
}

const OPTIONS = ['item', 'provenance', 'reviewers-root', 'of', 'wording'];
// parseArgs takes a value that starts with a hyphen only after an equals sign,
// and one sum in 64 starts with one.
function joinWording(argv) {
  const at = argv.indexOf('--wording');
  const next = argv[at + 1];
  if (at < 0 || !next?.startsWith('-') || OPTIONS.some((o) => next === `--${o}` || next.startsWith(`--${o}=`))) return argv;
  return [...argv.slice(0, at), `--wording=${next}`, ...argv.slice(at + 2)];
}

function main(argv) {
  const usage = 'usage: node mark-decided.mjs <ratings.json> --item <ref> --provenance <file> --reviewers-root <root> [--of <findings file>] [--wording <sum>]';
  let v;
  let files;
  try {
    ({ values: v, positionals: files } = parseArgs({ args: joinWording(argv), allowPositionals: true, options: Object.fromEntries(OPTIONS.map((o) => [o, { type: 'string' }])) }));
  } catch (e) {
    console.error(`${e.message}\n${usage}`);
    return 2;
  }
  if (files.length !== 1 || !v.item || !v.provenance) {
    console.error(usage);
    return 2;
  }
  try {
    const doc = JSON.parse(readFileSync(files[0], 'utf8'));
    if (v.item.startsWith('finding:') && !v.of) throw new Error(`${v.item} is a reviewer's finding: name the findings file with --of`);
    if (v.item.startsWith('finding:') && v.wording === undefined) throw new Error(`${v.item} is a reviewer's finding: give the sum of its wording now with --wording`);
    if (v.of && doc.of !== textSum(readFileSync(v.of, 'utf8'))) throw new Error(`the ratings weren't made from ${v.of} as it is now: have it rated again`);
    const entry = parse(readFileSync(v.provenance, 'utf8'))?.[v.item];
    const root = v['reviewers-root'] ?? process.env.REVIEWERS_ROOT;
    if (!root) throw new Error('--reviewers-root or REVIEWERS_ROOT is needed, for the reviewer\u2019s log and profile: without them it can\u2019t be told whether they went back on the decision');
    const alone = decidesAlone(readFileSync(join(root, String(doc.reviewer), 'profile.md'), 'utf8')); // a root or name that is wrong has none
    const next = markDecided(doc, v.item, entry, { alone, wording: v.wording, corrections: correctionsOf(doc, v.item, files[0], root) });
    writeFileSync(files[0], JSON.stringify(next, null, 2) + '\n');
    const { level, route } = next.items[v.item];
    console.log(`${v.item}: ${level}${route === 'reviewer' ? '' : `, still with ${route}`}`);
    return 0;
  } catch (e) {
    console.error(`Nothing written: ${e.message}`);
    return 1;
  }
}

// The real path, so it also runs when started through a link to the
// skill's folder.
const startedAs = process.argv[1] && existsSync(process.argv[1]) ? realpathSync(process.argv[1]) : '';
if (startedAs && import.meta.url === pathToFileURL(startedAs).href) process.exitCode = main(process.argv.slice(2));
