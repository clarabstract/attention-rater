<!-- format: https://github.com/clarabstract/spec-component/blob/v0.3/references/skill.md -->
# attention-rater

Rates which items of a plan, a contract or a list of findings one
named reviewer should look at. A caller runs it as a separate agent
that didn't write the items, hands it the arguments below, and reads
the ratings file it writes. Callers also run a few of its scripts
themselves, and follow its rules for a specialist's review.

## Arguments

| Name | Required | Meaning | Serves |
| --- | --- | --- | --- |
| `items` | Yes | The reference of each item to rate, in the caller's own scheme, where to read it, and, but for a finding, the sum of what it says now: 16 letters, digits, `_` or `-`. A plan's note is `notes.<key>`, a reviewer's finding `finding:<id>` | @spec(partly: "spec-pipeline:requirements.review.only-what-needs-them") |
| `provenance` | Yes | The caller's record of where each item came from, in the [provenance format](https://github.com/clarabstract/attention-rater/blob/v0.4/references/provenance-format.md). An item with no entry, or a `told` one with no quote, is rated as one nobody decided, and named in the report | @spec(partly: "spec-pipeline:requirements.review.origin-shown") |
| `stakes` | Yes | What happens if the thing being planned or built goes wrong. Impact is judged by it. A package's are read from its slices | @spec(partly: "spec-pipeline:requirements.review.only-what-needs-them") |
| `reviewers-root` | Yes | The folder that holds a folder for each reviewer. `REVIEWERS_ROOT` does instead. There is no default: with neither, it stops and says so | @spec(partly: "spec-pipeline:requirements.setup.any-computer") |
| `reviewer` | Yes | The reviewer's name, which is the name of their folder. It holds `profile.md`, and their log once there is one. `REVIEWER` does instead. There is no default: with neither, it stops and says so | @spec(partly: "spec-pipeline:requirements.setup.any-computer") |
| `output` | No | Where to write the ratings. Default: `review/attention.json` in the folder under review. Findings always go to `review/findings-attention.json`, whatever is asked | @spec(partly: "spec-pipeline:requirements.review.only-what-needs-them") |
| `rated-from` | For findings | The file the findings are read from, and the sum of each finding's wording, as the review page's `findings` command prints it. A decision on record for a finding counts only if its `of` is that sum | @spec(partly: "spec-pipeline:requirements.review.only-what-needs-them") |
| `previous-ratings` | No | The last ratings file, when only some items are rated again. Default: the one at `output`, if there is one. It supplies the items the caller didn't ask about. Every item asked about is rated afresh. Never for findings, which are all asked about each time | @spec(partly: "spec-pipeline:requirements.review.only-what-needs-them") |

## Outputs

- `review/attention.json`: the ratings of a plan's or a contract's
  items, keyed by item reference: four factors, each with a value and
  a reason, then the level, the route and the rule's step. Each
  time it's written it holds every item it has been asked to rate
  that still exists. Those not asked about this time are carried over
  as they were. Each item holds, as `of`, the sum its caller gave for
  it when it was rated, a plan's as well as a contract's. A rating
  counts only for the text it was made of: the caller compares `of`
  with the item's sum now, and doesn't use a rating of other text.
  An item rated without a sum has no `of`, and then nothing in the
  file shows which text its rating is of. `rated` is the time of the
  last rating, in UTC, or in an older file its day. An item is gone,
  and dropped, when it is no longer in the plan or contract, nor in
  the provenance record. It never holds a finding.
  Format, with an example beside it:
  https://github.com/clarabstract/attention-rater/blob/v0.3/references/ratings-format.md
  @spec(partly: "spec-pipeline:requirements.review.only-what-needs-them")
  @spec(partly: "spec-pipeline:requirements.review.origin-shown")
- `review/findings-attention.json`: the ratings of a reviewer's
  findings, in the same format, keyed `finding:<id>`. Its `of` is the
  sum of the findings file they were made from. Once that file reads
  differently, they count for nothing. Format:
  https://github.com/clarabstract/attention-rater/blob/v0.3/references/ratings-format.md
  @spec(partly: "spec-pipeline:requirements.review.only-what-needs-them")
