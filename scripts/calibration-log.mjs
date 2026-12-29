#!/usr/bin/env node
// Writes and reads a reviewer's calibration log:
// <reviewers-root>/<reviewer>/calibration.jsonl. Append-only. Item references
// only, never case text. Format: references/calibration-log-format.md.
//
// Library use (the review viewer's `calibrate` command imports this, so the
// line format has one owner):
//   import { correctionEntry, missEntry, appendEntries, readLog } from '.../calibration-log.mjs'
//
// Command line:
//   node calibration-log.mjs miss --scope <solution-or-package> --skill <skill> --item <ref>
//        --level <review|maybe|skip> --source <acceptance|finding|bug> --what "<one line>"
//        [--date YYYY-MM-DD] [--reviewers-root <dir>] [--reviewer <name>]
//   node calibration-log.mjs correction --scope ... --skill ... --item ... --factor <decided|impact|leverage>
//        --from <value> --to <value> --why "<rater's reason>" --level-from <level> --level-to <level>
//   node calibration-log.mjs summary [--reviewers-root <dir>] [--reviewer <name>]
//
// Reviewers root and reviewer come from the flags, else REVIEWERS_ROOT and
// REVIEWER. There's no default path: without them the command refuses. It
// also refuses a reviewer with no profile.md, because a mistyped name would log
// to someone nobody rates for, or read as a reviewer with an empty log.

import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { LEVELS, DECIDED_VALUES, SCALE_VALUES } from './rule.mjs';
import { whyProblems } from './apply-rule.mjs';

// Agent uncertainty describes the agent's position, so a reviewer can't correct it.
export const CORRECTABLE = ['decided', 'impact', 'leverage'];
export const MISS_SOURCES = ['acceptance', 'finding', 'bug'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const REF = /^[A-Za-z0-9_.:\/-]+$/;
// An item of a script's or a skill's contract is keyed `<section>.<name>`, and the
// name is as the contract writes it: `arguments-and-options.--format <name>`,
// `writes.nothing else`. Only from spec-component and under those
// sections, so prose is still refused.
const CONTRACT_ITEM = /^(arguments-and-options|arguments|environment|reads|writes|exit-codes|outputs|calls|promises)\.[^\r\n]{1,120}$/;

function today() {
  return new Date().toISOString().slice(0, 10);
}

function need(errors, name, value, test, message) {
  if (value === undefined || value === null || value === '') errors.push(`${name} missing`);
  else if (!test(value)) errors.push(`${name} ${message}`);
}

function common(errors, e) {
  need(errors, 'date', e.date, (v) => DATE.test(v), 'must be YYYY-MM-DD');
  need(errors, 'scope', e.scope, (v) => REF.test(v), 'must be a solution or package name');
  need(errors, 'skill', e.skill, (v) => REF.test(v), 'must be a skill name');
  need(errors, 'item', e.item, (v) => REF.test(v) || (e.skill === 'spec-component' && CONTRACT_ITEM.test(v)), 'must be an item reference, not text');
}

export function validateEntry(e) {
  const errors = [];
  if (!e || typeof e !== 'object') return ['entry must be an object'];
  common(errors, e);
  if (e.kind === 'correction') {
    need(errors, 'factor', e.factor, (v) => CORRECTABLE.includes(v), `must be one of ${CORRECTABLE.join(' / ')}`);
    const allowed = e.factor === 'decided' ? DECIDED_VALUES : SCALE_VALUES;
    need(errors, 'from', e.from, (v) => allowed.includes(v), `must be one of ${allowed.join(' / ')}`);
    need(errors, 'to', e.to, (v) => allowed.includes(v), `must be one of ${allowed.join(' / ')}`);
    if (e.from !== undefined && e.from === e.to) errors.push('from and to are the same: nothing to log');
    for (const p of whyProblems(e.why)) errors.push(`why ${p}`);
    if (!e.level || !LEVELS.includes(e.level.from) || !LEVELS.includes(e.level.to)) {
      errors.push(`level must be { from, to } with values ${LEVELS.join(' / ')}`);
    }
  } else if (e.kind === 'miss') {
    need(errors, 'level', e.level, (v) => LEVELS.includes(v) && v !== 'review', 'must be maybe or skip (a miss is an item rated below Review)');
    need(errors, 'source', e.source, (v) => MISS_SOURCES.includes(v), `must be one of ${MISS_SOURCES.join(' / ')}`);
    for (const p of whyProblems(e.what)) errors.push(`what ${p}`);
  } else {
    errors.push('kind must be correction or miss');
  }
  return errors;
}

// Builders fix the key order, so lines read the same whoever writes them.
export function correctionEntry({ date = today(), scope, skill, item, factor, from, to, why, level }) {
  return { date, scope, skill, item, kind: 'correction', factor, from, to, why, level };
}

export function missEntry({ date = today(), scope, skill, item, level, source, what }) {
  return { date, scope, skill, item, kind: 'miss', level, source, what };
}

export function logPath({ reviewersRoot = process.env.REVIEWERS_ROOT, reviewer = process.env.REVIEWER } = {}) {
  if (!reviewersRoot || !reviewer) {
    throw new Error('reviewers root and reviewer are required (--reviewers-root/--reviewer or REVIEWERS_ROOT/REVIEWER)');
  }
  return join(reviewersRoot, reviewer, 'calibration.jsonl');
}

// Validates every entry before writing any, so a bad batch leaves the log untouched.
export function appendEntries(file, entries) {
  const problems = entries.flatMap((e, i) => validateEntry(e).map((p) => `entry ${i + 1}: ${p}`));
  if (problems.length) throw new Error(problems.join('\n'));
  if (!entries.length) return 0;
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, entries.map((e) => JSON.stringify(e) + '\n').join(''));
  return entries.length;
}

