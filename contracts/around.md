# What surrounds `rules.js`

`flow.js` calls the five functions of `rules.js` (marked `hook 1` to `hook 6`). A refusal is answered at once; nothing is
stored. The rest is in `standins.js` and stays as it is.

`actionRefusal(who, action, payload, from, card)`, called before the action changes anything:

| input | type | sample |
|---|---|---|
| `who` | roles of the user, see `rules.js` | `{ roles: ['r_check'], noRole: null, views: {} }` |
| `payload` | the action's payload as sent; may be `null` or `undefined` | `{ line: 'l1' }` |
| `from` | the stored stage; old data may hold another spelling (`'st source'`) or none (`undefined`, read as `ST_OPEN`) | `'ST_CONTRACT'` |
| `card` | the stored card; other callers may leave it out | see below |

Output: `null` (go on) or `{ status, error, errorAr }`.

The fields of a card that this task is about:

| field | written by | sample |
|---|---|---|
| `checkEndedAt` | set by `a_end_check`, taken away by `a_reopen`. A **save** to `ST_OPEN` reopens the card but leaves the field. Cards of an older version never had it | `'2026-05-01T10:00:00.000Z'` |
| `trail` | one entry at the end for each step; `stage` = the stage after the step. A list in the order of writing. Old or imported cards may have none | see below |
| `lines[].type` | `'trade'`, `'build'` or `'service'` | `'trade'` |
| `lines[].parts` | the parts of a line; may be missing. `origin`: `'P_BUY'` (to be bought) or `'P_STOCK'`. `phase`: `'P_NEW'` until the check is ended, then `'P_ASKED'` and later ones; the buyers do not see a part in `'P_NEW'` | `[{ origin: 'P_BUY', phase: 'P_NEW' }]` |

```js
trail: [
  { when: '2026-05-01T09:00:00.000Z', words: 'Card recorded', stage: 'ST_OPEN' },
  { when: '2026-05-01T10:00:00.000Z', words: 'Check ended and sent on', stage: 'ST_SOURCE' },
  { when: '2026-05-02T08:00:00.000Z', words: 'Moved from ST_SOURCE to ST_FLAG', stage: 'ST_FLAG' }   // back in a check stage: open again
]
```

Moves the server makes itself: a filed sheet can move a card to `ST_CONTRACT`; a card that leaves `ST_FLAG` can go to `ST_SOURCE`;
from `ST_SOURCE` a card can go on at once to `ST_CONTRACT`, `ST_QUEUE` or `ST_HUB`. A card can reach
`ST_HUB` as soon as one of its parts came from stock, while another part is still `'P_NEW'`. None of these moves ends the check.
