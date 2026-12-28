import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import { applyRule, whyProblems } from '../apply-rule.mjs';
import { appendEntries, correctionEntry, missEntry, readLog, summarize, validateEntry, logPath } from '../calibration-log.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const example = () => JSON.parse(readFileSync(join(here, '..', '..', 'references', 'example-ratings.json'), 'utf8'));

test('the example ratings file is valid and its levels match the rule', () => {
  const doc = example();
  const { errors, changed } = applyRule(doc);
  assert.deepEqual(errors, []);
  assert.deepEqual(changed, []);
  // a plan's: its items name the text they were rated on, as a contract's do
  for (const [ref, item] of Object.entries(doc.items)) assert.match(String(item.of), /^[\w-]{16}$/, ref);
});

test('applyRule fills levels and reports what changed', () => {
  const doc = example();
  const [ref] = Object.keys(doc.items);
  delete doc.items[ref].level;
  const { errors, changed } = applyRule(doc);
  assert.deepEqual(errors, []);
  assert.equal(changed.length, 1);
  assert.ok(doc.items[ref].level);
});

test('applyRule rejects a told decision rated no, and an own decision rated yes', () => {
  const doc = example();
  const item = Object.values(doc.items)[0];
  item.factors.decided = { value: 'no', origin: 'told', quote: 'x', why: 'x' };
  assert.match(applyRule(doc).errors.join('\n'), /decided is no but origin is told/);
  item.factors.decided = { value: 'yes', origin: 'own', why: 'x' };
  assert.match(applyRule(doc).errors.join('\n'), /decided is yes but origin is own/);
});

test('a told decision needs a quote of what the person said', () => {
  const doc = example();
  const item = Object.values(doc.items)[0];
  for (const quote of [undefined, null, '', '  ', 25]) {
    item.factors.decided = { value: 'yes', origin: 'told', quote, why: 'x' };
    assert.match(applyRule(doc).errors.join('\n'), /decided is told but has no quote/);
  }
  item.factors.decided = { value: 'partly', origin: 'told', why: 'x' };
  assert.match(applyRule(doc).errors.join('\n'), /has no quote/, 'partly decided needs it too');
  item.factors.decided = { value: 'partly', origin: 'told', quote: 'cap it', why: 'x' };
  assert.deepEqual(applyRule(doc).errors, []);
});

// What a quote is refused for, as a ratings file with it is.
const quoteErrors = (quote) => {
  const doc = example();
  Object.values(doc.items)[0].factors.decided = { value: 'partly', origin: 'told', quote, why: 'x' };
  return applyRule(doc).errors.join('\n');
};

test('a quote with a test case in it is refused, over several lines or in lower case too', () => {
  for (const quote of [
    'Given a booked room When it is booked again Then refuse',
    'Given a booked room\nWhen it is booked again\nThen it is refused',
    'Given a booked room\r\n  And a second guest\r\n  When they book it\r\n  Then it is refused',
    'yes, like this:\n- given a booked room\n- when it is booked again\n- then it is refused',
    '**Given** a booked room\n**When** it is booked again',
    'given a booked room\nthen nobody else can book it',
    'given a booked room when it is booked again then refuse',
    'refuse it: given a booked room, when it is booked again, then refuse',
    'GIVEN a booked room WHEN it is booked again THEN refuse',
    'given a booked room.\nwhen it is booked again.\nthen refuse',
  ]) assert.match(quoteErrors(quote), /reads like a test case/, quote);
  assert.ok(whyProblems('given a booked room, when it is booked again, then refuse').length);
});

test('a refusal for case text says what to do about it', () => {
  // an ordinary sentence the check takes for a case
  const said = 'Given we have no other users, when in doubt pick the simple one and then move on';
  for (const quote of [said, 'Scenario: a booked room']) assert.match(quoteErrors(quote), /: cut the quote to the words that carry the decision$/, quote);
  assert.equal(quoteErrors('when in doubt pick the simple one'), '', 'and cutting it is enough');
  const reworded = /: say it in other words, without the case's steps$/;
  assert.match(whyProblems(said).join(), reworded, 'a reason is no quote');
  const miss = missEntry({ scope: 'room-booking', skill: 'solution-planner', item: 'requirements.bookings.no-overlap', level: 'skip', source: 'bug', what: said });
  assert.match(validateEntry(miss).join(), reworded);
});

