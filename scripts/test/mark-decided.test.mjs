import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { textSum } from '../apply-rule.mjs';
import { decidesAlone, markDecided } from '../mark-decided.mjs';

const f = (value, over = {}) => ({ value, why: 'w', ...over });
// one routed to a specialist has nothing left that is the reviewer's
const item = (over = {}) => ({ factors: { decided: f('no', { origin: 'own' }), uncertainty: f('high'), impact: f('high'), leverage: f(over.specialist ? 'low' : 'high') }, specialist: null, level: 'review', route: 'reviewer', step: 2, ...over });
const docOf = (items) => ({ version: 1, reviewer: 'ann', skill: 's', scope: 'p', items });
// "Cases only" lets a test specialist settle test cases, never an item
const CASES_ONLY = '| Area | Specialist | Decides alone |\n| --- | --- | --- |\n| Tests | Specialist agent: test adequacy, then me for its findings on any others | Cases only, for what the security specialist decided |\n| Auth | Specialist agent: security | Yes |\n';
const PROFILE = '| Area | Specialist | Decides alone |\n| --- | --- | --- |\n| Auth | Specialist agent: security | Yes |\n| Tests | Specialist agent: test adequacy, then me | No |\n';
const alone = decidesAlone(PROFILE);
// whatever is set on the machine
const { REVIEWERS_ROOT: _root, REVIEWER: _reviewer, ...ENV } = process.env;

test('what the reviewer decided is Skip, with the other factors and items as they were', () => {
  const doc = docOf({ a: item(), b: item() });
  const next = markDecided(doc, 'a', { origin: 'told', quote: '25 is fine', date: '2026-12-24' });
  assert.deepEqual([next.items.a.level, next.items.a.step], ['skip', 1]);
  assert.deepEqual(next.items.a.factors.decided, { value: 'yes', origin: 'told', quote: '25 is fine', date: '2026-12-24', why: 'The reviewer decided it' });
  assert.deepEqual(next.items.a.factors.impact, doc.items.a.factors.impact);
  assert.deepEqual(next.items.b, doc.items.b);
  assert.equal(doc.items.a.level, 'review', 'the one given is left alone');
});

