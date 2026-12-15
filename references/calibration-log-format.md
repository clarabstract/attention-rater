# Calibration log

`<reviewers-root>/<reviewer>/calibration.jsonl`. One JSON object per line, append-only, read on every rater run. **Item references only, never case text.**

The log and the reviewer's `profile.md` are records: nothing can rebuild them, and every rating depends on them. No skill commits them, because the reviewers root belongs to the reviewer and sits outside any plan or package. Keep it somewhere with history or a backup, such as a git repository of its own.

Write it with [../scripts/calibration-log.mjs](../scripts/calibration-log.mjs), from the command line or as a library. It validates every line and fixes the key order, so lines read the same whoever writes them. The review viewer's `calibrate` command should import it rather than write lines itself.

Silence means the rater was right. There are no "worth it" or "waste" entries and no overrides. The cost: a Review item the reviewer skipped without correcting anything leaves no trace.

## Correction

The reviewer changed a factor on the review page. Logged when the calling skill applies the reviewer's answers: one line per factor, for the net change only (clicking back and forth logs nothing).

```json
{"date":"2026-12-05","scope":"room-booking","skill":"solution-planner","item":"requirements.bookings.recurring-clash","kind":"correction","factor":"impact","from":"high","to":"medium","why":"recurring bookings are rare at this stakes level","level":{"from":"review","to":"maybe"}}
```

| Field | Holds |
| --- | --- |
| `date` | YYYY-MM-DD |
| `scope` | The solution or package name |
| `skill` | The skill whose item it is |
| `item` | The item reference, as in the ratings file. One from a script's or a skill's contract can hold spaces and brackets, such as `arguments-and-options.--format <name>` |
| `kind` | `correction` |
| `factor` | `decided`, `impact` or `leverage`. Agent uncertainty can't be corrected: it describes the agent's position |
| `from`, `to` | The values: yes / partly / no for `decided`, high / medium / low otherwise |
| `why` | The rater's one-line reason for the original value, so later runs can spot patterns |
| `level` | `{ "from", "to" }`: review / maybe / skip before and after |

## Miss

An acceptance failure, finding or bug traced to an item rated below Review. Written by whichever thread traces it.

**Proposed:** the design names this entry but doesn't give its fields. This shape is the default and easy to change:

```json
{"date":"2026-12-06","scope":"room-booking","skill":"solution-planner","item":"requirements.bookings.no-overlap","kind":"miss","level":"skip","source":"acceptance","what":"acceptance failed on this requirement"}
```

| Field | Holds |
| --- | --- |
| `date`, `scope`, `skill`, `item` | As for a correction |
| `kind` | `miss` |
| `level` | The level the item had: `maybe` or `skip` |
| `source` | `acceptance`, `finding` or `bug` |
| `what` | One line on what went wrong, without case text |