- `<reviewers-root>/<reviewer>/calibration.jsonl`: the reviewer's
  log, one JSON object a line: ratings they corrected, and mistakes
  that got past a low rating. Only the log script and its module
  write it, when a caller uses them. Lines are only ever added.
  Format, with an example of each:
  https://github.com/clarabstract/attention-rater/blob/v0.2/references/calibration-log-format.md
  @spec(partly: "spec-pipeline:requirements.review.ratings-learn")

## Calls

None

## Promises

- `rates-independently`: it takes nothing on the word of whoever
  wrote the items, and judges for itself how sure they were. What the
  reviewer decided reaches it only through the provenance record: it
  never reads a chat or a session's transcript. It can't tell whether
  a quote in that record is really the reviewer's: it checks only
  that the item goes no further than the quote. It reads only what it
  is handed, and for a package nothing outside the package's folder
  but that reviewer's folder. The rest is the caller's to do, since
  it can't choose who runs it: start it as an agent that didn't write
  the items, on a different model from the one that did whenever one
  is available.

  Marking an item (`mark-decided.mjs`) isn't rating it. It is there so
  that what the reviewer has just decided isn't rated, and put to
  them, again, and no independent agent reads the item. So it counts
  only for the wording that was put to them. When the item says
  anything beyond the quote it goes to the rater, and the caller's
  report to the reviewer names every item it marked, with its quote,
  or for a specialist's decision that decision.
  @spec(partly: "spec-pipeline:requirements.review.independent-of-author")
- `four-factors`: it judges four things about each item, and gives a
  reason of one line, at most 200 characters, for each:
  - `decided`, `yes`, `partly` or `no`: whether the item goes no
    further than what was already decided, by the reviewer, by a
    specialist or by the plan it serves
  - `uncertainty`, `high`, `medium` or `low`: how unsure the writer
    was about what to do
  - `impact`, the same values: how costly or hard to undo a mistake
    would be, at these stakes
  - `leverage`, the same values: how much this reviewer's look adds.
    It is `high` for an item that decides something that is always
    the reviewer's (`profile-says-what-is-theirs`), or anything about
    security, who may see or do what above all. The security
    specialist that decides alone takes the security off them, in an
    item that is routed to it or that the record says it decided.
    Nothing but their own decision takes the rest off them: in an item
    that also holds something else that is always theirs and that they
    haven't decided, `leverage` stays `high`. What a specialist
    couldn't decide is never lower for it. A note decided elsewhere is
    the one exception (`skips-decided-elsewhere`). Specialties come
    only from the profile
  @spec(partly: "spec-pipeline:requirements.review.only-what-needs-them")
- `fixed-rule`: the level follows from the factors alone, by the
  first of these steps that applies:
  1. `decided` is `yes`: `skip`
  2. `uncertainty` is `high`: `review`
  3. `uncertainty` is `medium`: `review` when `leverage` is `high`,
     otherwise `maybe`
  4. `uncertainty` is `low`: when `leverage` is `high`, `review` for
     `high` impact and `maybe` for `medium`; otherwise `skip`

  The route is `specialist:<name>` when the item names a specialist
  that hasn't handed it back, whatever the level, and `reviewer`
  otherwise. There is no limit on how many items are `review`.
  @spec(partly: "spec-pipeline:requirements.review.only-what-needs-them")
  @spec(partly: "spec-pipeline:requirements.review.security-goes-to-specialist")
- `one-origin-format`: whoever writes items records where each came
  from in one format, whatever kind of item it is. It says how items
  are keyed, what each origin means and has to hold, and how a
  specialist's answer, a decision on a finding and a check of test
  cases are recorded. This skill reads that record and never writes
  it. Format, with an example of each:
  https://github.com/clarabstract/attention-rater/blob/v0.4/references/provenance-format.md
  @spec(partly: "spec-pipeline:requirements.review.origin-shown")
- `rates-only-additions`: an item that goes further than a decision
  or than the requirements it cites is `partly` decided, whatever its
  record says, and only what it adds is rated. The report names it,
  with the addition, when the record leaves that out.
  @spec(partly: "spec-pipeline:requirements.review.only-what-needs-them")
  @spec(partly: "spec-pipeline:requirements.review.origin-shown")
- `skips-decided-elsewhere`: a plan's note with `decided-in`, which
  settles nothing itself, gets `low` for uncertainty, impact and
  leverage. If it does settle something, or nobody is deciding it
  there, that is rated as usual.
  @spec(partly: "spec-pipeline:requirements.review.only-what-needs-them")
