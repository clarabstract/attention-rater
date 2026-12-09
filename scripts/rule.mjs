// The attention rule: four factor values in, one level out.
//
// Pure and dependency-free, so the review viewer can run it in the server or
// the browser when a reviewer corrects a factor, and every caller re-rates the
// same way. The rule itself is described in docs/design.md ("The rule").

export const LEVELS = ['review', 'maybe', 'skip'];
export const DECIDED_VALUES = ['yes', 'partly', 'no'];
export const SCALE_VALUES = ['high', 'medium', 'low'];
export const FACTORS = ['decided', 'uncertainty', 'impact', 'leverage'];

// Accepts either bare values ({ impact: 'high' }) or the ratings-file shape
// ({ impact: { value: 'high', why: '...' } }).
function valueOf(factor) {
  return factor !== null && typeof factor === 'object' ? factor.value : factor;
}

function check(name, value, allowed) {
  if (!allowed.includes(value)) {
    throw new RangeError(`${name} must be one of ${allowed.join(' / ')}, got ${JSON.stringify(value)}`);
  }
}

/**
 * Rate one item.
 *
 * @param {object} factors  decided (yes/partly/no), uncertainty, impact, leverage (high/medium/low).
 *                          Each may be a bare value or { value, why, ... }.
 * @param {object} [options]
 * @param {string|null} [options.specialist]  the profile specialist whose area covers this item (or its
 *                          mechanism half), as judged by the rater; null when none fits.
 * @param {boolean} [options.specialistCantDecide]  the specialist looked and recorded that it can't decide;
 *                          the item comes back to the reviewer.
 * @returns {{ level: 'review'|'maybe'|'skip', route: string, step: 1|2|3|4 }}
 *   route is 'reviewer' or 'specialist:<name>'. step is the rule step that decided the level.
 */
export function rate(factors, { specialist = null, specialistCantDecide = false } = {}) {
  if (factors === null || typeof factors !== 'object') throw new TypeError('factors must be an object');
  const decided = valueOf(factors.decided);
  const uncertainty = valueOf(factors.uncertainty);
  const impact = valueOf(factors.impact);
  const leverage = valueOf(factors.leverage);
  check('decided', decided, DECIDED_VALUES);
  check('uncertainty', uncertainty, SCALE_VALUES);
  check('impact', impact, SCALE_VALUES);
  check('leverage', leverage, SCALE_VALUES);
  if (specialist !== null && (typeof specialist !== 'string' || specialist === '')) {
    throw new TypeError('specialist must be a non-empty string or null');
  }

  // A profile specialist sees items in its area whatever the reviewer's level.
  // Once it has decided, the rater records that as a decision and the item no
  // longer names a specialist.
  // A specialist that couldn't decide hands the item back to the reviewer.
  if (specialistCantDecide && !specialist) throw new TypeError('specialistCantDecide needs a specialist');
  const route = specialist && !specialistCantDecide ? `specialist:${specialist}` : 'reviewer';

  // 1. Goes no further than a decision the person made.
  if (decided === 'yes') return { level: 'skip', route, step: 1 };

  // 2. The agent doesn't know what to do: someone has to decide. If a
  //    specialist fits, it goes there first (route); the reviewer is where it
  //    ends up if the specialist can't decide, and keeps the policy and
  //    usability half unless the profile says the specialist decides alone.
  if (uncertainty === 'high') return { level: 'review', route, step: 2 };

  // 3. Medium uncertainty.
  if (uncertainty === 'medium') {
    return { level: leverage === 'high' ? 'review' : 'maybe', route, step: 3 };
  }

  // 4. Low uncertainty.
  if (leverage === 'high' && impact === 'high') return { level: 'review', route, step: 4 };
  if (leverage === 'high' && impact === 'medium') return { level: 'maybe', route, step: 4 };
  return { level: 'skip', route, step: 4 };
}

// Today's review page draws levels with the old names.
export const PAGE_LEVEL = { review: 'high', maybe: 'normal', skip: 'low' };