test('a specialist settles what was routed to it, only when the profile says it decides alone', () => {
  const doc = docOf({ a: item({ specialist: 'security', route: 'specialist:security' }), t: item({ specialist: 'test-adequacy' }), o: item() });
  const next = markDecided(doc, 'a', { origin: 'specialist', specialist: 'security', decision: 'tokens rotate' }, { alone });
  assert.deepEqual([next.items.a.level, next.items.a.route, next.items.a.specialist], ['skip', 'reviewer', null]);
  assert.throws(() => markDecided(doc, 't', { origin: 'specialist', specialist: 'test-adequacy', decision: 'd' }, { alone }), /decides alone/);
  assert.throws(() => markDecided(doc, 'o', { origin: 'specialist', specialist: 'security', decision: 'd' }, { alone }), /wasn't routed/);
});

test('one a specialist decided is marked again after its text or the decision changed', () => {
  const entry = { origin: 'specialist', specialist: 'security', decision: 'tokens rotate', date: '2026-12-24' };
  const once = markDecided(docOf({ a: item({ specialist: 'security' }) }), 'a', entry, { alone, wording: 'AAAAAAAAAAAAAAAA' });
  assert.equal(once.items.a.specialist, null);
  const again = (over = {}, options = {}) => markDecided(once, 'a', { ...entry, ...over }, { alone, wording: 'BBBBBBBBBBBBBBBB', ...options }).items.a;
  assert.deepEqual([again().level, again().of], ['skip', 'BBBBBBBBBBBBBBBB']);
  assert.equal(again({ decision: 'tokens rotate daily', date: '2026-12-25' }).factors.decided.why, 'tokens rotate daily');
  assert.throws(() => again({ date: '2026-12-23' }), /older than/);
  assert.throws(() => again({ date: undefined }), /older than/, 'one with no date can be from any time');
  assert.throws(() => again({ specialist: 'test-adequacy' }), /decides alone/);
  assert.throws(() => again({ origin: 'own' }), /no decision on a/);
  // the rating doesn't say who decided it, so it has to be plain from the profile
  const two = new Set([...alone, 'database']);
  assert.throws(() => again({}, { alone: two }), /more than one/);
  assert.throws(() => again({ specialist: 'database' }, { alone: two }), /more than one/);
  assert.equal(markDecided(docOf({ a: item({ specialist: 'security' }) }), 'a', entry, { alone: two }).items.a.level, 'skip', 'a routed one says who');
});

test('one never routed to the specialist is marked only when nothing of it is the reviewer\u2019s to see', () => {
  const entry = { origin: 'specialist', specialist: 'security', decision: 'd', date: '2026-12-24' };
  const low = f('low');
  const rated = (decided, over = {}) => docOf({ a: item({ factors: { decided, uncertainty: low, impact: f('medium'), leverage: f('medium') }, level: 'skip', step: 4, ...over }) });
  const own = f('partly', { origin: 'own' });
  assert.deepEqual([markDecided(rated(own), 'a', entry, { alone }).items.a.step], [1]);
  const above = (over, level) => markDecided(docOf({ a: item({ factors: { decided: own, uncertainty: low, impact: f('medium'), leverage: f('high'), ...over }, level }) }), 'a', entry, { alone });
  assert.throws(() => above({}, 'maybe'), /wasn't routed.*rated maybe.*have it rated/);
  assert.throws(() => above({ impact: f('high') }, 'review'), /wasn't routed.*rated review.*have it rated/);
  // the level in the file is from before the rater changed the factors, and apply-rule.mjs hasn't run since
  assert.throws(() => above({}, 'skip'), /rated maybe/);
  // the reviewer's own decision is never replaced
  assert.throws(() => markDecided(rated(f('yes', { origin: 'told', quote: 'q' })), 'a', entry, { alone }), /the reviewer decided/);
  assert.throws(() => markDecided(docOf({}), 'a', entry, { alone }), /no rating/);
  // whoever the item is with
  const told = f('partly', { origin: 'told', quote: 'q' });
  assert.throws(() => markDecided(rated(told, { specialist: 'security', route: 'specialist:security' }), 'a', entry, { alone }), /the reviewer decided/);
  const agrees = { origin: 'told', quote: 'q', 'specialist-review': { specialist: 'security', outcome: 'agrees' } };
  assert.equal(markDecided(rated(told, { specialist: 'security', route: 'specialist:security' }), 'a', agrees, { alone }).items.a.route, 'reviewer');
  // nor does one specialist settle what is with another
  assert.throws(() => markDecided(rated(own, { specialist: 'privacy' }), 'a', entry, { alone }), /wasn't routed/);
});

test('an item the reviewer pulled back is never marked on a decision from before that', () => {
  const doc = docOf({ a: item({ specialist: 'security' }) });
  const mark = (entry, ...corrections) => markDecided(doc, 'a', entry, { alone, corrections }).items.a.level;
  const by = (date) => ({ origin: 'specialist', specialist: 'security', decision: 'd', date });
  const told = (date) => ({ origin: 'told', quote: 'q', date });
  const back = (date, to = 'review') => ({ date, level: { from: 'skip', to } });
  assert.throws(() => mark(by('2026-12-24'), back('2026-12-25')), /the reviewer corrected the rating of a.*have it rated/);
  assert.throws(() => mark(by('2026-12-24'), back('2026-12-24')), /corrected/, 'which came first that day is unknown');
  assert.throws(() => mark(by('2026-12-24'), back(null)), /corrected/, 'not logged yet');
  assert.throws(() => mark(by(undefined), back('2026-12-20')), /corrected/);
  assert.equal(mark(by('2026-12-26'), back('2026-12-25')), 'skip');
  assert.equal(mark(by('2026-12-24'), back('2026-12-25', 'skip')), 'skip', 'one that leaves it at Skip pulls nothing back');
  // their own words: usually said while correcting
  assert.equal(mark(told('2026-12-25'), back('2026-12-25')), 'skip');
  assert.throws(() => mark(told('2026-12-25'), back(null)), /not logged yet.*calibrate/);
  assert.equal(mark(told('2026-12-25'), back(null, 'skip')), 'skip');
  // "I didn't decide this" counts, also when the other factors leave it at Skip
  const disowned = (date, to = 'no') => ({ date, factor: 'decided', to, level: { from: 'skip', to: 'skip' } });
  assert.throws(() => mark(told('2026-12-24'), disowned('2026-12-25')), /corrected/);
  assert.throws(() => mark(told('2026-12-24'), disowned(null, 'partly')), /calibrate/);
  assert.equal(mark(told('2026-12-24'), disowned('2026-12-25', 'yes')), 'skip');
  assert.equal(mark(told('2026-12-26'), disowned('2026-12-25')), 'skip');
  assert.throws(() => mark(told('2026-12-24'), back('2026-12-25')), /corrected/);
});

test('the command finds the reviewer\u2019s corrections in their log and in the answers beside the ratings', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mark-'));
  mkdirSync(join(dir, 'people/ann'), { recursive: true });
  writeFileSync(join(dir, 'people/ann/profile.md'), PROFILE);
  const file = join(dir, 'attention.json');
  const text = JSON.stringify(docOf({ a: item({ specialist: 'security' }), 'notes.n': item({ specialist: 'security' }) }));
  const record = join(dir, 'provenance.yaml');
  const entry = (origin) => `  origin: ${origin}\n  specialist: security\n  decision: d\n  quote: q\n  date: 2026-12-24\n`;
  writeFileSync(record, `a:\n${entry('specialist')}notes.n:\n${entry('specialist')}`);
  const script = join(dirname(fileURLToPath(import.meta.url)), '../mark-decided.mjs');
  const run = (ref) => {
    writeFileSync(file, text);
    return execFileSync(process.execPath, [script, file, '--item', ref, '--provenance', record, '--reviewers-root', join(dir, 'people')], { encoding: 'utf8', stdio: 'pipe', env: ENV });
  };
  const log = join(dir, 'people/ann/calibration.jsonl');
  const line = (over) => `${JSON.stringify({ date: '2026-12-25', scope: 'p', skill: 's', item: 'a', kind: 'correction', factor: 'decided', from: 'yes', to: 'no', why: 'w', level: { from: 'skip', to: 'review' }, ...over })}\n`;
  writeFileSync(log, line({ scope: 'other' }) + line({ skill: 'other' }) + line({ item: 'b' }));
  assert.equal(run('a'), 'a: skip\n');
  writeFileSync(log, line({}));
  assert.throws(() => run('a'), /corrected the rating of a/);
  assert.equal(readFileSync(file, 'utf8'), text);
  writeFileSync(record, `a:\n${entry('told')}notes.n:\n${entry('specialist')}`);
  assert.throws(() => run('a'), /corrected the rating of a/);
  writeFileSync(log, '');
  writeFileSync(record, `a:\n${entry('specialist')}notes.n:\n${entry('specialist')}`);
  const answers = (list) => writeFileSync(join(dir, 'answers.yaml'), `answers:\n${list}`);
  for (const key of ['on', 'note']) {
    answers(`  - ${key}: a\n    factors:\n      decided: no\n`);
    assert.throws(() => run('a'), /corrected the rating of a/, key);
  }
  assert.equal(run('notes.n'), 'notes.n: skip\n');
  answers('  - note: n\n    factors:\n      decided: no\n');
  assert.throws(() => run('notes.n'), /corrected the rating of notes\.n/);
  answers('  - on: a\n    factors:\n      decided: yes\n  - on: a\n    comment: fine\n');
  assert.equal(run('a'), 'a: skip\n');
});

test('what the specialist handed back only the reviewer settles', () => {
  const back = { specialist: 'security', outcome: 'cant-decide', why: 'w' };
  const doc = docOf({ a: item({ specialist: 'security', specialistReview: back }) });
  assert.throws(() => markDecided(doc, 'a', { origin: 'specialist', specialist: 'security', decision: 'd', date: '2026-12-24' }, { alone }), /handed a back/);
  assert.equal(markDecided(doc, 'a', { origin: 'told', quote: 'q' }).items.a.level, 'skip');
});

test('a specialist never settles the part of a routed item that is the reviewer\u2019s', () => {
  const entry = { origin: 'specialist', specialist: 'security', decision: 'd' };
  const { factors } = item();
  const mixed = docOf({ a: item({ specialist: 'security', factors }) });
  assert.throws(() => markDecided(mixed, 'a', entry, { alone }), /part of a is the reviewer's.*cant-decide/);
  // once both decided their part, nothing is open
  const both = { origin: 'told', quote: 'q', 'specialist-review': { specialist: 'security', outcome: 'decided', decision: 'd' } };
  assert.deepEqual([markDecided(mixed, 'a', both).items.a.level, markDecided(mixed, 'a', both).items.a.route], ['skip', 'reviewer']);
});

test('a line of the log that can\u2019t be read stops only the items it may be about', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mark-'));
  mkdirSync(join(dir, 'people/ann'), { recursive: true });
  writeFileSync(join(dir, 'people/ann/profile.md'), PROFILE);
  const file = join(dir, 'attention.json');
  const record = join(dir, 'provenance.yaml');
  writeFileSync(record, 'a:\n  origin: told\n  quote: q\n  date: 2026-12-24\n');
  const script = join(dirname(fileURLToPath(import.meta.url)), '../mark-decided.mjs');
  const run = (line) => {
    writeFileSync(file, JSON.stringify(docOf({ a: item() })));
    writeFileSync(join(dir, 'people/ann/calibration.jsonl'), `${line}\n`);
    return execFileSync(process.execPath, [script, file, '--item', 'a', '--provenance', record, '--reviewers-root', join(dir, 'people')], { encoding: 'utf8', stdio: 'pipe', env: ENV });
  };
  const long = (over = {}) => JSON.stringify({ date: '2026-12-25', scope: 'p', skill: 's', item: 'a', kind: 'correction', factor: 'decided', from: 'yes', to: 'no', why: 'w'.repeat(201), level: { from: 'skip', to: 'review' }, ...over });
  // it breaks a rule made since, but says all that matters here
  assert.throws(() => run(long()), /corrected the rating of a/);
  for (const over of [{ date: '2026-12-23' }, { item: 'b' }, { scope: 'other' }, { skill: 'other' }, { kind: 'miss' }]) assert.equal(run(long(over)), 'a: skip\n', JSON.stringify(over));
  assert.equal(run(long({ factor: 'impact', to: 'low', level: { from: 'maybe', to: 'skip' } })), 'a: skip\n');
  // what is missing may be the thing that matters
  for (const over of [{ date: 'yesterday' }, { item: undefined }, { level: undefined, factor: undefined }]) assert.throws(() => run(long(over)), /line 1 of .*calibration\.jsonl/, JSON.stringify(over));
  // cut off, or damaged
  assert.throws(() => run('{"date":"2026-12-25","scope":"p","sk'), /line 1/);
  assert.throws(() => run(long().slice(0, -5)), /line 1/);
  assert.equal(run(long({ item: 'b' }).slice(0, -5)), 'a: skip\n');
  assert.equal(run('null'.replace('null', long({ item: 'b', date: 'x' }))), 'a: skip\n');
  assert.throws(() => run('null'), /line 1/);
});

test('the reviewer deciding it leaves one a specialist has not seen with it, and settles one it handed back', () => {
  const back = { specialist: 'security', outcome: 'cant-decide', why: 'w' };
  const doc = docOf({ waits: item({ specialist: 'security' }), back: item({ specialist: 'security', specialistReview: back }) });
  assert.equal(markDecided(doc, 'waits', { origin: 'told', quote: 'q' }).items.waits.route, 'specialist:security');
  const settled = markDecided(doc, 'back', { origin: 'told', quote: 'q' }).items.back;
  assert.deepEqual([settled.route, settled.specialistReview], ['reviewer', undefined]);
  // approved after the specialist decided: it's done with the item
  const approved = markDecided(doc, 'waits', { origin: 'told', quote: 'ok', 'specialist-review': { specialist: 'security', outcome: 'decided', decision: 'd' } });
  assert.equal(approved.items.waits.route, 'reviewer');
});

test('a specialist that agreed with the reviewer is done with the item, and no other one is', () => {
  const doc = docOf({ a: item({ specialist: 'security', route: 'specialist:security' }) });
  const mark = (review) => markDecided(doc, 'a', { origin: 'told', quote: 'q', 'specialist-review': review }).items.a;
  const agreed = mark({ specialist: 'Specialist agent: security', outcome: 'agrees', why: 'w' });
  assert.deepEqual([agreed.level, agreed.specialist, agreed.route], ['skip', null, 'reviewer']);
  for (const review of [{ specialist: 'privacy', outcome: 'agrees' }, { specialist: 'security', outcome: 'needs-approval' }, { specialist: 'security', outcome: 'cant-decide' }]) {
    assert.equal(mark(review).route, 'specialist:security', JSON.stringify(review));
  }
});

test('a decision on a finding counts only for the wording it was made on', () => {
  const doc = docOf({ 'finding:x': item({ specialist: 'security', route: 'specialist:security' }) });
  const told = { origin: 'told', quote: 'fix it', of: 'NOW' };
  const mark = (entry, wording = 'NOW') => markDecided(doc, 'finding:x', entry, { alone, wording }).items['finding:x'];
  assert.equal(mark(told).level, 'skip');
  assert.throws(() => mark({ ...told, of: 'BEFORE' }), /another wording/);
  assert.throws(() => mark({ ...told, of: undefined }), /doesn't say which wording/);
  assert.throws(() => mark(told, null), /--wording/);
  const specialist = { origin: 'specialist', specialist: 'security', decision: 'upheld' };
  assert.equal(mark({ ...specialist, of: 'NOW' }).route, 'reviewer');
  assert.throws(() => mark({ ...specialist, of: 'BEFORE' }), /another wording/);
  // the block is about the wording its own `of` names
  const agrees = (of) => ({ ...told, 'specialist-review': { specialist: 'security', outcome: 'agrees', of } });
  assert.equal(mark(agrees('NOW')).route, 'reviewer');
  assert.equal(mark(agrees('BEFORE')).route, 'specialist:security');
});

test('only what the record says was decided, and nothing added to it', () => {
  const doc = docOf({ a: item() });
  for (const entry of [undefined, { origin: 'own' }, { origin: 'built-on', on: 'b', added: 'x' }]) assert.throws(() => markDecided(doc, 'a', entry), /no decision on a/);
  assert.throws(() => markDecided(doc, 'a', { origin: 'told', quote: 'cap it', added: 'at 50' }), /adds something/);
  assert.throws(() => markDecided(doc, 'a', { origin: 'told' }), /no quote/);
});

test('an unrated item, and a quote that reads like a case, are refused', () => {
  assert.throws(() => markDecided(docOf({}), 'a', { origin: 'told', quote: 'q' }), /no rating/);
  assert.throws(() => markDecided(docOf({ a: item() }), 'a', { origin: 'told', quote: 'Given a room When booked Then refuse' }), /test case.*: cut the quote to the words that carry the decision/);
});

test('the command: findings need the file they were rated from, as it was then', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mark-'));
  const file = join(dir, 'findings-attention.json');
  const of = join(dir, 'findings.yaml');
  mkdirSync(join(dir, 'people/ann'), { recursive: true });
  writeFileSync(join(dir, 'people/ann/profile.md'), PROFILE);
  writeFileSync(of, 'findings: []\n');
  writeFileSync(file, JSON.stringify({ ...docOf({ 'finding:x': item({ specialist: 'security' }) }), of: textSum('findings: []\n') }));
  const script = join(dirname(fileURLToPath(import.meta.url)), '../mark-decided.mjs');
  const run = (...args) => execFileSync(process.execPath, [script, file, '--item', 'finding:x', ...args], { encoding: 'utf8', stdio: 'pipe', env: ENV });
  const record = join(dir, 'provenance.yaml');
  writeFileSync(record, 'finding:x:\n  origin: specialist\n  specialist: security\n  decision: upheld\n  date: 2026-12-24\n  of: NOW\n');
  const security = ['--provenance', record, '--wording', 'NOW', '--reviewers-root', join(dir, 'people')];
  const before = readFileSync(file, 'utf8');
  assert.throws(() => run(...security), /--of/);
  assert.throws(() => run('--of', of), /usage/);
  assert.throws(() => run('--of', of, '--wording', 'NOW', '--provenance', record), /--reviewers-root/);
  assert.throws(() => run('--of', of, '--provenance', record, '--reviewers-root', join(dir, 'people')), /--wording/);
  assert.throws(() => run('--of', of, ...security, '--wording', 'OTHER'), /another wording/);
  writeFileSync(of, 'findings: [changed]\n');
  assert.throws(() => run('--of', of, ...security), /rated again/);
  assert.equal(readFileSync(file, 'utf8'), before);
  writeFileSync(of, 'findings: []\n');
  assert.equal(run('--of', of, ...security), 'finding:x: skip\n');
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).of, textSum('findings: []\n'));
});

test('a decided item has the sum of its wording now, or none: not the one it was rated on', () => {
  const told = { origin: 'told', quote: 'q' };
  const doc = docOf({ a: item({ of: 'AAAAAAAAAAAAAAAA' }), b: item({ of: 'BBBBBBBBBBBBBBBB' }) });
  const next = markDecided(doc, 'a', told, { wording: '-CCCCCCCCCCCCCCC' });
  assert.equal(next.items.a.of, '-CCCCCCCCCCCCCCC');
  assert.equal(next.items.b.of, 'BBBBBBBBBBBBBBBB');
  assert.equal('of' in markDecided(doc, 'a', told).items.a, false);
  assert.throws(() => markDecided(doc, 'a', told, { wording: 'nonsense' }), /of must be the sum/);
  // a plan's items and notes are no different
  for (const ref of ['requirements.bookings.no-overlap', 'notes.how-long']) {
    const plan = docOf({ [ref]: item({ of: 'AAAAAAAAAAAAAAAA' }) });
    assert.equal(markDecided(plan, ref, told, { wording: 'CCCCCCCCCCCCCCCC' }).items[ref].of, 'CCCCCCCCCCCCCCCC');
    assert.equal('of' in markDecided(plan, ref, told).items[ref], false);
  }
  // a finding's sum is in its record, and the file's own of ties the ratings to the findings
  const finding = markDecided(docOf({ 'finding:x': item() }), 'finding:x', { ...told, of: 'DDDDDDDDDDDDDDDD' }, { wording: 'DDDDDDDDDDDDDDDD' });
  assert.equal('of' in finding.items['finding:x'], false);
});

test('"Cases only" never lets a test specialist settle an item', () => {
  const only = decidesAlone(CASES_ONLY);
  assert.deepEqual([...only], ['security']);
  const doc = docOf({ t: item({ specialist: 'test-adequacy' }) });
  assert.throws(() => markDecided(doc, 't', { origin: 'specialist', specialist: 'test-adequacy', decision: 'd' }, { alone: only }), /decides alone/);
  // the block that says cases were checked is no decision either
  assert.throws(() => markDecided(doc, 't', { origin: 'own', 'cases-checked': { by: 'test-adequacy', outcome: 'adequate', of: 'x' } }, { alone: only }), /no decision on t/);
  // and beside a real decision it changes nothing: the decision stays the deciding specialist's
  const mark = (extra) => markDecided(docOf({ t: item({ specialist: 'security' }) }), 't', { origin: 'specialist', specialist: 'security', decision: 'd', date: '2026-12-24', ...extra }, { alone: only });
  const withBlock = mark({ 'cases-checked': { by: 'test-adequacy', outcome: 'adequate', of: 'x' } });
  assert.deepEqual(withBlock, mark({}));
  assert.doesNotMatch(JSON.stringify(withBlock), /test-adequacy/);
});

test('the command takes the reviewers root from REVIEWERS_ROOT, and the flag over it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mark-'));
  mkdirSync(join(dir, 'people/ann'), { recursive: true });
  writeFileSync(join(dir, 'people/ann/profile.md'), PROFILE);
  const file = join(dir, 'attention.json');
  const text = JSON.stringify(docOf({ a: item({ specialist: 'security' }) }));
  const record = join(dir, 'provenance.yaml');
  writeFileSync(record, 'a:\n  origin: specialist\n  specialist: security\n  decision: tokens rotate\n');
  const script = join(dirname(fileURLToPath(import.meta.url)), '../mark-decided.mjs');
  const run = (root, ...args) => {
    writeFileSync(file, text);
    return execFileSync(process.execPath, [script, file, '--item', 'a', '--provenance', record, ...args], { encoding: 'utf8', stdio: 'pipe', env: { ...ENV, ...(root === null ? {} : { REVIEWERS_ROOT: root }) } });
  };
  const people = join(dir, 'people');
  assert.equal(run(people), 'a: skip\n');
  assert.equal(run(join(dir, 'nowhere'), '--reviewers-root', people), 'a: skip\n');
  assert.throws(() => run(null), /REVIEWERS_ROOT/);
  assert.throws(() => run(''), /REVIEWERS_ROOT/);
  // for the reviewer's own decision too: their log may say they went back on it
  writeFileSync(record, 'a:\n  origin: told\n  quote: q\n  date: 2026-12-01\n');
  assert.throws(() => run(null), /REVIEWERS_ROOT/);
  assert.equal(readFileSync(file, 'utf8'), text);
  assert.match(run(people), /^a: skip/);
});