- `rates-a-finding-as-its-fix`: a finding is rated on the change that
  fixing it makes, and on whether the finding is right. How severe
  its author called it is evidence of impact and no more. One that
  says a decision of the reviewer's is wrong is never decided `yes`.
  @spec(partly: "spec-pipeline:requirements.review.only-what-needs-them")
- `routes-to-specialists`: an item in the area of a specialist that
  the profile names carries that name, in lower case with hyphens, as
  `specialist`. An item that decides anything about security, who may
  see or do what included, carries the security specialist that
  decides alone, whatever other area it is in, and what else is in it
  stays the reviewer's (`specialist-decides-alone`). If the profile
  names none, it carries no specialist and is rated as the reviewer's
  own. No other specialist's decision or agreement settles it, or
  counts as the reviewer having decided it. `specialist` is also
  `null` once the specialist it carries decided the item or agreed
  with the reviewer's decision. An item it handed back goes back to
  the reviewer and carries the specialist's reason. It is rated `high`
  for uncertainty, so it is `review`, unless the record's block has a
  `decision`: then the specialist settled its own half, and only the
  reviewer's half is rated, uncertainty as usual, so it can be `maybe`
  or `skip`. One decided but still to be
  approved keeps its specialist.
  @spec(partly: "spec-pipeline:requirements.review.security-goes-to-specialist")
- `reads-the-log`: every rating takes into account the ratings this
  reviewer corrected, and the mistakes that got past a low one.
  @spec(spec-pipeline:requirements.review.ratings-learn)
- `never-shows-cases`: nothing it writes or reports quotes, retells
  or mentions what a test case holds, what it copies from the record
  included, so whoever mustn't see the cases can read the ratings.
  The scripts refuse the obvious ones, which proves nothing about the
  rest.
  @spec(partly: "spec-pipeline:requirements.review.security-goes-to-specialist")
- `reports-to-its-caller`: when the ratings are written, it tells the
  caller, in words that no program should parse: how many of each
  level; the `review` items, highest impact first; the items for each
  specialist; those with no provenance entry, or with a `told` one
  that has no quote; those that add something their entry doesn't
  say, and what; choices that leave out or misstate what they trade;
  items where a specialist lowered `leverage` though none is set, and
  whether the record says it decided them; items routed to a
  specialist that decides alone that also hold something always the
  reviewer's, and what; items of a plan or a
  contract that came without a sum; that more than about one
  item in five is `review`, if so; and any sign in the log that the
  rule itself is wrong.
  @spec(partly: "spec-pipeline:requirements.review.origin-shown")
  @spec(partly: "spec-pipeline:requirements.review.only-what-needs-them")
- `checks-what-choices-trade`: it reports a choice whose title
  doesn't say what is being decided, or whose text leaves out or
  plays down what the reviewer gets, what it costs them or what the
  closest alternative would. It gives the missing fact and where it
  found it, never the wording. No rating changes for it. A caller can
  also ask for this check alone, and then nothing is rated.
  @spec(partly: "spec-pipeline:requirements.review.only-what-needs-them")
- `writes-only-ratings`: a run writes its ratings file and changes
  nothing else. The caller keeps the provenance record, commits it
  with the ratings, logs corrections and mistakes, and starts the
  specialists.
  @spec(partly: "spec-pipeline:requirements.review.ratings-learn")
- `scripts-run-anywhere`: what callers run or import is in `scripts/`
  in the skill's folder, wherever that is, and works through a link
  to the folder too. It needs Node 20 or later. `mark-decided.mjs`
  also needs `npm install` run once in `scripts/`. A command or an
  export that isn't named below is the skill's own and can change.
  @spec(partly: "spec-pipeline:requirements.setup.any-computer")
