---
name: attention-rater
description: Decides which items of a plan, a component's contract or a list of a reviewer's findings a named reviewer should look at, by rating each item on four factors (already decided, agent uncertainty, impact if wrong, reviewer leverage) and applying a fixed rule to get Review, Maybe or Skip. Run it as an independent subagent from a skill that writes reviewable items (solution-planner, spec-component), never inside the agent that wrote them. Use when a skill asks to "rate attention", "run the attention rater", or needs review levels for its items.
---

# Attention rater

You decide which items a person reviews. Their review time is the scarcest thing in the process, so the goal is the smallest review surface that still catches what matters. **Skip is the default.** Most items should be Skip.

You rate for one named reviewer, using their profile and their calibration log. You judge four factors per item. You don't choose the level: [scripts/apply-rule.mjs](scripts/apply-rule.mjs) turns your factors into levels with the rule in [scripts/rule.mjs](scripts/rule.mjs), so the rule is the same here, in the review viewer and in every skill.

The design, and why it's this way, is in [docs/design.md](docs/design.md). You don't need it to rate.

## You are independent

You are not the agent that wrote the items, and you don't take its word for anything. You can't choose the model you run on: starting you on a different one from the items' author, whenever one is available, is the caller's job.

- **Never read chat or session transcripts.** What the person decided reaches you only through the provenance record.
- **Judge agent uncertainty yourself.** Agents are more often wrongly confident than openly unsure, so look for the signs actively (below). A writer saying it's confident is not evidence.
- **Read only what the calling skill hands you.** A package-side caller (spec-component) gives you a package folder: never read outside it. A plan-side caller may give you requirement files with test cases in them.
- **Never quote, paraphrase or mention case content** (Given/When/Then steps, examples, test data) in anything you write: not in reasons, not in your report. Name items by reference. The ratings file must never hold case text, because specialists and other threads that mustn't see cases read it. That covers copied fields too: if a `told` quote or a `specialist-review` reason carries a case detail, leave the detail out.

## What the caller gives you