test('ordinary sentences with given, when or then in them are not taken for a test case', () => {
  for (const text of [
    'when a booking is cancelled, tell the owner',
    'When a booking is cancelled, then tell the owner',
    'When a booking is cancelled,\nthen tell the owner',
    'Given the stakes, a limit is enough',
    'given the stakes, ask when unsure',
    'any given room can be booked when it is free, and then paid for',
    'the reason given when it fails is enough, then try again',
    'given how small it is, skip it. Ask me when it grows and we can fix it then',
  ]) assert.equal(quoteErrors(text), '', text);
});

test('reasons that look like case text are refused', () => {
  assert.deepEqual(whyProblems('No source cited for the retry count'), []);
  assert.deepEqual(whyProblems('When rooms move, the agent guessed'), []);
  assert.ok(whyProblems('Given a booking When it is dragged Then it splits').length);
  assert.ok(whyProblems('two\nlines').length);
  assert.ok(whyProblems('x'.repeat(201)).length);
  assert.deepEqual(whyProblems(''), ['missing']);
});

test('apply-rule --check exits 1 on a stale level', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rater-'));
  const file = join(dir, 'attention.json');
  const doc = example();
  Object.values(doc.items)[0].level = 'maybe';
  Object.values(doc.items)[0].factors.decided = { value: 'yes', origin: 'told', quote: 'show a hint', date: '2026-12-02', why: 'matches the quote' };
  writeFileSync(file, JSON.stringify(doc));
  assert.throws(() => execFileSync(process.execPath, [join(here, '..', 'apply-rule.mjs'), file, '--check'], { stdio: 'pipe' }));
  execFileSync(process.execPath, [join(here, '..', 'apply-rule.mjs'), file], { stdio: 'pipe' });
  execFileSync(process.execPath, [join(here, '..', 'apply-rule.mjs'), file, '--check'], { stdio: 'pipe' });
});

const correction = () => correctionEntry({
  date: '2026-12-05', scope: 'room-booking', skill: 'solution-planner', item: 'requirements.bookings.recurring-clash',
  factor: 'impact', from: 'high', to: 'medium', why: 'recurring bookings are rare at this stakes level',
  level: { from: 'review', to: 'maybe' },
});

test('correction lines match the design example exactly', () => {
  assert.equal(JSON.stringify(correction()),
    '{"date":"2026-12-05","scope":"room-booking","skill":"solution-planner","item":"requirements.bookings.recurring-clash","kind":"correction","factor":"impact","from":"high","to":"medium","why":"recurring bookings are rare at this stakes level","level":{"from":"review","to":"maybe"}}');
  assert.deepEqual(validateEntry(correction()), []);
});

test('agent uncertainty cannot be corrected', () => {
  assert.match(validateEntry({ ...correction(), factor: 'uncertainty' }).join(), /factor must be one of/);
});

test('a miss must be below Review and name its source', () => {
  const miss = missEntry({ date: '2026-12-06', scope: 'room-booking', skill: 'solution-planner', item: 'requirements.bookings.no-overlap', level: 'skip', source: 'acceptance', what: 'acceptance failed on this requirement' });
  assert.deepEqual(validateEntry(miss), []);
  assert.ok(validateEntry({ ...miss, level: 'review' }).length);
  assert.ok(validateEntry({ ...miss, source: 'gut feeling' }).length);
});

test('item must be a reference, not prose', () => {
  assert.ok(validateEntry({ ...correction(), item: 'the booking thing' }).length);
});

test('appendEntries writes nothing if any entry is bad', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rater-'));
  const file = join(dir, 'r', 'calibration.jsonl');
  assert.throws(() => appendEntries(file, [correction(), { ...correction(), to: 'high' }]));
  assert.equal(existsSync(file), false);
  appendEntries(file, [correction(), correction()]);
  const { entries, bad } = readLog(file);
  assert.equal(entries.length, 2);
  assert.deepEqual(bad, []);
  assert.deepEqual(summarize(entries).corrections, { 'impact high -> medium': 2 });
});

test('logPath refuses without a reviewers root and reviewer', () => {
  assert.throws(() => logPath({ reviewersRoot: '', reviewer: '' }));
  assert.equal(logPath({ reviewersRoot: 'root', reviewer: 'clara' }), join('root', 'clara', 'calibration.jsonl'));
});