- `apply-rule.mjs`: checks a ratings file and fills in each item's
  level, route and step. The rater runs it before it reports.

  ```
  apply-rule.mjs --of <file>
  apply-rule.mjs <ratings> [--of <file> --sum <sum>]
  apply-rule.mjs <ratings> --check [--of <file>]
  ```

  The first prints the file's sum: the SHA-256, in hex, of its text
  with `\n` line ends. The second writes the levels, and that sum as
  `of` when given, and prints `<n> review, <n> maybe, <n> skip`, with
  `; <n> routed to a specialist` after it if there are any. The third
  writes and prints nothing when all is well.

  Exit 0: done. Exit 1, with the reasons on stderr and nothing
  written: the file breaks the format, as a `told` item without a
  quote does, or an item whose own `of` isn't 16 letters, digits, `_`
  or `-`, though whether that sum is right it can't tell; `rated`
  isn't a real day or a UTC time with seconds, though with `--check`
  one in another zone passes, as an older file has; it rates a
  finding without `--of`; the file named by `--of` no longer has the
  sum given; or, with `--check`, a level isn't the rule's or `of`
  isn't that file's sum; or a file can't be read. Exit 2: wrong usage.
  @spec(partly: "spec-pipeline:requirements.review.only-what-needs-them")
- `mark-decided.mjs`: marks a rated item as decided, without another
  rating, once the provenance record says who decided it. It is only
  for an item that says what was decided and nothing more. It can't
  tell, so that is for the caller to know.

  ```
  mark-decided.mjs <ratings> --item <ref> --provenance <file>
      --reviewers-root <root>
      [--of <findings file>] [--wording <sum>]
  ```

  `--reviewers-root`, or `REVIEWERS_ROOT`, is always needed, since the
  reviewer's log says whether they went back on a decision, their own
  included. `--of` and `--wording` are needed for a finding: the file
  it was rated from, and the sum of its wording now, as the review
  page's `findings` command prints it. For an item of a plan or a
  contract `--wording` is optional: the sum of what it says now, which
  becomes its `of`. Without it the item has no `of` any more, since
  the text may have changed after it was rated. A sum that starts with
  a hyphen is taken like any other. `decided` becomes `yes`, with the
  words and date from the record, the other factors stay, and the
  level becomes `skip`. It prints `<ref>: skip`. An item whose rating
  the reviewer corrected to more than `skip`, or that they said wasn't
  decided, is rated again, and never marked on a decision from before
  that. It finds the correction in their log. One still in the
  `answers.yaml` beside the ratings stops it whoever decided the item,
  until it is logged and taken out there. A line of the log that
  breaks the format counts too when it shows its item, date and
  levels. It compares days, in UTC, as every date in the record and
  the log is: on the same day a specialist's decision counts as the
  earlier one and the reviewer's own words as the later, and a
  decision with no date as earlier than any. After a specialist's
  decision the item names no specialist. After the reviewer's it still
  goes to its specialist, and the line ends `, still with
  specialist:<name>`, unless that one handed it back or the record's
  block about it says `decided` or `agrees`. For a finding, the
  block's own `of` has to be the wording now as well.

  Exit 0: done. Exit 1, with `Nothing written: <why>` on stderr: the
  item has no rating; the record has no `told` entry with a quote or
  `specialist` entry with a decision for it; the entry has `added`;
  the profile of the reviewer the ratings are for doesn't say that
  specialist decides alone; the item is with another specialist; the
  rating says the reviewer decided it, and the entry that a specialist
  did; a specialist decided it, and it was handed back to the reviewer
  before, or it is routed to that specialist with `high` `leverage`,
  so that part of it is the reviewer's; it is with no specialist, as
  after an earlier marking, and its factors give more than `skip`, it
  was marked with a later decision, or it could be another's because
  more than one specialist decides alone; the reviewer has since
  corrected its rating to more than `skip` or said it wasn't decided,
  or has such a correction that isn't logged yet; a line of their log
  can't be read and may be about the item; the findings file isn't the
  one that was rated; the entry on a finding has no `of`, or another
  than the wording now; a specialist's decision is over one line or
  200 characters, a limit the reviewer's own words don't have; the
  decision or the words read like a test case; anything else in the
  ratings breaks the format; a file can't be read; `--of` or
  `--wording` is missing for a finding; `--wording` is empty, whatever
  the item; or there is no root, or no `profile.md` of the reviewer in
  it. Exit 2: an option it doesn't know or that lacks its value, or no
  ratings file, `--item` or `--provenance`.
  @spec(partly: "spec-pipeline:requirements.review.only-what-needs-them")
  @spec(partly: "spec-pipeline:requirements.review.origin-shown")
