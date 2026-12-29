import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rate } from '../rule.mjs';

// The 15 made-up room-booking items the reviewer rated on 2026-12-03 when the
// rule was derived (items 1-9 and A-F). Factor values are as shown on the
// cards she answered; "expected" is her answer. The rule was written to fit
// these, so they guard against regressions, not prove the rule right.
const EXAMPLES = [
  { id: '1 calendar drag across midnight', decided: 'no', uncertainty: 'high', impact: 'high', leverage: 'high', expected: 'review' },
  { id: '2 button label', decided: 'no', uncertainty: 'low', impact: 'low', leverage: 'high', expected: 'skip' },
  { id: '3 empty state hint', decided: 'yes', uncertainty: 'low', impact: 'low', leverage: 'high', expected: 'skip' },
  { id: '4 booking storage', decided: 'partly', uncertainty: 'low', impact: 'high', leverage: 'medium', expected: 'skip' },
  { id: '5 email retries', decided: 'no', uncertainty: 'high', impact: 'medium', leverage: 'low', expected: 'review' },
  { id: '6 who sees bookers', decided: 'partly', uncertainty: 'medium', impact: 'high', leverage: 'high', specialist: 'security', expected: 'review' },
  { id: '7 no double booking, as decided', decided: 'yes', uncertainty: 'low', impact: 'high', leverage: 'high', expected: 'skip' },
  { id: '8 no double booking, extended', decided: 'partly', uncertainty: 'medium', impact: 'high', leverage: 'high', expected: 'review' },
  { id: '9 test approach', decided: 'partly', uncertainty: 'low', impact: 'medium', leverage: 'high', expected: 'maybe' },
  { id: 'A email date format', decided: 'no', uncertainty: 'high', impact: 'low', leverage: 'low', expected: 'review' },
  { id: 'B session expiry', decided: 'no', uncertainty: 'high', impact: 'high', leverage: 'high', specialist: 'security', expected: 'review' },
  { id: 'C room picker', decided: 'no', uncertainty: 'medium', impact: 'low', leverage: 'high', expected: 'review' },
  { id: 'D page structure', decided: 'no', uncertainty: 'low', impact: 'high', leverage: 'high', expected: 'review' },
  { id: 'E booking export', decided: 'no', uncertainty: 'medium', impact: 'medium', leverage: 'low', expected: 'maybe' },
  { id: 'F rooms moving buildings', decided: 'partly', uncertainty: 'high', impact: 'high', leverage: 'high', expected: 'review' },
];

for (const { id, expected, specialist = null, ...factors } of EXAMPLES) {
  test(`example ${id}: ${expected}`, () => {
    assert.equal(rate(factors, { specialist }).level, expected);
  });
}

test('already decided wins over everything else', () => {
  const r = rate({ decided: 'yes', uncertainty: 'high', impact: 'high', leverage: 'high' });
  assert.deepEqual(r, { level: 'skip', route: 'reviewer', step: 1 });
});

test('partly and no are both rated as new', () => {
  const f = { uncertainty: 'low', impact: 'medium', leverage: 'high' };
  assert.equal(rate({ ...f, decided: 'partly' }).level, rate({ ...f, decided: 'no' }).level);
});

test('high uncertainty goes to a fitting specialist first, still Review for the reviewer', () => {
  assert.deepEqual(rate({ decided: 'no', uncertainty: 'high', impact: 'low', leverage: 'low' }, { specialist: 'security' }),
    { level: 'review', route: 'specialist:security', step: 2 });
});

test('with no specialist, high uncertainty is Review for the reviewer even outside their specialties', () => {
  assert.deepEqual(rate({ decided: 'no', uncertainty: 'high', impact: 'low', leverage: 'low' }),
    { level: 'review', route: 'reviewer', step: 2 });
});

test('a specialist decision recorded as decided skips the item', () => {
  // After the specialist decides, the rater records it as decided and drops the specialist.
  assert.equal(rate({ decided: 'yes', uncertainty: 'high', impact: 'high', leverage: 'low' }).level, 'skip');
});

test('a specialist that decides alone takes an item off the reviewer when nothing in it is theirs', () => {
  // Routed first; then its decision covers the whole item (SKILL.md, "Specialist review").
  const factors = { uncertainty: 'medium', impact: 'high', leverage: 'low' };
  assert.equal(rate({ ...factors, decided: 'no' }, { specialist: 'security' }).route, 'specialist:security');
  assert.deepEqual(rate({ ...factors, decided: 'yes' }), { level: 'skip', route: 'reviewer', step: 1 });
});

test('a specialist that conflicts with the reviewer\'s own decision brings the item back', () => {
  // The rater judges it partly decided, with high uncertainty.
  assert.deepEqual(rate({ decided: 'partly', uncertainty: 'high', impact: 'high', leverage: 'low' }, { specialist: 'security', specialistCantDecide: true }),
    { level: 'review', route: 'reviewer', step: 2 });
});

test('low uncertainty, high impact, medium reviewer leverage is Skip', () => {
  assert.equal(rate({ decided: 'no', uncertainty: 'low', impact: 'high', leverage: 'medium' }).level, 'skip');
});

test('accepts the ratings-file shape', () => {
  const r = rate({
    decided: { value: 'no', why: 'x', origin: 'own' },
    uncertainty: { value: 'medium', why: 'x' },
    impact: { value: 'low', why: 'x' },
    leverage: { value: 'high', why: 'x' },
  });
  assert.equal(r.level, 'review');
});

test('every combination gives a level', () => {
  for (const decided of ['yes', 'partly', 'no'])
    for (const uncertainty of ['high', 'medium', 'low'])
      for (const impact of ['high', 'medium', 'low'])
        for (const leverage of ['high', 'medium', 'low'])
          assert.ok(['review', 'maybe', 'skip'].includes(rate({ decided, uncertainty, impact, leverage }).level));
});

test('rejects unknown values', () => {
  assert.throws(() => rate({ decided: 'maybe', uncertainty: 'low', impact: 'low', leverage: 'low' }), RangeError);
  assert.throws(() => rate({ decided: 'no', uncertainty: 'HIGH', impact: 'low', leverage: 'low' }), RangeError);
  assert.throws(() => rate({ decided: 'no', uncertainty: 'low', impact: 'low' }), RangeError);
  assert.throws(() => rate({ decided: 'no', uncertainty: 'low', impact: 'low', leverage: 'low' }, { specialist: '' }), TypeError);
});

test('a specialist that can\'t decide hands the item back to the reviewer, still Review', () => {
  assert.deepEqual(rate({ decided: 'no', uncertainty: 'high', impact: 'high', leverage: 'low' }, { specialist: 'security', specialistCantDecide: true }),
    { level: 'review', route: 'reviewer', step: 2 });
  assert.throws(() => rate({ decided: 'no', uncertainty: 'high', impact: 'high', leverage: 'low' }, { specialistCantDecide: true }), TypeError);
});

test('the reviewer\u2019s half of a mixed item is rated as usual once the specialist decided its own', () => {
  const half = (uncertainty, impact) => rate({ decided: 'partly', uncertainty, impact, leverage: 'high' }, { specialist: 'security', specialistCantDecide: true });
  assert.deepEqual(half('low', 'low'), { level: 'skip', route: 'reviewer', step: 4 });
  assert.deepEqual(half('low', 'medium'), { level: 'maybe', route: 'reviewer', step: 4 });
  assert.deepEqual(half('medium', 'low'), { level: 'review', route: 'reviewer', step: 3 });
});
