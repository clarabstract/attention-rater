# Ratings file

What the rater writes, and what the review viewer's adapter reads to draw the level pill and the factor popup.

Findings of a review (spec-reviewer's) have a ratings file of their own, `review/findings-attention.json`, in the same shape, with each item keyed `finding:<id>`. It isn't in `review/attention.json` because the findings come and go with each review run and git leaves them out, while the contract's ratings are committed: one file would either publish ratings of weaknesses nobody has fixed yet, or lose one kind when the other is written.

Everything else is rated in `review/attention.json` in the folder under review (the solution folder, or the package root). JSON, so the script that checks it needs no YAML library.

Each time it's written, the file holds every item the rater has been asked to rate that still exists. When only some were asked about, those are rated afresh and the others are carried over as they were, their `of` included. One is dropped when it's no longer in the plan or contract, nor in the provenance record. An item says in `of` which text it was rated on, so its caller can tell a rating made of other text and not use it. An item that isn't in it counts as not rated.

The planner's notes are rated here too, keyed `notes.<key>`. It replaces item and note levels in the planner's `presentation.yaml`, because the popup needs every factor's value and reason.

## Shape

See [example-ratings.json](example-ratings.json).

| Field | Holds |
| --- | --- |
| `version` | `1` |
| `reviewer` | The reviewer the items were rated for |
| `skill` | The skill whose items these are |
| `scope` | The solution or package name |
| `rated` | When the last rating was made, in UTC: `2026-12-05T17:30:00Z`. A day alone, or a time with another zone, is only in older files. `mark-decided.mjs` doesn't change it |
| `of` | Only for items read from a file that each run replaces: the SHA-256 of that file's text with `\n` line ends, in hex, taken before the items were read and written by `apply-rule.mjs --of <file> --sum <sum>`. Findings' ratings need it: without it, or once the file reads differently, they count for nothing and every finding is unrated |
| `items` | Keyed by item reference, as in the provenance record |

Each item:

| Field | Written by | Holds |
| --- | --- | --- |
| `factors.decided` | rater | `value`: yes / partly / no. `origin`: from the provenance record (`told`, `built-on`, `own`, `from-solution`, `specialist`). `quote` (required, `apply-rule.mjs` refuses a `told` without one) and `date` for `told`, `on` for `built-on`, `requirements` for `from-solution`. `why` |
| `factors.uncertainty` | rater | `value`: high / medium / low. `why`. Shown on the page, never editable |
| `factors.impact` | rater | `value`, `why` |
| `factors.leverage` | rater | `value`, `why`. Shown as "reviewer leverage" in full |
| `specialist` | rater | The profile specialist the item goes to, or `null` |
| `specialistReview` | rater | Only when the specialist looked and couldn't decide: `{ specialist, outcome: "cant-decide", why, date }`, copied from the provenance record. The item's route goes back to `reviewer` |
| `of` | rater, `mark-decided.mjs` | For an item of a plan or a contract, a plan's notes included, such as `"of": "74M_Yxz6E9EgxG4c"`: the sum of what the item said when it was rated, 16 letters, digits, `_` or `-`, as the caller gave it (for a contract, spec-component's `goes-ahead.mjs --before-rating` prints it as `[of <sum>]`). A finding's item has none. An item that was reworded and rated the same is told by it from one that wasn't rated again. Copied, never worked out: with none given it's left out, and nothing shows which text the rating was made of. After a decision it's the sum `mark-decided.mjs` was given, or gone. `apply-rule.mjs` checks its form, not whether it is right. Not the file's own `of`, above |
| `level` | apply-rule | `review`, `maybe` or `skip` |
| `route` | apply-rule | `reviewer` or `specialist:<name>` |
| `step` | apply-rule | Which rule step decided the level, 1 to 4 |

Every `why` is one line, at most 200 characters, with no case content, and neither does any other field: the file is read by specialists who mustn't see cases. `apply-rule.mjs` refuses reasons and quotes that break this in the obvious ways.

This matches the `Attention` shape in the review viewer design: `level`, `route`, and `factors` with `decided`, `uncertainty`, `impact` and `leverage`, each `{ value, why }`, plus `origin` and `quote` on `decided`.

On today's page, `review`, `maybe` and `skip` draw as `high`, `normal` and `low` (`PAGE_LEVEL` in `rule.mjs`).