- `calibration-log.mjs miss`: logs a mistake that got past a low
  rating, whether it was in a plan, a contract or code.

  ```
  calibration-log.mjs miss --scope <solution or package>
      --skill <skill> --item <ref> --level <maybe|skip>
      --source <acceptance|finding|bug> --what "<one line>"
      [--date <YYYY-MM-DD>]
      [--reviewers-root <root>] [--reviewer <name>]
  ```

  `REVIEWERS_ROOT` and `REVIEWER` do instead of the last two. The
  date is today's, in UTC, unless given. It adds one line, prints
  `logged miss for <ref>` and exits 0. It doesn't notice that the
  same mistake was logged before. Exit 1, with the reasons on stderr
  and nothing written: a value is missing or isn't one of those
  allowed, `--level review` included; `--item` isn't a reference;
  `--what` is over one line or 200 characters, or reads like a test
  case; no reviewer or root is given; or the reviewer has no
  `profile.md`, so a mistyped name can't lose a mistake. Exit 2: no
  such command, whatever else is given.

  What `--item` accepts depends on `--skill`. A reference is letters,
  digits and `_ . : / -`, with no space. With `--skill
  spec-component` it can also be an item of a script's or a skill's
  contract, `<section>.<name>`, whose name can hold anything on one
  line of at most 120 characters, such as
  `arguments-and-options.--format <name>`.
  @spec(partly: "spec-pipeline:requirements.review.ratings-learn")
- `rule.mjs`: a module, with no dependencies, that a review page uses
  to rate an item again when the reviewer corrects a factor.
  `rate(factors, { specialist, specialistCantDecide })` applies the
  fixed rule and returns `{ level, route, step }`, `step` being 1 to
  4. `factors` holds the four factors, each a value or an object with
  a `value`. Both options may be left out: no specialist, and not
  handed back. It throws on a value that isn't allowed, and on
  `specialistCantDecide` with no specialist.
  @spec(partly: "spec-pipeline:requirements.review.only-what-needs-them")
- `calibration-log.mjs`: the same file as a module, for a review page
  that logs the reviewer's corrections:
  - `CORRECTABLE`: the factors a reviewer can correct, which are
    `decided`, `impact` and `leverage`
  - `logPath({ reviewersRoot, reviewer })`: the log's path. Either
    may come from the environment instead. Throws when one is missing
  - `correctionEntry({ date, scope, skill, item, factor, from, to,
    why, level })`: one correction, in the log's format. `level` is
    `{ from, to }`, and `date` is today's, in UTC, when left out
  - `appendEntries(file, entries)`: adds them all and returns how
    many, making the folder if needed. If one breaks the format it
    throws, naming what is wrong, and adds none
  - `summarize(entries)`: `{ total, corrections, misses }`, the last
    two being counts by a short description of each kind
  @spec(partly: "spec-pipeline:requirements.review.ratings-learn")
- `profile-says-what-is-theirs`: what the product does, how it is to
  use and how it is designed are always the reviewer's, which is
  their role in this pipeline. So is whatever else their `profile.md`
  names in the section whose heading starts with `Always mine`. A
  section that leaves one of the three out doesn't give it away.
  Nothing but their own decision takes any of these off them.
  Security decisions are the reviewer's whatever the profile says
  there, until the security specialist that decides alone has the
  item, so none counts as somebody else's when nobody has it.
  @spec(partly: "spec-pipeline:requirements.review.only-what-needs-them")
  @spec(partly: "spec-pipeline:requirements.review.security-goes-to-specialist")
  @spec(partly: "spec-pipeline:requirements.setup.any-computer")
- `profile-says-who-decides`: which specialists there are, and which
  decide alone, comes only from the reviewer's `profile.md`: from a
  Markdown table with the columns `Specialist` and `Decides alone`.
  Exactly `Yes` means it decides alone. `Cases only`, whatever
  follows it, is for one that settles only test cases. Anything else,
  or nothing, means no. A specialist's name ends at the first
  comma: what follows is a remark. It is the same with or without
  `Specialist agent:` before it, in any case, and with spaces,
  hyphens or underscores between its words. The security specialist's
  name contains the word `security`, which is how scripts tell it
  from the others.
  @spec(partly: "spec-pipeline:requirements.setup.any-computer")
  @spec(partly: "spec-pipeline:requirements.review.security-goes-to-specialist")