test('--wording takes a sum that starts with a hyphen, with a space or an equals sign', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mark-'));
  mkdirSync(join(dir, 'people/ann'), { recursive: true });
  writeFileSync(join(dir, 'people/ann/profile.md'), PROFILE);
  const env = { ...ENV, REVIEWERS_ROOT: join(dir, 'people') };
  const file = join(dir, 'findings-attention.json');
  const of = join(dir, 'findings.yaml');
  const record = join(dir, 'provenance.yaml');
  const script = join(dirname(fileURLToPath(import.meta.url)), '../mark-decided.mjs');
  writeFileSync(of, 'findings: []\n');
  const run = (...args) => {
    writeFileSync(file, JSON.stringify({ ...docOf({ 'finding:x': item() }), of: textSum('findings: []\n') }));
    return execFileSync(process.execPath, [script, file, ...args], { encoding: 'utf8', stdio: 'pipe', env });
  };
  const rest = ['--item', 'finding:x', '--provenance', record, '--of', of];
  for (const sum of ['-JX8knsL8cvgz1LW', '--X8knsL8cvgz1LW', '-of']) {
    writeFileSync(record, `finding:x:\n  origin: told\n  quote: fix it\n  of: "${sum}"\n`);
    assert.equal(run(...rest, '--wording', sum), 'finding:x: skip\n');
    assert.equal(run('--wording', sum, ...rest), 'finding:x: skip\n');
    assert.equal(run(...rest, `--wording=${sum}`), 'finding:x: skip\n');
  }
  // an empty one, as an unset variable gives, is a mistake and not "none given"
  writeFileSync(record, 'finding:x:\n  origin: told\n  quote: fix it\n  of: S\na:\n  origin: told\n  quote: ok\n');
  for (const empty of [['--wording', ''], ['--wording=']]) {
    assert.throws(() => run(...rest, ...empty), /--wording is empty/);
    const plain = JSON.stringify(docOf({ a: item({ of: 'AAAAAAAAAAAAAAAA' }) }));
    writeFileSync(file, plain);
    assert.throws(() => execFileSync(process.execPath, [script, file, '--item', 'a', '--provenance', record, ...empty], { encoding: 'utf8', stdio: 'pipe', env }), /--wording is empty/);
    assert.equal(readFileSync(file, 'utf8'), plain);
  }
  // a forgotten sum doesn't swallow the option after it
  assert.throws(() => run('--wording', ...rest), /usage/);
  assert.throws(() => run(...rest, '--wording'), /usage/);
});

test('a specialist is named up to the first comma, in any case, with hyphens, underscores or spaces', () => {
  const profile = '| Specialist | Decides alone |\n| --- | --- |\n| Specialist agent: Data_Privacy, then me | Yes |\n';
  const named = decidesAlone(profile);
  for (const specialist of ['data-privacy', 'data privacy', 'DATA_PRIVACY']) {
    const doc = docOf({ a: item({ specialist: 'data-privacy' }) });
    assert.equal(markDecided(doc, 'a', { origin: 'specialist', specialist, decision: 'd' }, { alone: named }).items.a.specialist, null);
  }
});