export function readLog(file) {
  if (!existsSync(file)) return { entries: [], bad: [] };
  const entries = [];
  const bad = [];
  readFileSync(file, 'utf8').split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    try {
      const e = JSON.parse(line);
      const errors = validateEntry(e);
      if (errors.length) bad.push({ line: i + 1, errors, text: line });
      else entries.push(e);
    } catch {
      bad.push({ line: i + 1, errors: ['not JSON'], text: line });
    }
  });
  return { entries, bad };
}

// Counts that help the rater spot patterns, such as one factor keeps being
// corrected the same way. Grouped by factor and direction, then by skill.
export function summarize(entries) {
  const corrections = {};
  const misses = {};
  for (const e of entries) {
    if (e.kind === 'correction') {
      const key = `${e.factor} ${e.from} -> ${e.to}`;
      corrections[key] = (corrections[key] ?? 0) + 1;
    } else {
      const key = `${e.skill} rated ${e.level}, caught by ${e.source}`;
      misses[key] = (misses[key] ?? 0) + 1;
    }
  }
  return { total: entries.length, corrections, misses };
}

function parseFlags(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) throw new Error(`unexpected argument ${a}`);
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) throw new Error(`${a} needs a value`);
    flags[a.slice(2)] = v;
    i++;
  }
  return flags;
}

function main(argv) {
  const [command, ...rest] = argv;
  if (!['miss', 'correction', 'summary'].includes(command)) {
    console.error('usage: node calibration-log.mjs <miss|correction|summary> [flags]  (see the top of this file)');
    return 2;
  }
  try {
    const f = parseFlags(rest);
    const file = logPath({ reviewersRoot: f['reviewers-root'] ?? process.env.REVIEWERS_ROOT, reviewer: f.reviewer ?? process.env.REVIEWER });
    const profile = join(dirname(file), 'profile.md');
    if (!existsSync(profile)) throw new Error(`there is no ${profile}, so nothing was read or logged: check the reviewer's name and the reviewers root`);
    if (command === 'summary') {
      const { entries, bad } = readLog(file);
      console.log(JSON.stringify(summarize(entries), null, 2));
      for (const b of bad) console.error(`line ${b.line}: ${b.errors.join('; ')}`);
      return 0;
    }
    let entry;
    if (command === 'miss') {
      entry = missEntry({ date: f.date, scope: f.scope, skill: f.skill, item: f.item, level: f.level, source: f.source, what: f.what });
    } else {
      entry = correctionEntry({
        date: f.date, scope: f.scope, skill: f.skill, item: f.item, factor: f.factor,
        from: f.from, to: f.to, why: f.why, level: { from: f['level-from'], to: f['level-to'] },
      });
    }
    appendEntries(file, [entry]);
    console.log(`logged ${entry.kind} for ${entry.item}`);
    return 0;
  } catch (err) {
    console.error(err.message);
    return 1;
  }
}

// The real path, so it also runs when started through a link to the
// skill's folder.
const startedAs = process.argv[1] && existsSync(process.argv[1]) ? realpathSync(process.argv[1]) : '';
if (startedAs && import.meta.url === pathToFileURL(startedAs).href) {
  process.exitCode = main(process.argv.slice(2));
}