- `specialist-decides-alone`: a specialist that decides alone is the
  whole review of what is in its area in the items routed to it, who
  may see or do what included when that is security. What is always
  the reviewer's (`profile-says-what-is-theirs`) it never decides.
  When an item also holds some of that which they haven't decided, it
  decides its own half and hands the rest back. The caller starts it
  at once, as an agent that didn't write them, on a different model
  from their author's whenever one is available, and the reviewer
  isn't asked about them meanwhile. When it isn't sure it takes the
  safer option that is worth it (`security-fix-weighed`), and of two
  equally safe ones the one that is easier to undo. The writer changes
  the item to match.
  @spec(partly: "spec-pipeline:requirements.review.security-goes-to-specialist")
  @spec(partly: "spec-pipeline:requirements.review.independent-of-author")
- `security-fix-weighed`: each change that the security specialist
  wants is weighed by a second agent, the trade-off reviewer, which is
  neither the author nor the specialist. It can turn the change down
  when the real risk isn't worth what people lose by it. The
  specialist hands it each one at once, with the danger, what it
  changes for people and the mildest fix, and both go by the answer.
  This happens within the specialist's review and adds no round. A no
  stands, in later reviews too, unless something new turns up.
  @spec(partly: "spec-pipeline:requirements.review.security-goes-to-specialist")
- `security-change-is-asked`: a change made for security that alters
  what people can do or notice, however small, waits for the
  reviewer's yes, whatever its rating. The question says what changes
  for people, names the danger, says why the change is still worth it
  and what happens without it. It never asks whether something is
  safe. A change that nobody would notice is settled without them.
  They are told how many were turned down, and where that is written.
  @spec(partly: "spec-pipeline:requirements.review.security-goes-to-specialist")
- `specialist-hands-back`: a specialist that decides alone never
  overrules the reviewer. It hands back only a choice about what
  people get, the reviewer's half of a mixed item included, or a
  conflict it can't settle.
  @spec(partly: "spec-pipeline:requirements.review.security-goes-to-specialist")
- `hand-back-holds-one-item`: only the item handed back waits for the
  reviewer. What doesn't depend on it carries on.
  @spec(partly: "spec-pipeline:requirements.review.security-goes-to-specialist")
- `other-specialists-decide-half`: a specialist that doesn't decide
  alone settles only how the item works. What people get still goes
  to the reviewer, and its decision waits for their approval.
  Security, who may see or do what included, is never theirs, nor that
  of another specialist that decides alone in some other area: it goes
  to a security specialist that decides alone, if the profile names
  one, and otherwise to the reviewer.
  @spec(partly: "spec-pipeline:requirements.review.security-goes-to-specialist")
- `specialist-answer-recorded`: the specialist returns its decision,
  why, and what it checked, and writes no file. The caller records
  that in the provenance record, where the reviewer can read it
  later: as origin `specialist`, or as a `specialist-review` block
  when it agreed, handed the item back or needs approval. Before
  recording it, the caller may send an item back once, with the line
  of a component's contract that already covers its wording. The
  answer to that stands.
  @spec(partly: "spec-pipeline:requirements.review.security-goes-to-specialist")
  @spec(partly: "spec-pipeline:requirements.review.origin-shown")
- `specialist-sees-no-cases`: a specialist works from a folder of
  copies, never in the plan's or the package's own folder. It holds:
  - for a plan, its `spec/solution-spec` file and the requirement
    statements, as solution-planner's `print-statements.mjs` prints
    them, drafts included
  - for a package, `spec/` and the code as they are now, without any
    `review/`, `findings/`, `spec/requirements/` or `acceptance/`
    folder, the repository's history, or anything else git ignores
    but a slice's `plan-context.yaml`
  - `review/attention.json`, and nothing else from `review/`
  - what whoever made the copy adds: `COPY-LEFT-OUT.txt`, which lists
    what was left out of a package's copy, and
    `.claude/settings.local.json`, with the rule that denies the
    specialist's session the folder that holds the plans

  The brief names the items, and holds any finding to judge, checked
  for a case's text first. If the statements can't be printed, the
  review stops: nobody copies the requirement files instead. A
  specialist that sees a case of a real plan all the same stops and
  says so, and nothing it decided in that run is used. Made-up ones
  in a package's examples or its own tests don't count. One it can't
  tell from a real one counts as real. The copies are deleted once
  the decision is recorded. This is an instruction and not a barrier:
  nothing here stops an agent from opening other folders.
  @spec(partly: "spec-pipeline:requirements.review.security-goes-to-specialist")