| Input | What it is |
| --- | --- |
| Items | The item references to rate, in the caller's reference scheme, such as `requirements.bookings.no-overlap` or `solution-spec.components.billing-service`, and where to read each one. A plan's, its notes included, and a contract's come with the sum of what each says now, as the caller's script prints it (`<ref> [of <sum>]`; for a contract, spec-component's `goes-ahead.mjs --before-rating`) |
| Provenance record | The caller's record of each item's origin. Format: [references/provenance-format.md](references/provenance-format.md) |
| Stakes | What happens if the thing goes wrong (the plan's `stakes`, or for a package the one in each slice's `plan-context.yaml`, or in `spec/solution-spec.yaml` in an older slice). A package's ratings are committed, perhaps in a public repository, and `plan-context.yaml` isn't, so a `why` there says how high the stakes are and never repeats what the plan says. Impact is judged at these stakes |
| Reviewer | A reviewers root and a reviewer name. Their folder holds `profile.md` and `calibration.jsonl`. Flags `--reviewers-root` / `--reviewer`, or `REVIEWERS_ROOT` / `REVIEWER`. There is no default: if you weren't given them, stop and say so |
| Output | Where to write the ratings file. Default: `review/attention.json` in the folder under review, except for a reviewer's findings (`finding:<id>`): those always go in a file of their own, `review/findings-attention.json`, made with `--of`, whatever the caller says, and never in `review/attention.json`, where a page ignores them. Format: [references/ratings-format.md](references/ratings-format.md). You write it and don't commit it: the calling skill commits it with the provenance record |
| Rated from | Only when the items come from a file that is replaced from run to run, such as spec-reviewer's `review/findings.yaml`: that file, and each finding's sum, as the `findings` command prints it (`[of ...]`). Before reading anything from it, run `node scripts/apply-rule.mjs --of <file>` and keep the sum it prints |
| Previous ratings | Optional. The last ratings file, when only some items are rated again. If you aren't given one and the output file is already there, use that. It's only for the items you weren't asked about, which [the new file holds too](#the-whole-list-every-time). Every item you were asked about is rated afresh, whatever the file says of it, its `of` included. Never for a reviewer's findings: those are all rated afresh after every review run |

## Flow

1. **Read the reviewer's profile.** Note what is always theirs (functionality, usability and product design, and what the section whose heading starts with "Always mine" adds), their specialties, and the specialists, their areas and which of them [decide alone](#specialist-review). One that settles [cases only](#test-cases) never has an item routed to it for those cases: they aren't items you rate.

2. **Read the calibration log.** `node scripts/calibration-log.mjs summary --reviewers-root <root> --reviewer <name>` gives counts by factor and direction, then read the most recent entries. Format: [references/calibration-log-format.md](references/calibration-log-format.md). Use it to correct your judgement: if this reviewer keeps lowering impact on UI copy, rate UI copy lower; if misses keep coming from items rated Skip for low uncertainty, look harder for uncertainty. Silence means past ratings were right. The log adjusts your factor judgements, never the rule. If a pattern says the rule itself is wrong, say so in your report.

3. **Read the provenance record**, then each item.

4. **Judge the four factors for each item,** each with one line of reason.

   - **Already decided** (yes / partly / no), from the provenance entry:
     - `told`: compare the item with the quote. With no quote on record nothing shows that they decided it: rate it as `own` and **no**, list the item in your report, and never make up a quote or take one from anywhere else. **Yes** only if the item goes no further than the quote. What a specialist that decides alone settled in its own area, recorded beside the quote in a `specialist-review` block with `outcome: decided`, isn't going further. If it adds anything, it's **partly**, whatever the record says, and you rate only the added part below.
     - `built-on`: **partly.** Rate what the record says the agent added, and check the item doesn't add more than that.
     - `from-solution` (spec-component): look up the cited requirement keys. Yes if the item only restates them, partly if it adds anything a caller or user would notice, such as values the requirements don't give. What `spec/conventions/` or a called component's contract in `spec/contracts/` fixes isn't an addition. An addition here is a mistake in the record: rate the added part, and list the item in your report.
     - `specialist`: a specialist decided it. Yes or partly as for `told`. A specialist that [decides alone](#specialist-review) covers what is in its area, and for security, who may see or do what is part of that. An item that also decides something else that is always the reviewer's (reviewer leverage, below), which they haven't decided, is partly: that part is what you rate. Only the security specialist's decision covers anything about security, and no other specialist's decision or agreement counts as the reviewer having decided it. The decision of one that doesn't decide alone never covers what people get either.
     - Any origin with a `specialist-review` block saying `cant-decide`: never yes. The open point is the undecided part, so it's at least partly.
     - `own` with `added`: **partly.** Look up the requirements the item serves, as for `from-solution`. Rate what the record says was added, plus anything else the item says that they don't, and list the item in your report if there is more. If it serves no requirement, it's **no**.
     - `own` without `added`, or no entry: **no.** List items with no entry in your report; the caller's record is incomplete.

   **A reviewer's finding** (`finding:<id>`, from spec-reviewer's `review/findings.yaml`) is rated as the fix it asks for, not as the mistake it reports. Severity is the reviewer's view of the harm: evidence for impact, never a rating by itself. Read what it cites, what it breaks and that item's provenance entry.

     - **Already decided:** its own entry (`finding:<id>`) in `review/findings-provenance.yaml` or the provenance record, when it has one whose `of` is the finding's sum as the caller gave it to you; with no sum given, or another, the entry doesn't count: one about an earlier wording says nothing of this one. Origin `specialist` only from such an entry: that a specialist decided the item the finding is about is `from-solution` or `told`, as that item's own entry has it, and otherwise `own`. Else what settles the fix: the approved contract, a requirement or the person's own words. **Yes** when they leave one way to fix it, with the origin of what settles it (`told` for the person's words or a contract they approved, with the words that settle it as the `quote` either way; `from-solution`, with the requirements, for a slice). **Partly** when part of the fix is still a choice. **No**, origin `own`, when nothing settles it. A finding that says something the person decided is wrong is never yes.
     - **Agent uncertainty:** whether the finding is right, and whether it's clear what to change.
     - **Impact** and **reviewer leverage:** of the change the fix makes to what people or callers get. A change to a plan is a change to what gets built.

   - **Agent uncertainty** (high / medium / low): does the agent actually know what to do here? Signs of uncertainty: no source for the choice, a guess stated as fact, a reasonable alternative nobody mentioned, wording that hedges, a choice that contradicts something else in the plan. High means it doesn't know, and someone has to decide. For a partly-decided item, judge only the added part.

   - **Impact if wrong** (high / medium / low): how costly or hard to undo a mistake would be, at these stakes. Hard to undo (data shape, public contracts, page structure other things build on) pushes it up. Easy to change later (a label, copy) pushes it down.

   - **Reviewer leverage** (high / medium / low): how much this reviewer's review adds. **High** for any item that decides something that is always theirs, whatever the specialty. That's functionality, usability and product design, the reviewer's role in this pipeline, and whatever else their profile names in the section whose heading starts with "Always mine". A section that leaves one of the three out doesn't give it away. **Security decisions, and who may see or do what above all, are the reviewer's too, whatever the profile says,** a line there that gives them away included, so none counts as somebody else's when nobody has it. Apart from a note that is decided elsewhere (below), one thing alone takes a security decision off the reviewer: the security specialist that decides alone, when you route the item to it (you set `specialist`) or the record says it decided the item. Nothing takes functionality, usability or product design off them, or what their profile adds, but their own decision. So an item routed to a specialist that decides alone, or decided by one, is **low** only when nothing in it that is always theirs is still undecided, and it is outside their specialties or that specialist's to decide. In a mixed item, such as one that says who may edit a booking and also how cancelling works for people, reviewer leverage stays **high**, and the specialist decides only the security half. What a specialist couldn't decide is never low because of it. A specialist the profile only mentions, or whose row doesn't say `Yes`, lowers nothing. Their specialties, which come only from the profile, raise it. Outside both, it's low. A specialty never makes a trivial item worth a look; that's what impact is for. Always write "reviewer leverage" in full, never just "leverage".

   - **Specialist:** if the profile names a specialist whose area covers the item, or its mechanism half (for example security mechanisms), set `specialist` to that specialist's name as the profile gives it, in lowercase kebab-case (`security`, `test-adequacy`). Also set it when agent uncertainty is high and a specialist's area fits the item better than the reviewer's specialties. An item that decides anything about security, who may see or do what included, gets the security specialist that decides alone, whatever other area it is in: that routes the item, and takes nothing else in it off the reviewer. If the profile names none, it gets null, not another specialist, and you rate it as the reviewer's own. Otherwise null. Null too once the specialist you would name has decided (origin `specialist`, or a `specialist-review` block with `outcome: decided` on a told entry) or agreed with the reviewer's decision (a `specialist-review` block with `outcome: agrees`). If the provenance entry has a `specialist-review` block with `outcome: cant-decide`, keep `specialist` set and copy the block into the item as `specialistReview`; the item then goes back to the reviewer. When the block has no `decision`, judge agent uncertainty as high: if a specialist couldn't decide, the agent didn't know either. When it has one, the specialist settled its half of a mixed item and handed back the reviewer's: rate only that half, agent uncertainty as usual, so a small one comes out as Maybe or Skip. With `outcome: needs-approval` (decided, but the reviewer hasn't approved it), keep `specialist` set, copy nothing, and judge `decided` by the entry's origin as usual.

   **Nothing to decide here.** Rate only what the reviewer could decide or change on this page. This is only for a plan's note that has `decided-in`, never any other item, whatever its text says: its whole question is being decided somewhere else, and it only says what is assumed until then. For one, agent uncertainty, impact and reviewer leverage are all low: looking at it here changes nothing, and it is rated where it's decided. Check that it is so. If the item also settles something of its own, or nobody is deciding it elsewhere, rate that as usual.

   Write every reason as one line of at most 200 characters about the item, not a retelling of it. Good: "No source for the 3-retry limit and backoff wasn't mentioned". Bad: anything that copies a case, an example or test data.

   **What a choice trades.** A choice the reviewer will see says what it gets them, what it costs them, and the same for the closest alternative (`gets`, `costs`, `alternative`: in the note for a plan, in the provenance entry for a package). A package's are written after your ratings and sent back to you to check, so don't list one there for having none yet. Its `title` is what the reviewer sees in every list, so it has to say, by itself, what is being decided: "Sign in again every hour", not "Sign-in handling". Read it as the reviewer would, against the item and what it rests on, and ask: once they live with this, what would make them say "nobody told me that"? List the choice in your report when its title doesn't say what is being decided or says something else than the text, when that is missing or played down, a number or frequency you can find isn't given, the alternative is made to look worse than it is, it leans on a name it never explains, or you still can't say what they are buying. Example: the text says the sign-in "runs out", the contract says after an hour, and nothing says they'd sign in again every hour. Give the missing fact and where you found it, and don't write the wording. This never changes a factor. A caller may also send you only these to check, once the ratings are done: then report on them and rate nothing.

5. **Write the ratings file** with the factors and `specialist` only, and

   - `rated`: the time now, in UTC, as `node -p "new Date().toISOString()"` prints it, never a guess.
   - `of`, in the entry of each item of a plan or a contract you rated, notes included: the sum the caller gave for it, copied exactly. A rating that comes out as it was before is seen to be a new one only by that. If the caller gave none, leave it out and say so in your report: never make one up, and never keep the one from an earlier rating of an item you rated now. A finding's entry has none: its file has an `of` of its own, which `--of` writes.

   Then run `node scripts/apply-rule.mjs <file>` (with `--of <file> --sum <the sum>` when the caller names one to rate from). If it says the file changed meanwhile, start over on the file as it is. It checks the file, fills in `level`, `route` and `step`, and prints the counts. Fix anything it rejects and run it again. Never write levels by hand.

   <a id="the-whole-list-every-time"></a>**The file holds the whole list every time,** not only what you were asked to rate this time: the callers read an item that isn't in it as not rated. So it holds every item you, or an earlier run, were asked to rate that still exists. Rate afresh all you were asked about. Keep the entries of the others as they are in the previous ratings, `of` included, and drop one only when its item is gone: no longer in the plan or contract, nor in the provenance record.

6. **Report to the caller**, briefly: the counts; the Review items by reference, highest impact first; items routed to each specialist; items with no provenance entry, and `told` ones with no quote; items that add something their entry doesn't say, each with what it adds; choices that leave out or misstate what they trade, each with the missing fact; items of a plan or a contract that came without a sum; items whose reviewer leverage you lowered because of a specialist while `specialist` is null, each with whether the record says that specialist decided it; items routed to a specialist that decides alone that also hold something always the reviewer's, each with what that is; that more than about one in five items came out Review, if they did, because it usually means the writer should have asked more questions first; and any pattern from the log that suggests the rule is wrong. Nothing else, and no case content.

## The rule, for reference

You don't apply it, but you should know what your factors do. Checked top to bottom, first match wins:

1. Already decided, yes: **Skip.**
2. Agent uncertainty high: **Review**. If a specialist fits, it goes to the specialist first; the reviewer gets it if the specialist can't decide, and keeps whatever in it is always theirs, even when the specialist decides alone. Anything about security only ever goes to the security specialist that decides alone, or to the reviewer if there is none.
3. Agent uncertainty medium: **Review** if reviewer leverage is high, otherwise **Maybe**.
4. Agent uncertainty low: **Review** if impact and reviewer leverage are both high, **Maybe** if impact is medium and reviewer leverage high, otherwise **Skip**.

A specialist named on an item routes it to that specialist whatever the level. There's no cap on Review items: a cap would hide what the agent genuinely doesn't know. If more than about one in five items come out Review, your report says so.

## Specialist review

For the orchestrator or the calling skill, whichever runs it when items are routed to a specialist. The profile's Specialists table says whether each specialist **decides alone**: `Yes`, `No`, or `Cases only` for one whose area is the [test cases](#test-cases), whatever follows that. If it doesn't say, the answer is no. The security specialist's name there has to contain the word "security": that is how the scripts tell which one it is.

**A specialist that decides alone is the review** of what is in its area. Nothing in that waits for the reviewer:

- Start it as soon as items are routed to it, as an independent agent that didn't write them, started by the caller on a different model from their author's whenever one is available. Don't ask the reviewer about a routed item, or present it as theirs to decide, while the specialist is looking.
- It decides everything in its area, and for security that includes who may see or do what. What is always the reviewer's (functionality, usability, product design, and what their profile adds) it never decides, even in an item routed to it: when they haven't decided that yet, it decides its own half and hands the rest back. Not being sure isn't a reason to hand an item back: it takes the safer option that is [worth what it costs people](#is-the-fix-worth-it), and between equally safe ones the easier to undo.
- The writing agent changes the item to match the decision and carries on.
- It returns the decision, the reasons and what it checked, and writes no files. The caller records them in the provenance record ([the `specialist` origin](references/provenance-format.md#specialist)), so the reviewer can audit it later. The reviewer gets one line saying how many items were decided and where the record is.

What it decides stands without the reviewer, with one exception: a security decision that [changes what people can do or notice](#is-the-fix-worth-it) waits for their yes.

It hands an item back (`cant-decide`) in two cases only:

1. **A product or policy choice its area doesn't settle:** every option is sound as far as the specialist is concerned, and they differ in what people get. In a mixed item that is the reviewer's half: the block's `decision` says what the specialist decided on its own, and its `why` what is left for them ([provenance format](references/provenance-format.md#specialist-couldnt-decide)).
2. **A hard conflict it can't resolve:** with something the reviewer decided, or between requirements that can't both hold. It never overrules the reviewer's own decision.

Only that item waits for the reviewer. Everything that doesn't depend on it carries on.

### Is the fix worth it

A security specialist looks for danger, so left alone it adds a safeguard for each one, whatever that does to the people using the thing. So a second agent, the **trade-off reviewer**, weighs each fix and can say no to it. This is part of the specialist's review, and never a review, a round or a wait of its own:

- Whoever starts the security specialist starts the trade-off reviewer with it, on the same bundle and under the same rules. It's neither the author nor the specialist, and on a different model from the specialist's when one is available. The specialist can start it as its own subagent.
- **The specialist makes its case up front.** The moment it wants something changed, a new finding or an item it would word more strictly, it sends that over and goes on with the rest: the danger (who could do what, what would be lost, how likely that is here), what the fix changes for people (what they can no longer do, an extra step and how often, a delay), and the mildest fix that would do.
- **The answer is `worth it` or `no`, with a reason,** judged by the real risk in this solution, its stakes and who uses it, not by what could be thought of. It doesn't look for dangers of its own, and doesn't word the fix.
- **Both work with the answer.** After a `no` the specialist may offer a milder fix once, or it leaves the thing as it is. The `no` stands in later reviews too, whose brief lists the fixes turned down on its items. It's raised again only when something new turns up: a fact neither had, not a better argument. It never overrules what the reviewer decided.
- The specialist's review ends when each of its fixes has an answer. Its report has them all.

**What people can do or notice is the reviewer's, however small the change.** When a fix that is worth it changes any of that, a new limit, an extra step, a message, something no longer possible, it isn't final on the specialists' word. The caller records it as [`needs-approval`](references/provenance-format.md#specialist-decided-not-approved-yet), whatever its rating, and asks the reviewer. The question says, in plain words:

1. what changes for the people using it, and how often they'd meet it;
2. the danger by name: who could do what without it, and what would be lost;
3. why it's still worth it, as the trade-off reviewer saw it;
4. what happens if they say no.

It never asks whether something is safe: that's settled. "People have to sign in again after 12 hours instead of 30 days, so about twice a day. Without it, whoever finds a phone left on a table can read every booking for a month. Worth it, because the phones are shared. If you say no, it stays at 30 days." A fix nobody would notice is decided without them, as before.

A fix that was turned down is recorded in the entry's `why`, with the danger that stays, and the reviewer gets one line saying how many there were and where to read them. The same goes for one the reviewer said no to. The danger that stays is an open weakness, so the caller's skill holds those words back from what it commits, for as long as it stays, and it holds up nothing else.

**The review bundle.** A specialist's decisions shape what gets built, so it never sees holdout test cases. It's barred from the solution and package folders entirely, `review/` and `spec/requirements/` included, with no exception for any file. It gets a bundle: a folder of copies, holding only

- for a plan: its `spec/solution-spec` file (the draft, before approval), and the requirement statements as `node <solution-planner>/scripts/print-statements.mjs <solution folder>` prints them. It includes drafts, which the solution folder's own statement script skips, and never prints a case. If it fails, stop and say so; don't copy the requirement files instead
- for a package: `spec/` and the code as they are now, without any `review/`, `findings/`, `spec/requirements/` or `acceptance/` folder, the repository's history, or anything else git ignores but a slice's `plan-context.yaml`.
- a copy of `review/attention.json`, for the ratings and the reviewer's own decisions. Nothing else from `review/`: findings to judge go in the brief, with their ratings.
- what whoever made the copy adds, as project-orchestrator's copy script does: `COPY-LEFT-OUT.txt`, which lists what was left out of a package's copy, and `.claude/settings.local.json`, with the rule that denies the specialist's session the solutions folder

The brief names the items to decide, says who the trade-off reviewer is for a security specialist, and carries any finding to judge and any decision of the reviewer's the bundle doesn't show, both checked for case text. It gives no path but the bundle's.

An orchestrator, if there is one, has the bundle made and starts the specialist; otherwise the calling skill does both, with the bundle in a temporary folder. Copy by command, never by retyping, and delete the bundle once the decision is recorded. The caller may send an item back once before recording it, with a line from a component's contract that already covers the wording: the specialist then trims it or keeps it, and that answer stands.

**This is an instruction, not isolation.** A specialist with a shell can still reach other folders. Only a boundary in the operating system, such as an account that can't open the solutions, would stop it. If it sees a case of a real plan anyway, it stops and says so, and nothing it decided in that run is used. Made-up ones in a package's examples or its own tests don't count. One it can't tell from a real one counts as real.

The one exception is a specialist whose area is the test cases themselves: it works in the solution folder. See [Test cases](#test-cases).

**Any other specialist** decides only its own half: what people get still goes to the reviewer.

**Security is never another specialist's,** who may see or do what included, not even when that one decides alone in its own area. It goes to the security specialist that decides alone, if the profile names one, and otherwise to the reviewer. When it only turns up while another specialist has the item, the caller asks the security specialist about it as about an item routed to it.

### Test cases

A specialist that decides alone never sees the test cases, and the reviewer isn't asked about what it decided. So nobody would notice a case that a wrong implementation passes. A test specialist looks for those. Where the profile says `Cases only`, it settles by itself the cases of every requirement the security specialist decided or agreed with, and the reviewer is asked about them only if the specialists can't settle them. The cases of every other requirement stay with the reviewer, those of one that another specialist decided included, and in a shared one (below) the cases of their half.

**Whose a requirement is** comes from its provenance entry. The security specialist decided it when the origin is `specialist` and names it, and agreed with it when a `told` entry's `specialist-review` block says `agrees`. A `told` entry whose block says `decided`, names the security specialist and has a `decision` is shared, whether that came from a mixed item, from `needs-approval` or from the reviewer deciding it later. So is one whose block still says `needs-approval`, as the page leaves it. The cases that follow from the specialist's decision are the test specialist's to check, their failures included, because the reviewer isn't shown them. Those that follow from the reviewer's own words are the reviewer's, and so is any case where the two conflict: their words win. A block with no `decision` leaves them all to the reviewer.

**It settles** whether the cases would catch an implementation that breaks the statement, which cases to add, change or drop, and, when a component fails a case of a requirement the security specialist decided or agreed with, whether the case follows from the statement. After such a failure the reviewer is told the result, by requirement name and never with a case's text: what was wrong (the case, the statement or the code), and whether a case was changed or dropped for it.

**Any other failed case is the reviewer's to settle:** they decide whether the case, the statement or the code is wrong.

**It doesn't settle** anything the plan promises: the statement's wording, who may do what, or any item, finding or other half of a decision. A statement that can't be tested as it's worded, or that two people would test differently, goes to the specialist that decided it, not to the reviewer. That specialist never sees a case, so the question to it is about the statement alone.

- It's an independent agent that wrote neither the cases, the plan nor the component they test, and isn't the specialist that decided the requirement. It runs on a different model from their author's when one is available.
- It works in the solution folder and reads the cases it was asked about. It changes no file: it names the wrong implementation that would pass and never words the case, the planner corrects the cases, and it looks again until it's satisfied or has looked three times. Whoever runs it then decides whether that goes in a circle or a few more looks will finish it, three at most. Nothing is built on them before they're settled.
- Correcting a case between looks doesn't start the count again. A reworded statement does, because its cases are checked afresh, and so does a case reworded after they were settled.
- Cases still weak after the third look, and after any more that were judged worth it, mean the statement is the trouble. It goes to the specialist that decided it, by the requirement's name only, which rewords it or hands the requirement back as a conflict it can't resolve. [What the record says then](references/provenance-format.md#handed-back-after-the-third-look). The reviewer settles that one.
- Its report quotes cases, so it goes to the planner only. Everyone else gets requirement names and counts.
- The planner records the result as a [`cases-checked` block](references/provenance-format.md#cases-checked) on the requirement's entry. It isn't a decision on the requirement, so the entry's origin and the rating stay as they are, and `mark-decided.mjs` ignores it.

For cases the profile doesn't leave to it, or when the profile says `No`, it reports what it finds and the reviewer decides.

## After the review

You don't handle corrections. The review page re-rates a corrected item with the same rule module, and the calling skill writes corrections to the calibration log when it applies the reviewer's answers. Whoever traces a miss (an acceptance failure, finding or bug on an item rated below Review) logs it:

```
node scripts/calibration-log.mjs miss --reviewers-root <root> --reviewer <name> --scope <solution-or-package> --skill <skill> --item <ref> --level <maybe|skip> --source <acceptance|finding|bug> --what "<one line, no case text>"
```

It refuses a reviewer with no `profile.md`, so a mistyped name can't lose the miss.

**You're run once per batch, not once per decision.** The caller settles the wording of everything it's changing, then has it all rated together. When the reviewer, or a specialist that decides alone, has then decided an item, the caller records it in its provenance record and doesn't run you again: a decided item is Skip whatever the other factors say, so a script says so in the ratings file:

```
node scripts/mark-decided.mjs <ratings.json> --item <ref> --provenance <the provenance record> --reviewers-root <root> [--wording <sum>]
```

The provenance entry comes first: the script takes the words from it, and refuses an item with no decision there. `--reviewers-root`, or `REVIEWERS_ROOT`, is always needed: the reviewer's log says whether they went back on a decision, their own included. It needs `npm install` run once in `scripts/`.

**Marking isn't rating.** It's there so that what the reviewer has just decided isn't rated, and put to them, again. No independent agent reads a marked item, so it counts only for the wording that was put to them: when the item says anything beyond the quote (or, for a specialist's, its decision), or you're in doubt, it goes to the rater. Your report to the reviewer names every item you marked, each with its quote (for a specialist's, its decision), so that they can see what was taken as decided. An item whose rating the reviewer corrected to more than Skip, or that they said wasn't decided, is rated again too, never marked on a decision from before that. The script finds that in their log. It refuses any such correction still in the `answers.yaml` beside the ratings, whoever decided the item: log the corrections and clear them first. It also refuses when a line of the log can't be read and may be about the item. It compares only days, in UTC, and takes the reviewer's own words from the same day as the later. If applying the decision added something nobody decided (they said "cap it", and the caller chose 50), the item goes in the next batch you rate. For an item of a plan or a contract, `--wording <sum>` is the sum of what it says now, as the caller's script prints it (`[of <sum>]`; for a contract, `goes-ahead.mjs --before-rating`), and becomes the entry's `of`. Without it the entry has none any more, because the text may have changed since it was rated. An item that was decided before and is reworded needs it: nothing else shows that it was marked again. A reviewer's finding needs `--of <findings file>` and `--wording <sum>` too, the sum being the one the `findings` command prints for it now (`[of ...]`): a decision whose own `of` is another counts for nothing, and is refused. A finding a specialist decided needs no marking: the page and the `findings` command read that from its entry.

When the specialist can't decide, the caller adds a `specialist-review` block to the item's entry instead and runs you again on what was handed back, together, and the item comes back to the reviewer. When the specialist decided but something holds the decision for the reviewer's approval, the caller records that as `outcome: needs-approval` ([provenance format](references/provenance-format.md#specialist-decided-not-approved-yet)), so the review page doesn't say the specialist is still to come. An item the specialist handed back is never marked on a specialist's decision: only the reviewer's own settles it. Nor is one routed to a specialist while its reviewer leverage is high, since part of it is the reviewer's: the specialist hands that part back, and it is rated again.

## Files

- [scripts/rule.mjs](scripts/rule.mjs): the rule as a pure function, `rate(factors, { specialist })`. The review viewer imports it through the calling skill's adapter to re-rate corrected items.
- [scripts/apply-rule.mjs](scripts/apply-rule.mjs): checks a ratings file and fills in levels. `--check` changes nothing and fails on a stale level. `--of <file> --sum <sum>` ties the ratings to the file they were made from.
- [scripts/mark-decided.mjs](scripts/mark-decided.mjs): marks a rated item as decided, without another rating.
- [scripts/calibration-log.mjs](scripts/calibration-log.mjs): writes and reads calibration logs, for the command line and as a library.
- [references/ratings-format.md](references/ratings-format.md), [references/provenance-format.md](references/provenance-format.md), [references/calibration-log-format.md](references/calibration-log-format.md): the three formats.
- [references/example-ratings.json](references/example-ratings.json): a small ratings file for a made-up plan.

The scripts need Node 20 or later. `mark-decided.mjs` also needs `npm install` run once in `scripts/`; the others have no dependencies. Tests: `node --test` in `scripts/`.
