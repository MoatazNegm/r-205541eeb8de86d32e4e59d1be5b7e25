# Task: a check that is still open can be ended, also after the server moved the card on

Read `contracts/around.md`, `rules.js`, then `flow.js` and `automaticStep` in `standins.js`. Node 18+, no packages, no network.

**Reported fault (reproduce it first).** User `check` files a sheet (`a_sheet`) on an `ST_OPEN` card whose only line is a
`service`. The server moves the card to `ST_CONTRACT` by itself. The user accepts the line (`a_accept`) and ends the check
(`a_end_check`): 400 "not possible in stage ST_CONTRACT", for every role. The check of this card can never be ended.
The same happens in `ST_SOURCE` and `ST_QUEUE` when `automaticStep` or `a_part_edit` moved the card there before its check was ended,
and in `ST_HUB` when a part of the card still waits for the end of the check: nobody can ever buy that part.

The cause is the state rule of `a_end_check` in `rules.js`: it looks at the stage only. The stage does not tell a card whose
check is still open from one whose check was ended long ago. The card itself does (`checkEndedAt`, `trail`).

## Step 1: reproduce, twice
Write `test/open-check.test.js` (same style as `test/workflow.test.js`) with the cases of the table at the end. Run
`node test/run-all.js` twice on the code as delivered and keep both outputs: the cases marked **F** must fail, all others pass. If
none of the F cases fails, change no code and report **NOT-REPRODUCED** with both outputs.

## Step 2: change the rule in `rules.js`
`flow.js` already hands the whole card to `actionRefusal` as a fifth argument. Take it: `actionRefusal(who, action, payload, from, card)`.

1. **`a_end_check` is possible**, for every role that passes the older checks:
   - from `ST_OPEN`, `ST_CHECK`, `ST_FLAG`: always, as today;
   - from `ST_CONTRACT`, `ST_SOURCE`, `ST_QUEUE`: only while **the check of the card is open**;
   - from `ST_HUB`: only while the check of the card is open **and a part still waits for it**: a line whose `type` is not `'service'`
     has in its `parts` an entry with `origin` `'P_BUY'` and `phase` `'P_NEW'` (exactly these words);
   - from every other stage (`ST_PAUSE`, `ST_BILLED`, `ST_DONE`, an unknown one, ...): never, open or not.

   Otherwise the same refusal as today: 400, `TEXT.state(action, from)`. The stage is still taken from `from`.
2. **The check of a card is open** when nothing says it was ended, or when the card was back in a check stage after that. The check
   stages are `ST_OPEN`, `ST_CHECK`, `ST_FLAG`. Look at the last trail entry with the words `Check ended and sent on` (exactly
   these words) and at the last trail entry whose `stage` is a check stage (compare with `canonStage`):
   - there is an "ended" entry: open only when the last check stage entry stands **later in the list** than the last "ended" entry
     (do not compare their times: both can carry the same one);
   - there is no "ended" entry and `checkEndedAt` is missing or empty: open;
   - there is no "ended" entry but `checkEndedAt` is set: open only when the last check stage entry has a `when` later than
     `checkEndedAt`. If one of the two is not a readable time, or there is no such entry: not open.
3. **Odd data never throws.** `trail` may be missing or something other than a list (then: no entries); it may hold entries that are `null`,
   text or numbers (skip them). The same holds for `lines` and for the `parts` of a line. A `card` that is missing or is not an object: the check counts as **not** open.
4. **Nothing else changes**: every other action, role rule, text and exported function answers as before. No input is changed.

- **Editable**: `rules.js`. The only new file is `test/open-check.test.js`. Every other file stays byte for byte.
- `rules.js` imports only `./stages.js`; plain functions and tables, comments in simple English. Read the fields of a trail entry, a
  line and a part with a dot (`e.words`, `l.parts`), not by destructuring (`({ words }) => ...`).

## Cases for `test/open-check.test.js`, through `flow.js`
User `check` unless named. "end" = `a_end_check`. After a 400 the stored card is unchanged; after a 200 `checkEndedAt` is set and
the last "ended" entry is new. `helpers.js` makes cards and lines; a line needs `accepted: true` (or `a_accept`) before the end.

| | card and steps | end |
|---|---|---|
| F | one `service` line, `ST_OPEN`: `a_sheet`, `a_accept`, end | 200, `ST_CONTRACT` |
| F | the same, `a_accept` before `a_sheet`; and with two `service` lines; and ended by `admin` | 200, `ST_CONTRACT` |
| F | the same, `cash` pauses after the sheet: end is 400 while paused; released, end | 200, `ST_CONTRACT` |
| F | lines `service` and `build` (`arrived: true`): `a_sheet`, accept both, `a_part_edit` `{line, tender: true}` on the service line (now `ST_QUEUE`) | 200, `ST_QUEUE` |
| F | one `trade` line with `tender: true`, `ST_CHECK`: `a_part_edit` `{line, flagLevel: 5}` (now `ST_FLAG`), then `{line, flagLevel: 0}` (now `ST_SOURCE`) | 200, `ST_SOURCE` |
| | one `trade` line ended once; end again | 400 |
| F | the same card then gets `flagLevel: 5` and `flagLevel: 0` (back in `ST_SOURCE`); end; end again | 200, then 400 |
| F | a `service` card ended once, then `front` saves `{stage: 'ST_OPEN'}`, then `a_sheet` (note: the save leaves `checkEndedAt`) | 200, `ST_CONTRACT` |
| | stored `ST_SOURCE` card with an "ended" entry and no `checkEndedAt`; one with `checkEndedAt` and no trail | 400 |
| F | stored `ST_SOURCE` card with neither | 200 |
| F | stored `ST_HUB` card with neither, one `trade` line with `parts: [{ origin: 'P_BUY', phase: 'P_NEW' }]`; end; end again | 200, `ST_SOURCE`, then 400 |
| | the same card with an "ended" entry; with `phase: 'P_ASKED'`; with `origin: 'P_STOCK'`; with a `service` line | 400 |
| | stored `ST_HUB`, `ST_PAUSE`, `ST_MAKE`, `ST_BILLED`, `ST_DONE` cards with neither and without `parts`, also by `admin` | 400 |

## How success is measured
- `node test/run-all.js` ends with `RESULT: PASS`, run twice.
- Hidden checks: the rule over all stages, trails, times and odd inputs, all other rules as before, the ways through `flow.js`, and
  every file other than `rules.js` unchanged.

## Report
In your pull request text: REPRODUCED or NOT-REPRODUCED, both outputs of step 1, both outputs after the change, the number of
tests run.