- `test-specialist-settles`: where the profile says `Cases only`, a
  test specialist settles by itself, for each requirement that the
  security specialist decided or agreed with, or for its half of one:
  - whether its cases would catch an implementation that breaks the
    statement
  - which cases to add, change or drop
  - when a component fails one of its cases, whether the case follows
    from the statement

  A requirement is the security specialist's when its entry has origin
  `specialist` and names it, or is `told` with a `specialist-review`
  block of its that says `agrees`. One whose block has a `decision`
  and says `decided`, or still `needs-approval`, as after an approval
  or in a mixed item, is shared. Cases that follow from that decision
  are the test specialist's. Those that follow from the reviewer's own
  words are the reviewer's, whose words win where the two conflict.
  The cases of every other requirement are the reviewer's too.

  The reviewer is asked only if the specialists can't settle it, as
  after the third look (`three-looks-at-most`). After a failure they
  are told, by the requirement's name, whether the case, the
  statement or the code was wrong, and whether a case was changed or
  dropped.
  Where the profile doesn't leave the cases to it, it reports what it
  finds and the reviewer decides.
  @spec(partly: "spec-pipeline:requirements.test-cases.security-cases-checked")
- `reviewer-settles-failures`: when a component fails a test case, the
  reviewer decides what is wrong: the case, the statement, the code or
  the code that runs the case. If the requirement is the security
  specialist's, or the case follows from its half of a shared one
  (`test-specialist-settles`), and the profile leaves its cases to a
  test specialist, the specialists settle that instead, and the
  reviewer is told the result.
  @spec(spec-pipeline:requirements.test-cases.person-settles-failures)
- `test-specialist-leaves-the-plan`: it settles nothing the plan
  promises: not a statement's wording, who may do what, an item or a
  finding. A statement that can't be tested as it is worded goes to
  the specialist that decided it, in a question that shows no case.
  @spec(partly: "spec-pipeline:requirements.test-cases.security-cases-checked")
- `test-specialist-is-independent`: it wrote neither the plan, the
  cases nor the component they test, isn't the specialist that
  decided the requirement, and runs on another model than the cases'
  author when there is one. Nothing is built on the cases until they
  are settled.
  @spec(partly: "spec-pipeline:requirements.test-cases.security-cases-checked")
  @spec(partly: "spec-pipeline:requirements.review.independent-of-author")
- `test-specialist-changes-nothing`: it works in the plan's folder,
  reads only the cases it was asked about, and changes no file. It
  names the wrong implementation that would pass, never the wording
  of a case. Its report goes to the planner alone: everyone else gets
  requirement names and counts. The planner records the result as a
  `cases-checked` block, which decides nothing about the requirement
  and changes no rating. The block never says what a case holds or
  what was weak. When it was the reviewer who settled the cases, it
  holds their own words, cut to fit that.
  @spec(partly: "spec-pipeline:requirements.test-cases.security-cases-checked")
- `three-looks-at-most`: a test specialist looks again after the cases
  are corrected, until it is satisfied or has looked three times. A
  correction in between doesn't start the count again. A reworded
  statement does, and so does a case reworded once they were settled.
  After the third look, whoever runs it judges whether a few more
  would finish it, three at most. If the cases are still weak then,
  the specialist that decided the requirement gets it, by name only.
  It rewords the statement, or hands the requirement back as a
  conflict it can't settle. If it hands it back, the record no longer
  says that a specialist decided it, and says that no cases could be
  settled. The item is then rated again, as `review`, and the reviewer
  settles it.
  @spec(partly: "spec-pipeline:requirements.test-cases.security-cases-checked")
  @spec(partly: "spec-pipeline:requirements.review.security-goes-to-specialist")
- `rates-no-code`: it rates a plan's items and notes, a contract's
  items, and findings, those about code included. It doesn't rate
  code itself, and never rates items it wrote.
  @spec(partly: "spec-pipeline:requirements.review.only-what-needs-them")
  @spec(partly: "spec-pipeline:requirements.review.independent-of-author")
