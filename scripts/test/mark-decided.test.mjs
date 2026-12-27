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
const item = (over = {}) => ({ factors: { decided: f('no', { origin: 'own' }), uncertainty: f('high'), impact: f('high'), leverage: f('high') }, specialist: null, level: 'review', route: 'reviewer', step: 2, ...over });
const docOf = (items) => ({ version: 1, reviewer: 'ann', skill: 's', scope: 'p', items });
// "Cases only" lets a test specialist settle test cases, never an item
const CASES_ONLY = '| Area | Specialist | Decides alone |\n| --- | --- | --- |\n| Tests | Specialist agent: test adequacy, then me for its findings on any others | Cases only, for what the security specialist decided |\n| Auth | Specialist agent: security | Yes |\n';
const PROFILE = '| Area | Specialist | Decides alone |\n| --- | --- | --- |\n| Auth | Specialist agent: security | Yes |\n| Tests | Specialist agent: test adequacy, then me | No |\n';
const alone = decidesAlone(PROFILE);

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

test('only what the record says was decided, and nothing added to it', () => {
  const doc = docOf({ a: item() });
  for (const entry of [undefined, { origin: 'own' }, { origin: 'built-on', on: 'b', added: 'x' }]) assert.throws(() => markDecided(doc, 'a', entry), /no decision on a/);
  assert.throws(() => markDecided(doc, 'a', { origin: 'told', quote: 'cap it', added: 'at 50' }), /adds something/);
  assert.throws(() => markDecided(doc, 'a', { origin: 'told' }), /no quote/);
});

test('an unrated item, and a quote that reads like a case, are refused', () => {
  assert.throws(() => markDecided(docOf({}), 'a', { origin: 'told', quote: 'q' }), /no rating/);
  assert.throws(() => markDecided(docOf({ a: item() }), 'a', { origin: 'told', quote: 'Given a room When booked Then refuse' }), /test case/);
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
  const run = (...args) => execFileSync(process.execPath, [script, file, '--item', 'finding:x', ...args], { encoding: 'utf8', stdio: 'pipe' });
  const record = join(dir, 'provenance.yaml');
  writeFileSync(record, 'finding:x:\n  origin: specialist\n  specialist: security\n  decision: upheld\n  date: 2026-12-24\n');
  const security = ['--provenance', record, '--reviewers-root', join(dir, 'people')];
  const before = readFileSync(file, 'utf8');
  assert.throws(() => run(...security), /--of/);
  assert.throws(() => run('--of', of), /usage/);
  assert.throws(() => run('--of', of, '--provenance', record), /--reviewers-root/);
  writeFileSync(of, 'findings: [changed]\n');
  assert.throws(() => run('--of', of, ...security), /rated again/);
  assert.equal(readFileSync(file, 'utf8'), before);
  writeFileSync(of, 'findings: []\n');
  assert.equal(run('--of', of, ...security), 'finding:x: skip\n');
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).of, textSum('findings: []\n'));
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