test('specialistReview cant-decide routes back to the reviewer and is checked', () => {
  const doc = example();
  const item = doc.items['requirements.access.who-sees-bookers'];
  item.specialistReview = { specialist: 'security', outcome: 'cant-decide', why: 'Depends on how long users stay on shared machines', date: '2026-12-06' };
  const { errors } = applyRule(doc);
  assert.deepEqual(errors, []);
  assert.equal(item.route, 'reviewer');
  item.specialistReview.outcome = 'decided';
  assert.match(applyRule(doc).errors.join('\n'), /outcome must be cant-decide/);
  item.specialistReview = { outcome: 'cant-decide', why: 'x' };
  item.specialist = null;
  assert.match(applyRule(doc).errors.join('\n'), /without a specialist/);
});

test('a quote that reads like case text is refused, since specialists read the ratings file', () => {
  const doc = example();
  const item = Object.values(doc.items)[0];
  item.factors.decided = { value: 'yes', origin: 'told', quote: 'Given a booked room When it is booked again Then refuse', why: 'x' };
  assert.match(applyRule(doc).errors.join('\n'), /decided quote reads like a test case/);
  item.factors.decided.quote = 'no double booking';
  assert.deepEqual(applyRule(doc).errors, []);
});

test('calibration log: items of a script or skill contract, whose names hold spaces; still no prose', () => {
  const entry = (item) => correctionEntry({ date: '2026-12-14', scope: 'pkg', skill: 'spec-component', item, factor: 'impact', from: 'low', to: 'high', why: 'Others rely on it', level: { from: 'skip', to: 'maybe' } });
  for (const item of ['arguments-and-options.--format <name>', 'writes.nothing else', 'exit-codes.0', 'promises.asks-first']) assert.deepEqual(validateEntry(entry(item)), []);
  for (const item of ['Given a booking that clashes', 'requirements.bookings.a room is held', 'writes.one\ntwo']) assert.match(validateEntry(entry(item)).join(), /item reference/);
  assert.match(validateEntry({ ...entry('writes.nothing else'), skill: 'solution-planner' }).join(), /item reference/);
});

test('apply-rule --of ties the ratings to the file they were made from; --check says when it reads differently', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rater-'));
  const file = join(dir, 'findings-attention.json');
  const of = join(dir, 'findings.yaml');
  const run = (...args) => execFileSync(process.execPath, [join(here, '..', 'apply-rule.mjs'), file, ...args], { stdio: 'pipe', encoding: 'utf8' });
  const sum = () => execFileSync(process.execPath, [join(here, '..', 'apply-rule.mjs'), '--of', of], { encoding: 'utf8' }).trim();
  const [item] = Object.values(example().items);
  writeFileSync(file, JSON.stringify({ ...example(), items: { 'finding:hold-then-plan': item } }));
  writeFileSync(of, 'findings:\n  - id: hold-then-plan\n');
  const before = sum();
  run('--of', of, '--sum', before);
  assert.match(JSON.parse(readFileSync(file, 'utf8')).of, /^[0-9a-f]{64}$/);
  writeFileSync(of, 'findings:\r\n  - id: hold-then-plan\r\n');
  run('--of', of, '--check');
  writeFileSync(of, 'findings: []\n');
  assert.throws(() => run('--of', of, '--check'), /weren't made from/);
  assert.throws(() => run('--of'), /usage/);
  assert.throws(() => run('--of', of), /usage/, 'without the sum from before');
  // replaced while it was being rated: nothing is written
  const text = readFileSync(file, 'utf8');
  assert.throws(() => run('--of', of, '--sum', before), /changed while it was being rated/);
  assert.equal(readFileSync(file, 'utf8'), text);
});

test('an item keeps the sum of the text it was rated on, and one that is no sum is refused', () => {
  const doc = example();
  const [ref, other] = Object.keys(doc.items);
  delete doc.items[other].of;
  for (const of of ['74M_Yxz6E9EgxG4c', '-4M_Yxz6E9EgxG4c']) {
    doc.items[ref].of = of;
    delete doc.items[ref].level;
    assert.deepEqual(applyRule(doc).errors, []);
    assert.equal(doc.items[ref].of, of);
    assert.equal('of' in doc.items[other], false, 'one with none is left without');
  }
  for (const of of ['', 'short', '74M_Yxz6E9EgxG4c ', '[of 74M_Yxz6E9Eg]', 'a'.repeat(64), 7, null]) {
    doc.items[ref].of = of;
    assert.match(applyRule(doc).errors.join(), /: of must be the sum the caller gave/, String(of));
  }
});

test('rated is a real day, or a UTC time with seconds', () => {
  const errors = (rated) => applyRule({ ...example(), rated }).errors.join();
  for (const rated of ['2026-12-27', '2028-02-29', '2026-12-27T22:47:48Z', new Date().toISOString()]) assert.equal(errors(rated), '', rated);
  for (const rated of ['yesterday', '2026-12-27 22:47', '2026-12-27T22:47:48', '2026-12-27T22:47Z', '2026-13-45', '2026-02-30', '2027-02-29T10:00:00Z', '2026-12-27T25:00:00Z', '27-12-2026', '', null, 20261227]) assert.match(errors(rated), /rated must be/, String(rated));
});

test('a time with another zone stays valid in a file that has one, and no new rating gets one', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'rated-')), 'attention.json');
  const run = (...args) => spawnSync(process.execPath, [join(here, '..', 'apply-rule.mjs'), file, ...args], { encoding: 'utf8' });
  const text = JSON.stringify({ ...example(), rated: '2026-12-27T18:03:18-07:00' });
  writeFileSync(file, text);
  assert.equal(run('--check').status, 0);
  const r = run();
  assert.equal(r.status, 1);
  assert.match(r.stderr, /rated must be .*UTC/);
  assert.equal(readFileSync(file, 'utf8'), text);
  writeFileSync(file, text.replace('18:03:18-07:00', '25:03:18-07:00'));
  assert.equal(run('--check').status, 1);
});

test('apply-rule refuses a finding rated without --of, as in the default review/attention.json, and writes nothing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rater-'));
  const file = join(dir, 'attention.json');
  const run = (...args) => execFileSync(process.execPath, [join(here, '..', 'apply-rule.mjs'), file, ...args], { stdio: 'pipe', encoding: 'utf8' });
  const [item] = Object.values(example().items);
  const text = JSON.stringify({ ...example(), items: { 'finding:hold-then-plan': item } });
  writeFileSync(file, text);
  assert.throws(() => run(), /findings-attention\.json/);
  assert.throws(() => run('--check'), /findings-attention\.json/);
  assert.equal(readFileSync(file, 'utf8'), text);
});

// the log command, with no reviewer set on the machine
const { REVIEWERS_ROOT: _root, REVIEWER: _reviewer, ...ENV } = process.env;
const logCommand = (...args) => spawnSync(process.execPath, [join(here, '..', 'calibration-log.mjs'), ...args], { encoding: 'utf8', env: ENV });

test('the log command: no such command is wrong usage, whether or not there is a reviewer', () => {
  for (const args of [['bogus'], [], ['bogus', '--reviewers-root', 'r', '--reviewer', 'ann'], ['bogus', 'stray']]) {
    const r = logCommand(...args);
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.stderr, /usage/);
  }
  assert.equal(logCommand('miss').status, 1, 'a command that exists, with no reviewer');
});

test('the log command refuses a reviewer with no profile, and makes no folder for them', () => {
  const root = mkdtempSync(join(tmpdir(), 'people-'));
  mkdirSync(join(root, 'ann'));
  const miss = (name) => logCommand('miss', '--reviewers-root', root, '--reviewer', name, '--scope', 's', '--skill', 'k', '--item', 'a.b', '--level', 'skip', '--source', 'bug', '--what', 'a limit nobody gave');
  const correction = (name) => logCommand('correction', '--reviewers-root', root, '--reviewer', name, '--scope', 's', '--skill', 'k', '--item', 'a.b', '--factor', 'impact', '--from', 'high', '--to', 'low', '--why', 'w', '--level-from', 'review', '--level-to', 'skip');
  const summary = (name) => logCommand('summary', '--reviewers-root', root, '--reviewer', name);
  for (const run of [miss, correction, summary]) {
    for (const name of ['anne', 'ann']) {
      const r = run(name);
      assert.equal(r.status, 1);
      assert.match(r.stderr, /profile\.md/);
      assert.equal(r.stdout, '', 'an empty log is never shown for someone who may not exist');
    }
  }
  assert.equal(existsSync(join(root, 'anne')), false);
  assert.equal(existsSync(join(root, 'ann', 'calibration.jsonl')), false);
  writeFileSync(join(root, 'ann', 'profile.md'), '# Ann\n');
  assert.equal(JSON.parse(summary('ann').stdout).total, 0, 'a reviewer with no log yet');
  assert.equal(miss('ann').status, 0);
  assert.equal(correction('ann').status, 0);
  assert.equal(readLog(join(root, 'ann', 'calibration.jsonl')).entries.length, 2);
});
